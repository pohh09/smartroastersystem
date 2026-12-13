import type {
  AppSettings,
  Assignment,
  Brand,
  Conflict,
  Employee,
  LeaveRequest,
  Process,
  PublicHoliday,
  Roster,
  RosterAllocation,
  RosterDayStatus,
  RosterEntry,
  WorkingRule,
} from '@/lib/domain/types';
import { createId, getMonthDates, getWeekdayFromISO, isDateInRange, MONTH_NAMES } from '@/lib/utils';
import { getRequiredStaffingForDate } from './calendar';
import { resolveUnallocatedDayStatus } from './reconcile';
import {
  isEmployeeOnApprovedLeave,
  isEmployeeUnavailable,
  validateRoster,
} from './validator';

export interface ScheduleGenerationInput {
  month: number;
  year: number;
  title?: string;
  rosterId?: string;
  employees: Employee[];
  brands: Brand[];
  processes: Process[];
  workingRules: WorkingRule[];
  assignments: Assignment[];
  publicHolidays: PublicHoliday[];
  leaveRequests: LeaveRequest[];
  settings: AppSettings;
  existingEntries?: RosterEntry[];
  preserveManualEdits?: boolean;
}

export interface ScheduleGenerationOutput {
  roster: Roster;
  entries: RosterEntry[];
  conflicts: Conflict[];
}

