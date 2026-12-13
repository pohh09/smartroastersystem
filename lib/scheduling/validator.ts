import type {
  AppSettings,
  Assignment,
  Brand,
  Conflict,
  Employee,
  LeaveRequest,
  Process,
  PublicHoliday,
  RosterAllocation,
  RosterEntry,
  RosterSummary,
  WorkingRule,
} from '@/lib/domain/types';
import {
  createId,
  getMonthDates,
  getWeekdayFromISO,
  isDateInRange,
  WEEKDAY_NAMES,
} from '@/lib/utils';
import { getHolidayOnDate, getRequiredStaffingForDate, isOperatingDay } from './calendar';

export interface ValidationInput {
  rosterId: string;
  month: number;
  year: number;
  entries: RosterEntry[];
  employees: Employee[];
  brands: Brand[];
  processes: Process[];
  workingRules: WorkingRule[];
  assignments: Assignment[];
  publicHolidays: PublicHoliday[];
  leaveRequests: LeaveRequest[];
  settings: AppSettings;
}

export interface ValidationResult {
  conflicts: Conflict[];
  summary: RosterSummary;
  isValid: boolean;
}

export function isEmployeeOnApprovedLeave(
  employeeId: string,
  dateStr: string,
  leaveRequests: LeaveRequest[]
): LeaveRequest | undefined {
  return leaveRequests.find(
    (lr) =>
      lr.employeeId === employeeId &&
      lr.status === 'APPROVED' &&
      isDateInRange(dateStr, lr.startDate, lr.endDate)
  );
}

export function isEmployeeUnavailable(
  employee: Employee,
  dateStr: string
): { unavailable: boolean; reason?: string } {
  if (employee.employmentStatus === 'INACTIVE') {
    return { unavailable: true, reason: 'Employee is marked Inactive' };
  }
  if (dateStr < employee.joiningDate) {
    return {
      unavailable: true,
      reason: `Date precedes employee joining date (${employee.joiningDate})`,
    };
  }

  const { isAvailable, unavailableFrom, unavailableTo, reason } = employee.availability;
  if (unavailableFrom) {
    const inWindow = isDateInRange(dateStr, unavailableFrom, unavailableTo || unavailableFrom);
    if (inWindow) {
      return {
        unavailable: true,
        reason: reason || `Marked unavailable (${unavailableFrom} to ${unavailableTo || unavailableFrom})`,
      };
    }
  } else if (!isAvailable) {
    return {
      unavailable: true,
      reason: reason || 'Employee availability is toggled off',
    };
  }

  return { unavailable: false };
}

export function hasShiftOverlapConflict(
  allocations: RosterAllocation[],
  employee: Employee,
  rulesByProcessId: Map<string, WorkingRule>
): { conflict: boolean; reason?: string } {
  if (allocations.length <= 1) {
    return { conflict: false };
  }

  // Duplicate (brandId, processId) check
  const seenProcessKeys = new Set<string>();
  for (const alloc of allocations) {
    const key = `${alloc.brandId}:${alloc.processId}`;
    if (seenProcessKeys.has(key)) {
      return {
        conflict: true,
        reason: 'Employee is double-booked on the exact same brand and process.',
      };
    }
    seenProcessKeys.add(key);
  }

  // Distinct shift clash (MORNING vs EVENING)
  const shifts = new Set(allocations.map((a) => a.shiftType));
  if (shifts.has('MORNING') && shifts.has('EVENING')) {
    return {
      conflict: true,
      reason: 'Employee is assigned to incompatible shifts (Morning and Evening) on the same day.',
    };
  }

  // Distinct brand capacity check
  const distinctBrandIds = new Set(allocations.map((a) => a.brandId));
  if (distinctBrandIds.size > employee.maxDailyBrands) {
    return {
      conflict: true,
      reason: `Assigned to ${distinctBrandIds.size} brands on one day, exceeding employee max daily limit (${employee.maxDailyBrands}).`,
    };
  }

  // Exclusive shift brands check
  const exclusiveBrands = new Set<string>();
  for (const alloc of allocations) {
    const rule = rulesByProcessId.get(alloc.processId);
    if (rule?.exclusiveShift) {
      exclusiveBrands.add(alloc.brandId);
    }
  }
  if (exclusiveBrands.size > 1) {
    return {
      conflict: true,
      reason: 'Employee is scheduled across multiple brands that require exclusive dedicated shifts.',
    };
  }

  return { conflict: false };
}

