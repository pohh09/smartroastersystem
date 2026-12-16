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
  Weekday,
  WorkingRule,
} from '@/lib/domain/types';
import {
  addDaysISO,
  createId,
  getMonthDates,
  getWeekdayFromISO,
  isDateInRange,
  MONTH_NAMES,
} from '@/lib/utils';
import { getRequiredStaffingForDate } from './calendar';
import { resolveUnallocatedDayStatus } from './reconcile';
import {
  getInitialConsecutiveWorkDays,
  isEmployeeOnApprovedLeave,
  isEmployeeUnavailable,
  validateRoster,
} from './validator';

export function isAssignmentEligibleForDay(params: {
  employee: Employee;
  brandId: string;
  processId: string;
  shiftType: Assignment['shiftType'];
  currentDayAllocations: RosterAllocation[];
  rulesByProcessId: Map<string, WorkingRule>;
}): boolean {
  const { employee, brandId, processId, shiftType, currentDayAllocations, rulesByProcessId } = params;

  if (currentDayAllocations.some((a) => a.brandId === brandId && a.processId === processId)) {
    return false;
  }

  const existingShifts = new Set(currentDayAllocations.map((a) => a.shiftType));
  if (
    (shiftType === 'MORNING' && existingShifts.has('EVENING')) ||
    (shiftType === 'EVENING' && existingShifts.has('MORNING'))
  ) {
    return false;
  }

  const currentBrands = new Set(currentDayAllocations.map((a) => a.brandId));
  if (!currentBrands.has(brandId) && currentBrands.size >= employee.maxDailyBrands) {
    return false;
  }

  const rule = rulesByProcessId.get(processId);
  if (rule?.exclusiveShift && currentBrands.size > 0 && !currentBrands.has(brandId)) {
    const hasOtherExclusive = currentDayAllocations.some(
      (a) => rulesByProcessId.get(a.processId)?.exclusiveShift
    );
    if (hasOtherExclusive) return false;
  }

  return true;
}

export function scoreAssignmentCandidate(params: {
  employee: Employee;
  assignment: Assignment;
  brandId: string;
  shiftType: Assignment['shiftType'];
  weekday: Weekday;
  currentDayAllocations: RosterAllocation[];
  consecutiveDays: number;
  mandatoryConsecutiveLimit: number;
  monthlyWorkingDays: number;
}): number {
  const {
    employee,
    assignment,
    brandId,
    shiftType,
    weekday,
    currentDayAllocations,
    consecutiveDays,
    mandatoryConsecutiveLimit,
    monthlyWorkingDays,
  } = params;

  let score = 0;
  if (assignment.allocationType === 'PRIMARY') score += 1000;
  else if (assignment.allocationType === 'SECONDARY') score += 500;
  else score += 100;

  if (currentDayAllocations.some((a) => a.brandId === brandId)) {
    score += 450;
  }

  // Soft preferredShift scoring: favor matching shift, penalize mismatch when relief exists
  if (employee.availability.preferredShift === shiftType) {
    score += 220;
  } else {
    score -= 220;
  }

  if (employee.weeklyOffPreferences.includes(weekday)) {
    score -= 1500;
  }

  if (consecutiveDays >= mandatoryConsecutiveLimit - 1) {
    score -= 250;
  }

  score -= monthlyWorkingDays * 12;
  score -= consecutiveDays * 8;
  return score;
}

