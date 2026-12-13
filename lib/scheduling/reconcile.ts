import type {
  Assignment,
  Brand,
  Employee,
  LeaveRequest,
  Process,
  PublicHoliday,
  Roster,
  RosterDayStatus,
  RosterEntry,
  WorkingRule,
} from '@/lib/domain/types';
import { createId, getMonthDates, getWeekdayFromISO, isDateInRange } from '@/lib/utils';
import { getHolidayOnDate, isOperatingDay } from './calendar';
import { isEmployeeOnApprovedLeave, isEmployeeUnavailable } from './validator';

export interface ResolveDayStatusInput {
  employee: Employee;
  dateStr: string;
  activeAssignments: Assignment[];
  activeProcesses: Process[];
  rulesByProcessId: Map<string, WorkingRule>;
  publicHolidays: PublicHoliday[];
  leaveRequests: LeaveRequest[];
  /** True when called inside full roster generation for employees who have active assignments */
  isRotationalRestAllowed?: boolean;
}

export function resolveUnallocatedDayStatus(input: ResolveDayStatusInput): {
  status: RosterDayStatus;
  notes?: string;
} {
  const {
    employee,
    dateStr,
    activeAssignments,
    activeProcesses,
    rulesByProcessId,
    publicHolidays,
    leaveRequests,
    isRotationalRestAllowed = false,
  } = input;

  const approvedLeave = isEmployeeOnApprovedLeave(employee.id, dateStr, leaveRequests);
  if (approvedLeave) {
    return {
      status: approvedLeave.leaveType === 'COMP_OFF' ? 'COMP_OFF' : 'LEAVE',
      notes: `${approvedLeave.leaveType}: ${approvedLeave.reason}`,
    };
  }

  const unavail = isEmployeeUnavailable(employee, dateStr);
  if (unavail.unavailable) {
    return {
      status: 'UNAVAILABLE',
      notes: unavail.reason || 'Unavailable',
    };
  }

  const activeProcessIds = new Set(activeProcesses.map((p) => p.id));
  const empAssignmentsOnDate = activeAssignments.filter(
    (a) =>
      a.employeeId === employee.id &&
      a.status === 'ACTIVE' &&
      activeProcessIds.has(a.processId) &&
      isDateInRange(dateStr, a.effectiveFrom, a.effectiveTo || undefined)
  );

  const holiday = getHolidayOnDate(dateStr, publicHolidays);
  const weekday = getWeekdayFromISO(dateStr);

  if (holiday && empAssignmentsOnDate.length > 0) {
    const hasOperatingHolidayAssignment = empAssignmentsOnDate.some((a) => {
      const rule = rulesByProcessId.get(a.processId);
      return rule ? isOperatingDay(dateStr, rule.operatingPattern, publicHolidays) : false;
    });
    if (!hasOperatingHolidayAssignment) {
      return {
        status: 'PUBLIC_HOLIDAY',
        notes: holiday.name,
      };
    }
  }

  if (employee.weeklyOffPreferences.includes(weekday)) {
    return {
      status: 'WEEKLY_OFF',
    };
  }

  if (isRotationalRestAllowed && empAssignmentsOnDate.length > 0) {
    return {
      status: 'WEEKLY_OFF',
    };
  }

  return {
    status: 'UNASSIGNED',
    notes: holiday
      ? `Available / Unassigned (${holiday.name} — eligible for 365-day brands)`
      : 'Available / Unassigned',
  };
}

export interface BackfillMissingEntriesInput {
  roster: Roster;
  existingEntries: RosterEntry[];
  employees: Employee[];
  brands: Brand[];
  processes: Process[];
  workingRules: WorkingRule[];
  assignments: Assignment[];
  publicHolidays: PublicHoliday[];
  leaveRequests: LeaveRequest[];
}

/**
 * Adds missing non-working RosterEntry records for active employees on unpublished rosters
 * without ever modifying existing entries, manual edits, or assigning automatic work.
 */
export function backfillMissingRosterEntries(
  input: BackfillMissingEntriesInput
): { entries: RosterEntry[]; addedCount: number } {
  const {
    roster,
    existingEntries,
    employees,
    brands,
    processes,
    workingRules,
    assignments,
    publicHolidays,
    leaveRequests,
  } = input;

  if (roster.status === 'PUBLISHED') {
    return { entries: existingEntries, addedCount: 0 };
  }

  const now = new Date().toISOString();
  const dates = getMonthDates(roster.year, roster.month);
  const existingKeys = new Set(
    existingEntries.map((e) => `${e.employeeId}:${e.date}`)
  );

  const activeBrandIds = new Set(
    brands.filter((b) => b.status === 'ACTIVE').map((b) => b.id)
  );
  const activeProcesses = processes.filter(
    (p) => p.status === 'ACTIVE' && activeBrandIds.has(p.brandId)
  );
  const rulesByProcessId = new Map(workingRules.map((r) => [r.processId, r]));
  const activeEmployees = employees.filter((e) => e.employmentStatus !== 'INACTIVE');

  const added: RosterEntry[] = [];

  for (const emp of activeEmployees) {
    for (const dateStr of dates) {
      const key = `${emp.id}:${dateStr}`;
      if (existingKeys.has(key)) continue;

      const resolved = resolveUnallocatedDayStatus({
        employee: emp,
        dateStr,
        activeAssignments: assignments,
        activeProcesses,
        rulesByProcessId,
        publicHolidays,
        leaveRequests,
        isRotationalRestAllowed: false,
      });

      added.push({
        id: createId('RENT'),
        rosterId: roster.id,
        date: dateStr,
        employeeId: emp.id,
        status: resolved.status,
        allocations: [],
        isManualEdit: false,
        notes: resolved.notes,
        createdAt: now,
        updatedAt: now,
      });
    }
  }

  if (added.length === 0) {
    return { entries: existingEntries, addedCount: 0 };
  }

  return {
    entries: [...existingEntries, ...added],
    addedCount: added.length,
  };
}