export function generateMonthlyRoster(
  input: ScheduleGenerationInput
): ScheduleGenerationOutput {
  const {
    month,
    year,
    title,
    employees,
    brands,
    processes,
    workingRules,
    assignments,
    publicHolidays,
    leaveRequests,
    settings,
    existingEntries = [],
    preserveManualEdits = false,
  } = input;

  const now = new Date().toISOString();
  const rosterId = input.rosterId ?? createId('ROST');
  const dates = getMonthDates(year, month);

  const activeEmployees = employees
    .filter((e) => e.employmentStatus !== 'INACTIVE')
    .sort((a, b) => a.employeeCode.localeCompare(b.employeeCode));

  const activeBrands = brands.filter((b) => b.status === 'ACTIVE');
  const activeBrandIds = new Set(activeBrands.map((b) => b.id));
  const brandMap = new Map(activeBrands.map((b) => [b.id, b]));
  const rulesByProcessId = new Map(workingRules.map((r) => [r.processId, r]));

  const activeProcesses = processes.filter(
    (p) => p.status === 'ACTIVE' && activeBrandIds.has(p.brandId)
  );

  // Map preserved manual edits by employeeId:date
  const manualEntryMap = new Map<string, RosterEntry>();
  if (preserveManualEdits) {
    for (const entry of existingEntries) {
      if (entry.isManualEdit) {
        manualEntryMap.set(`${entry.employeeId}:${entry.date}`, entry);
      }
    }
  }

  // Track rolling employee metrics for fair distribution
  const workingDaysCount = new Map<string, number>();
  const consecutiveWorkDays = new Map<string, number>();
  const weeklyOffCountInWeek = new Map<string, number>(); // key: `${empId}:${weekIdx}`

  for (const emp of activeEmployees) {
    workingDaysCount.set(emp.id, 0);
    consecutiveWorkDays.set(emp.id, 0);
  }

  const allEntries: RosterEntry[] = [];

  for (let dayIdx = 0; dayIdx < dates.length; dayIdx++) {
    const dateStr = dates[dayIdx];
    const weekday = getWeekdayFromISO(dateStr);
    const weekIdx = Math.floor(dayIdx / 7);

    // Track per-employee allocations built for today
    const dayAllocations = new Map<string, RosterAllocation[]>();
    const forcedNonWorkingStatus = new Map<string, RosterDayStatus>();
    const dayNotes = new Map<string, string>();
    const lockedManualIds = new Set<string>();

    // Step 1: Identify hard non-working constraints & manual overrides
    for (const emp of activeEmployees) {
      const manual = manualEntryMap.get(`${emp.id}:${dateStr}`);
      if (manual) {
        lockedManualIds.add(emp.id);
        dayAllocations.set(emp.id, [...manual.allocations]);
        if (manual.status !== 'WORKING') {
          forcedNonWorkingStatus.set(emp.id, manual.status);
        }
        if (manual.notes) {
          dayNotes.set(emp.id, manual.notes);
        }
        continue;
      }

      const approvedLeave = isEmployeeOnApprovedLeave(emp.id, dateStr, leaveRequests);
      if (approvedLeave) {
        forcedNonWorkingStatus.set(
          emp.id,
          approvedLeave.leaveType === 'COMP_OFF' ? 'COMP_OFF' : 'LEAVE'
        );
        dayNotes.set(emp.id, `${approvedLeave.leaveType}: ${approvedLeave.reason}`);
        continue;
      }

      const unavail = isEmployeeUnavailable(emp, dateStr);
      if (unavail.unavailable) {
        forcedNonWorkingStatus.set(emp.id, 'UNAVAILABLE');
        dayNotes.set(emp.id, unavail.reason || 'Unavailable');
        continue;
      }

      dayAllocations.set(emp.id, []);
    }

    // Step 2: Determine operating processes for dateStr and sort most-constrained first
    const demandItems = activeProcesses
      .map((proc) => {
        const brand = brandMap.get(proc.brandId)!;
        const rule = rulesByProcessId.get(proc.id) ?? {
          id: `default-${proc.id}`,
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

        const required = getRequiredStaffingForDate(dateStr, rule, publicHolidays);
        const eligibleAssignments = assignments.filter(
          (a) =>
            a.brandId === brand.id &&
            a.processId === proc.id &&
            a.status === 'ACTIVE' &&
            isDateInRange(dateStr, a.effectiveFrom, a.effectiveTo || undefined) &&
            !forcedNonWorkingStatus.has(a.employeeId)
        );

        return {
          proc,
          brand,
          rule,
          required,
          eligibleAssignments,
        };
      })
      .filter((item) => item.required > 0)
      .sort((a, b) => {
        // Fewest eligible employees relative to demand goes first
        const slackA = a.eligibleAssignments.length - a.required;
        const slackB = b.eligibleAssignments.length - b.required;
        if (slackA !== slackB) return slackA - slackB;
        // Single-resource brands before multi-resource
        if (a.brand.resourceType !== b.brand.resourceType) {
          return a.brand.resourceType === 'SINGLE_RESOURCE' ? -1 : 1;
        }
        return a.proc.processCode.localeCompare(b.proc.processCode);
      });

    // Step 3: Allocate eligible employees to each operating process
    for (const item of demandItems) {
      const { proc, brand, rule, required, eligibleAssignments } = item;

      // Count already assigned via manual edits or prior allocation on same process
      let currentlyAssignedCount = 0;
      for (const emp of activeEmployees) {
        const allocs = dayAllocations.get(emp.id) ?? [];
        if (allocs.some((a) => a.brandId === brand.id && a.processId === proc.id)) {
          currentlyAssignedCount++;
        }
      }

      if (currentlyAssignedCount >= required) continue;

      // Filter candidates not already assigned to this process and compatible on shift/capacity
      const empMap = new Map(activeEmployees.map((e) => [e.id, e]));
      const scoredCandidates = eligibleAssignments
        .filter((asgn) => {
          const emp = empMap.get(asgn.employeeId);
          if (!emp) return false;
          if (lockedManualIds.has(emp.id)) return false;

          const currentAllocs = dayAllocations.get(emp.id) ?? [];
          if (
            currentAllocs.some((a) => a.brandId === brand.id && a.processId === proc.id)
          ) {
            return false;
          }

          // Check shift compatibility (MORNING vs EVENING)
          const shift = asgn.shiftType || rule.shiftType;
          const existingShifts = new Set(currentAllocs.map((a) => a.shiftType));
          if (
            (shift === 'MORNING' && existingShifts.has('EVENING')) ||
            (shift === 'EVENING' && existingShifts.has('MORNING'))
          ) {
            return false;
          }

          // Check maxDailyBrands constraint
          const currentBrands = new Set(currentAllocs.map((a) => a.brandId));
          if (!currentBrands.has(brand.id) && currentBrands.size >= emp.maxDailyBrands) {
            return false;
          }

          // Check exclusive shift brand clash
          if (rule.exclusiveShift && currentBrands.size > 0 && !currentBrands.has(brand.id)) {
            const hasOtherExclusive = currentAllocs.some(
              (a) => rulesByProcessId.get(a.processId)?.exclusiveShift
            );
            if (hasOtherExclusive) return false;
          }

          return true;
        })
        .map((asgn) => {
          const emp = empMap.get(asgn.employeeId)!;
          const currentAllocs = dayAllocations.get(emp.id) ?? [];
          let score = 0;

          // Allocation priority
          if (asgn.allocationType === 'PRIMARY') score += 1000;
          else if (asgn.allocationType === 'SECONDARY') score += 500;
          else score += 100;

          // Already working on a different process of the SAME brand today -> high cohesion
          if (currentAllocs.some((a) => a.brandId === brand.id)) {
            score += 450;
          }

          // Respect weekly off preference strongly unless needed for mandatory coverage
          const isPreferredOff = emp.weeklyOffPreferences.includes(weekday);
          if (isPreferredOff) {
            score -= 600;
          }

          // Penalize exceeding consecutive working days limit
          const streak = consecutiveWorkDays.get(emp.id) ?? 0;
          if (streak >= settings.maxConsecutiveWorkingDays) {
            score -= 250;
          }

          // Balance total working days across team
          const worked = workingDaysCount.get(emp.id) ?? 0;
          score -= worked * 12;
          score -= streak * 8;

          return { asgn, emp, score };
        })
        .sort((a, b) => {
          if (b.score !== a.score) return b.score - a.score;
          return a.emp.employeeCode.localeCompare(b.emp.employeeCode);
        });

      const needed = required - currentlyAssignedCount;
      for (let i = 0; i < Math.min(needed, scoredCandidates.length); i++) {
        const chosen = scoredCandidates[i];
        const currentAllocs = dayAllocations.get(chosen.emp.id) ?? [];
        currentAllocs.push({
          brandId: brand.id,
          processId: proc.id,
          shiftType: chosen.asgn.shiftType || rule.shiftType,
        });
        dayAllocations.set(chosen.emp.id, currentAllocs);
      }
    }

    // Step 4: Finalize daily RosterEntry for every active employee
    for (const emp of activeEmployees) {
      const manual = manualEntryMap.get(`${emp.id}:${dateStr}`);
      if (manual) {
        allEntries.push({ ...manual, rosterId });
        if (manual.status === 'WORKING') {
          workingDaysCount.set(emp.id, (workingDaysCount.get(emp.id) ?? 0) + 1);
          consecutiveWorkDays.set(emp.id, (consecutiveWorkDays.get(emp.id) ?? 0) + 1);
        } else {
          consecutiveWorkDays.set(emp.id, 0);
          if (manual.status === 'WEEKLY_OFF') {
            weeklyOffCountInWeek.set(
              `${emp.id}:${weekIdx}`,
              (weeklyOffCountInWeek.get(`${emp.id}:${weekIdx}`) ?? 0) + 1
            );
          }
        }
        continue;
      }

      const forced = forcedNonWorkingStatus.get(emp.id);
      const allocs = dayAllocations.get(emp.id) ?? [];

      let finalStatus: RosterDayStatus;
      let note = dayNotes.get(emp.id);

      if (forced) {
        finalStatus = forced;
      } else if (allocs.length > 0) {
        finalStatus = 'WORKING';
        workingDaysCount.set(emp.id, (workingDaysCount.get(emp.id) ?? 0) + 1);
        consecutiveWorkDays.set(emp.id, (consecutiveWorkDays.get(emp.id) ?? 0) + 1);
      } else {
        // Not required to work today -> resolve PUBLIC_HOLIDAY / WEEKLY_OFF / UNASSIGNED
        consecutiveWorkDays.set(emp.id, 0);
        const resolved = resolveUnallocatedDayStatus({
          employee: emp,
          dateStr,
          activeAssignments: assignments,
          activeProcesses,
          rulesByProcessId,
          publicHolidays,
          leaveRequests,
          isRotationalRestAllowed: true,
        });
        finalStatus = resolved.status;
        if (resolved.notes) {
          note = resolved.notes;
        }
        if (finalStatus === 'WEEKLY_OFF') {
          weeklyOffCountInWeek.set(
            `${emp.id}:${weekIdx}`,
            (weeklyOffCountInWeek.get(`${emp.id}:${weekIdx}`) ?? 0) + 1
          );
        }
      }

      allEntries.push({
        id: createId('RENT'),
        rosterId,
        date: dateStr,
        employeeId: emp.id,
        status: finalStatus,
        allocations: finalStatus === 'WORKING' ? allocs : [],
        isManualEdit: false,
        notes: note,
        createdAt: now,
        updatedAt: now,
      });
    }
  }

  // Step 5: Run full validation
  const validation = validateRoster({
    rosterId,
    month,
    year,
    entries: allEntries,
    employees,
    brands,
    processes,
    workingRules,
    assignments,
    publicHolidays,
    leaveRequests,
    settings,
  });

  const rosterTitle = title?.trim() || `${MONTH_NAMES[month - 1]} ${year} Master Roster`;

  const roster: Roster = {
    id: rosterId,
    month,
    year,
    title: rosterTitle,
    status: validation.isValid ? 'VALIDATED' : 'CONFLICTED',
    generatedAt: now,
    summary: validation.summary,
    auditLog: [
      {
        timestamp: now,
        action: 'GENERATED',
        actor: 'Scheduling Engine',
        details: `Generated ${allEntries.length} daily entries across ${dates.length} days. Coverage: ${validation.summary.coveragePercentage}%. Critical conflicts: ${validation.summary.criticalConflicts}, Warnings: ${validation.summary.warningConflicts}.`,
      },
    ],
    createdAt: now,
    updatedAt: now,
  };

  return {
    roster,
    entries: allEntries,
    conflicts: validation.conflicts,
  };
}