export interface ScheduleGenerationInput {
  month: number;
  year: number;
  version?: number;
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
  previousMonthEntries?: RosterEntry[];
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
    previousMonthEntries = [],
  } = input;

  const now = new Date().toISOString();
  const rosterId = input.rosterId ?? createId('ROST');
  const dates = getMonthDates(year, month);
  const mandatoryConsecutiveLimit = Math.min(6, Math.max(1, settings.maxConsecutiveWorkingDays));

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

  const manualEntryMap = new Map<string, RosterEntry>();
  if (preserveManualEdits) {
    for (const entry of existingEntries) {
      if (entry.isManualEdit) {
        manualEntryMap.set(`${entry.employeeId}:${entry.date}`, entry);
      }
    }
  }

  const workingDaysCount = new Map<string, number>();
  const consecutiveWorkDays = new Map<string, number>();

  for (const emp of activeEmployees) {
    workingDaysCount.set(emp.id, 0);
    const initialStreak = dates[0]
      ? getInitialConsecutiveWorkDays(emp.id, dates[0], previousMonthEntries)
      : 0;
    consecutiveWorkDays.set(emp.id, initialStreak);
  }

  const allEntries: RosterEntry[] = [];

  for (let dayIdx = 0; dayIdx < dates.length; dayIdx++) {
    const dateStr = dates[dayIdx];
    const weekday = getWeekdayFromISO(dateStr);

    const dayAllocations = new Map<string, RosterAllocation[]>();
    const forcedNonWorkingStatus = new Map<string, RosterDayStatus>();
    const dayNotes = new Map<string, string>();
    const lockedManualIds = new Set<string>();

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

    for (const item of demandItems) {
      const { proc, brand, rule, required, eligibleAssignments } = item;

      let currentlyAssignedCount = 0;
      for (const emp of activeEmployees) {
        const allocs = dayAllocations.get(emp.id) ?? [];
        if (allocs.some((a) => a.brandId === brand.id && a.processId === proc.id)) {
          currentlyAssignedCount++;
        }
      }

      if (currentlyAssignedCount >= required) continue;

      const empMap = new Map(activeEmployees.map((e) => [e.id, e]));
      const scoredCandidates = eligibleAssignments
        .filter((asgn) => {
          const emp = empMap.get(asgn.employeeId);
          if (!emp) return false;
          if (lockedManualIds.has(emp.id)) return false;

          // Mandatory weekly-off rule: no employee may work more than 6 consecutive days
          const prevStreak = consecutiveWorkDays.get(emp.id) ?? 0;
          let futureManualStreak = 0;
          if (manualEntryMap.size > 0) {
            for (let k = 1; k <= mandatoryConsecutiveLimit; k++) {
              const futureEntry = manualEntryMap.get(`${emp.id}:${addDaysISO(dateStr, k)}`);
              if (futureEntry?.status === 'WORKING') futureManualStreak++;
              else break;
            }
          }
          if (prevStreak + 1 + futureManualStreak > mandatoryConsecutiveLimit) {
            return false;
          }

          return isAssignmentEligibleForDay({
            employee: emp,
            brandId: brand.id,
            processId: proc.id,
            shiftType: asgn.shiftType || rule.shiftType,
            currentDayAllocations: dayAllocations.get(emp.id) ?? [],
            rulesByProcessId,
          });
        })
        .map((asgn) => {
          const emp = empMap.get(asgn.employeeId)!;
          const score = scoreAssignmentCandidate({
            employee: emp,
            assignment: asgn,
            brandId: brand.id,
            shiftType: asgn.shiftType || rule.shiftType,
            weekday,
            currentDayAllocations: dayAllocations.get(emp.id) ?? [],
            consecutiveDays: consecutiveWorkDays.get(emp.id) ?? 0,
            mandatoryConsecutiveLimit,
            monthlyWorkingDays: workingDaysCount.get(emp.id) ?? 0,
          });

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

    for (const emp of activeEmployees) {
      const manual = manualEntryMap.get(`${emp.id}:${dateStr}`);
      if (manual) {
        allEntries.push({ ...manual, rosterId });
        if (manual.status === 'WORKING') {
          workingDaysCount.set(emp.id, (workingDaysCount.get(emp.id) ?? 0) + 1);
          consecutiveWorkDays.set(emp.id, (consecutiveWorkDays.get(emp.id) ?? 0) + 1);
        } else {
          consecutiveWorkDays.set(emp.id, 0);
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
    previousMonthEntries,
  });

  const rosterTitle = title?.trim() || `${MONTH_NAMES[month - 1]} ${year} Master Roster`;

  const roster: Roster = {
    id: rosterId,
    month,
    year,
    version: input.version ?? 1,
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