export function validateRoster(input: ValidationInput): ValidationResult {
  const {
    rosterId,
    month,
    year,
    entries,
    employees,
    brands,
    processes,
    workingRules,
    assignments,
    publicHolidays,
    leaveRequests,
    settings,
  } = input;

  const now = new Date().toISOString();
  const dates = getMonthDates(year, month);
  const employeeMap = new Map(employees.map((e) => [e.id, e]));
  const brandMap = new Map(brands.map((b) => [b.id, b]));
  const rulesByProcessId = new Map(workingRules.map((r) => [r.processId, r]));

  const entriesByDate = new Map<string, RosterEntry[]>();
  const entriesByEmpDate = new Map<string, RosterEntry>();

  for (const entry of entries) {
    const list = entriesByDate.get(entry.date) ?? [];
    list.push(entry);
    entriesByDate.set(entry.date, list);
    entriesByEmpDate.set(`${entry.employeeId}:${entry.date}`, entry);
  }

  const conflicts: Conflict[] = [];
  let totalRequiredSlots = 0;
  let filledRequiredSlots = 0;

  const addConflict = (
    partial: Omit<Conflict, 'id' | 'rosterId' | 'status' | 'createdAt' | 'updatedAt'>
  ) => {
    conflicts.push({
      id: createId('CONF'),
      rosterId,
      status: 'OPEN',
      createdAt: now,
      updatedAt: now,
      ...partial,
    });
  };

  // Track multi-brand impact per (employee, date) so we don't duplicate
  const multiBrandFlagged = new Set<string>();

  for (const dateStr of dates) {
    const dayEntries = entriesByDate.get(dateStr) ?? [];
    const weekday = getWeekdayFromISO(dateStr);
    const holiday = getHolidayOnDate(dateStr, publicHolidays);

    // 1. Validate employee-level constraints (double-booking, leave conflicts, unavailability, weekly-off overrides)
    for (const entry of dayEntries) {
      const emp = employeeMap.get(entry.employeeId);
      if (!emp) continue;

      const approvedLeave = isEmployeeOnApprovedLeave(emp.id, dateStr, leaveRequests);
      const unavail = isEmployeeUnavailable(emp, dateStr);

      if (entry.status === 'WORKING') {
        if (approvedLeave) {
          addConflict({
            date: dateStr,
            type: 'LEAVE_CONFLICT',
            severity: 'CRITICAL',
            employeeId: emp.id,
            brandId: entry.allocations[0]?.brandId,
            processId: entry.allocations[0]?.processId,
            title: `Approved ${approvedLeave.leaveType.toLowerCase()} conflict for ${emp.fullName}`,
            description: `${emp.fullName} is scheduled to work on ${dateStr} despite an approved ${approvedLeave.leaveType} request.`,
            reason: approvedLeave.reason,
            suggestedResolution:
              'Remove employee from working roster on this date and assign an eligible backup resource.',
          });
        }

        if (unavail.unavailable) {
          addConflict({
            date: dateStr,
            type: 'AVAILABILITY_CONFLICT',
            severity: 'CRITICAL',
            employeeId: emp.id,
            brandId: entry.allocations[0]?.brandId,
            processId: entry.allocations[0]?.processId,
            title: `Unavailable employee scheduled: ${emp.fullName}`,
            description: `${emp.fullName} is marked WORKING on ${dateStr} while unavailable.`,
            reason: unavail.reason || 'Employee is unavailable',
            suggestedResolution:
              'Mark employee UNAVAILABLE for this date and reassign impacted brand processes.',
          });
        }

        const shiftCheck = hasShiftOverlapConflict(entry.allocations, emp, rulesByProcessId);
        if (shiftCheck.conflict) {
          addConflict({
            date: dateStr,
            type: 'DOUBLE_BOOKING',
            severity: 'CRITICAL',
            employeeId: emp.id,
            brandId: entry.allocations[0]?.brandId,
            processId: entry.allocations[0]?.processId,
            affectedBrandIds: Array.from(new Set(entry.allocations.map((a) => a.brandId))),
            title: `Double-booking / shift overlap for ${emp.fullName}`,
            description: `${emp.fullName} has conflicting shift or brand allocations on ${dateStr}.`,
            reason: shiftCheck.reason || 'Incompatible concurrent assignments',
            suggestedResolution:
              'Split conflicting shifts or reduce daily brand allocations within capacity.',
          });
        }

        if (emp.weeklyOffPreferences.includes(weekday)) {
          const primaryBrand = entry.allocations[0]
            ? brandMap.get(entry.allocations[0].brandId)
            : undefined;
          addConflict({
            date: dateStr,
            type: 'WEEKLY_OFF_CONFLICT',
            severity: 'WARNING',
            employeeId: emp.id,
            brandId: primaryBrand?.id,
            processId: entry.allocations[0]?.processId,
            title: `Preferred weekly off overridden for ${emp.fullName}`,
            description: `${emp.fullName} was scheduled on ${WEEKDAY_NAMES[weekday]} (${dateStr}), which is their preferred weekly-off day.`,
            reason:
              'Mandatory client coverage requirement took priority over preferred weekly-off day.',
            suggestedResolution:
              'Assign a cross-trained backup specialist for weekly-off relief or grant a comp-off.',
          });
        }
      }
    }

    // 2. Validate brand & process coverage requirements
    for (const brand of brands) {
      if (brand.status !== 'ACTIVE') continue;
      const brandProcesses = processes.filter(
        (p) => p.brandId === brand.id && p.status === 'ACTIVE'
      );

      for (const proc of brandProcesses) {
        const rule = rulesByProcessId.get(proc.id) ?? {
          id: `fallback-${proc.id}`,
          brandId: brand.id,
          processId: proc.id,
          operatingPattern: brand.defaultOperatingPattern,
          minDailyStaffing: 1,
          daySpecificStaffing: {},
          shiftType: 'GENERAL' as const,
          exclusiveShift: false,
          createdAt: now,
          updatedAt: now,
        };

        if (!isOperatingDay(dateStr, rule.operatingPattern, publicHolidays)) {
          continue;
        }

        const required = getRequiredStaffingForDate(dateStr, rule, publicHolidays);
        if (required <= 0) continue;

        totalRequiredSlots += required;

        // Count valid working allocations on this process (exclude employees on approved leave, unavailable, or whose assignment was removed)
        const workingEmployeesForProc = dayEntries.filter((e) => {
          if (e.status !== 'WORKING') return false;
          const matchingAlloc = e.allocations.find(
            (a) => a.brandId === brand.id && a.processId === proc.id
          );
          if (!matchingAlloc) return false;
          const emp = employeeMap.get(e.employeeId);
          if (!emp) return false;
          if (isEmployeeOnApprovedLeave(emp.id, dateStr, leaveRequests)) return false;
          if (isEmployeeUnavailable(emp, dateStr).unavailable) return false;
          if (!e.isManualEdit && !matchingAlloc.isManualOverride) {
            const hasActiveAssignment = assignments.some(
              (a) =>
                a.employeeId === emp.id &&
                a.brandId === brand.id &&
                a.processId === proc.id &&
                a.status === 'ACTIVE' &&
                isDateInRange(dateStr, a.effectiveFrom, a.effectiveTo || undefined)
            );
            if (!hasActiveAssignment) return false;
          }
          return true;
        });

        const filled = workingEmployeesForProc.length;
        filledRequiredSlots += Math.min(filled, required);

        if (filled < required) {
          const assignedActive = assignments.filter(
            (a) =>
              a.brandId === brand.id &&
              a.processId === proc.id &&
              a.status === 'ACTIVE' &&
              isDateInRange(dateStr, a.effectiveFrom, a.effectiveTo || undefined)
          );

          const unavailableReasons: string[] = [];
          for (const asgn of assignedActive) {
            const emp = employeeMap.get(asgn.employeeId);
            if (!emp) continue;
            const lr = isEmployeeOnApprovedLeave(emp.id, dateStr, leaveRequests);
            const unav = isEmployeeUnavailable(emp, dateStr);
            const entry = entriesByEmpDate.get(`${emp.id}:${dateStr}`);
            if (lr) {
              unavailableReasons.push(`${emp.fullName} is on approved ${lr.leaveType}`);
            } else if (unav.unavailable) {
              unavailableReasons.push(`${emp.fullName}: ${unav.reason}`);
            } else if (entry?.status === 'WEEKLY_OFF') {
              unavailableReasons.push(`${emp.fullName} is marked Weekly Off`);
            } else {
              unavailableReasons.push(`${emp.fullName} is not scheduled for this process`);
            }

            // Detect multi-brand impact if this unavailable employee serves >= 2 active brands
            if (lr || unav.unavailable) {
              const empBrands = Array.from(
                new Set(
                  assignments
                    .filter((x) => x.employeeId === emp.id && x.status === 'ACTIVE')
                    .map((x) => x.brandId)
                )
              );
              const mbKey = `${emp.id}:${dateStr}`;
              if (empBrands.length > 1 && !multiBrandFlagged.has(mbKey)) {
                multiBrandFlagged.add(mbKey);
                const brandNames = empBrands
                  .map((bid) => brandMap.get(bid)?.name || bid)
                  .join(', ');
                addConflict({
                  date: dateStr,
                  type: 'MULTI_BRAND_IMPACT',
                  severity: 'CRITICAL',
                  employeeId: emp.id,
                  brandId: brand.id,
                  processId: proc.id,
                  affectedBrandIds: empBrands,
                  title: `Multi-brand impact from ${emp.fullName}'s absence`,
                  description: `${emp.fullName} is assigned to ${empBrands.length} brands (${brandNames}) and is unavailable on ${dateStr}.`,
                  reason: lr ? `Approved ${lr.leaveType}: ${lr.reason}` : unav.reason || 'Unavailable',
                  suggestedResolution:
                    'Review all affected brands in Conflict Center and assign backup coverage per brand.',
                });
              }
            }
          }

          const isZero = filled === 0;
          const isSingleResource = brand.resourceType === 'SINGLE_RESOURCE';
          const holidayNote = holiday ? ` (Public Holiday: ${holiday.name})` : '';

          addConflict({
            date: dateStr,
            type: isZero ? 'NO_AVAILABLE_EMPLOYEE' : 'INSUFFICIENT_STAFFING',
            severity: 'CRITICAL',
            brandId: brand.id,
            processId: proc.id,
            employeeId: assignedActive[0]?.employeeId,
            title: isZero
              ? `No coverage for ${brand.name} — ${proc.shortCode}`
              : `Insufficient staffing for ${brand.name} — ${proc.shortCode}`,
            description: `${brand.name} (${proc.name}) requires ${required} staff on ${dateStr}${holidayNote}, but only ${filled} scheduled.${isSingleResource ? ' (Single-resource brand)' : ''}`,
            reason:
              unavailableReasons.length > 0
                ? unavailableReasons.join('; ')
                : 'No active employees assigned to this process.',
            suggestedResolution: isSingleResource
              ? 'Use Backup Resource Finder to assign an eligible cross-pod specialist for this date.'
              : 'Reallocate another trained employee from the brand or pod pool to meet minimum staffing.',
          });
        }
      }
    }
  }

  // 3. Consecutive working days check per employee
  for (const emp of employees) {
    if (emp.employmentStatus === 'INACTIVE') continue;
    let streak = 0;
    let streakEndDate = '';
    for (const dateStr of dates) {
      const entry = entriesByEmpDate.get(`${emp.id}:${dateStr}`);
      if (entry?.status === 'WORKING') {
        streak++;
        streakEndDate = dateStr;
        if (streak === settings.maxConsecutiveWorkingDays + 1) {
          addConflict({
            date: streakEndDate,
            type: 'WEEKLY_OFF_CONFLICT',
            severity: 'WARNING',
            employeeId: emp.id,
            title: `Consecutive working streak exceeded for ${emp.fullName}`,
            description: `${emp.fullName} is scheduled for ${streak}+ consecutive days through ${streakEndDate} (limit: ${settings.maxConsecutiveWorkingDays}).`,
            reason: 'Required single-resource or continuous coverage prevented a rest day.',
            suggestedResolution:
              'Schedule a weekly off or comp-off with backup coverage to restore work-rest balance.',
          });
        }
      } else {
        streak = 0;
      }
    }
  }

  const workingAssignments = entries.filter((e) => e.status === 'WORKING').length;
  const weeklyOffs = entries.filter((e) => e.status === 'WEEKLY_OFF').length;
  const holidayOffs = entries.filter((e) => e.status === 'PUBLIC_HOLIDAY').length;
  const leaveDays = entries.filter(
    (e) => e.status === 'LEAVE' || e.status === 'COMP_OFF'
  ).length;
  const unassignedDays = entries.filter((e) => e.status === 'UNASSIGNED').length;

  const criticalConflicts = conflicts.filter((c) => c.severity === 'CRITICAL').length;
  const warningConflicts = conflicts.filter((c) => c.severity === 'WARNING').length;
  const coveragePercentage =
    totalRequiredSlots === 0
      ? 100
      : Math.round((filledRequiredSlots / totalRequiredSlots) * 1000) / 10;

  return {
    conflicts,
    summary: {
      totalDays: dates.length,
      totalEntries: entries.length,
      workingAssignments,
      weeklyOffs,
      holidayOffs,
      leaveDays,
      unassignedDays,
      coveragePercentage,
      totalRequiredSlots,
      filledRequiredSlots,
      criticalConflicts,
      warningConflicts,
    },
    isValid: criticalConflicts === 0,
  };
}
