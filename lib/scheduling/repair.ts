import type {
  AppSettings,
  Assignment,
  Brand,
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
import { addDaysISO, createId, getWeekdayFromISO, isDateInRange } from '@/lib/utils';
import { getRequiredStaffingForDate } from './calendar';
import { isAssignmentEligibleForDay, scoreAssignmentCandidate } from './engine';
import { resolveUnallocatedDayStatus } from './reconcile';
import {
  isEmployeeOnApprovedLeave,
  isEmployeeUnavailable,
  wouldBreakWeeklyOffRule,
} from './validator';

export interface RepairChange {
  date: string;
  employeeId: string;
  employeeName: string;
  action: 'MARKED_UNAVAILABLE' | 'ASSIGNED_COVERAGE' | 'RESTORED_STATUS';
  previousStatus: RosterDayStatus;
  nextStatus: RosterDayStatus;
  brandId?: string;
  brandName?: string;
  processId?: string;
  processName?: string;
  notes?: string;
}

export interface RepairUnfilledGap {
  date: string;
  brandId: string;
  brandName: string;
  processId: string;
  processName: string;
  required: number;
  filled: number;
  reason: string;
}

export interface RepairAffectedDatesInput {
  roster: Roster;
  entries: RosterEntry[];
  dates: string[];
  employees: Employee[];
  brands: Brand[];
  processes: Process[];
  workingRules: WorkingRule[];
  assignments: Assignment[];
  publicHolidays: PublicHoliday[];
  leaveRequests: LeaveRequest[];
  settings: AppSettings;
  previousMonthEntries?: RosterEntry[];
  resetNonManualOnDates?: boolean;
}

export interface RepairAffectedDatesResult {
  updatedEntries: RosterEntry[];
  changes: RepairChange[];
  unfilled: RepairUnfilledGap[];
  skippedLockedPublished: boolean;
}

export function repairAffectedDates(
  input: RepairAffectedDatesInput
): RepairAffectedDatesResult {
  const {
    roster,
    entries,
    dates,
    employees,
    brands,
    processes,
    workingRules,
    assignments,
    publicHolidays,
    leaveRequests,
    settings,
    previousMonthEntries = [],
    resetNonManualOnDates = false,
  } = input;

  if (roster.status === 'PUBLISHED' || roster.status === 'NEEDS_REVISION') {
    return {
      updatedEntries: entries,
      changes: [],
      unfilled: [],
      skippedLockedPublished: true,
    };
  }

  const now = new Date().toISOString();
  const workingEntries = structuredClone(entries);
  const changes: RepairChange[] = [];
  const unfilled: RepairUnfilledGap[] = [];

  const targetDates = Array.from(new Set(dates)).sort();
  const activeEmployees = employees
    .filter((e) => e.employmentStatus !== 'INACTIVE')
    .sort((a, b) => a.employeeCode.localeCompare(b.employeeCode));
  const empMap = new Map(employees.map((e) => [e.id, e]));
  const activeBrands = brands.filter((b) => b.status === 'ACTIVE');
  const activeBrandIds = new Set(activeBrands.map((b) => b.id));
  const brandMap = new Map(activeBrands.map((b) => [b.id, b]));
  const activeProcesses = processes.filter(
    (p) => p.status === 'ACTIVE' && activeBrandIds.has(p.brandId)
  );
  const rulesByProcessId = new Map(workingRules.map((r) => [r.processId, r]));
  const mandatoryConsecutiveLimit = Math.min(
    6,
    Math.max(1, settings.maxConsecutiveWorkingDays)
  );

  for (const dateStr of targetDates) {
    const weekday = getWeekdayFromISO(dateStr);

    const dayEntryByEmp = new Map<string, RosterEntry>();
    for (const e of workingEntries) {
      if (e.date === dateStr) dayEntryByEmp.set(e.employeeId, e);
    }

    for (const emp of activeEmployees) {
      let entry = dayEntryByEmp.get(emp.id);
      if (!entry) {
        entry = {
          id: createId('RENT'),
          rosterId: roster.id,
          date: dateStr,
          employeeId: emp.id,
          status: 'UNASSIGNED',
          allocations: [],
          isManualEdit: false,
          createdAt: now,
          updatedAt: now,
        };
        workingEntries.push(entry);
        dayEntryByEmp.set(emp.id, entry);
      }

      if (entry.isManualEdit) continue;

      const prevStatus = entry.status;
      const approvedLeave = isEmployeeOnApprovedLeave(emp.id, dateStr, leaveRequests);
      const unavail = isEmployeeUnavailable(emp, dateStr);

      if (approvedLeave || unavail.unavailable) {
        const nextStatus: RosterDayStatus = approvedLeave
          ? approvedLeave.leaveType === 'COMP_OFF'
            ? 'COMP_OFF'
            : 'LEAVE'
          : 'UNAVAILABLE';
        const note = approvedLeave
          ? `${approvedLeave.leaveType}: ${approvedLeave.reason}`
          : unavail.reason || 'Unavailable';

        if (prevStatus !== nextStatus || entry.allocations.length > 0) {
          entry.status = nextStatus;
          entry.allocations = [];
          entry.notes = note;
          entry.updatedAt = now;
          changes.push({
            date: dateStr,
            employeeId: emp.id,
            employeeName: emp.fullName,
            action: 'MARKED_UNAVAILABLE',
            previousStatus: prevStatus,
            nextStatus,
            notes: note,
          });
        }
        continue;
      }

      if (resetNonManualOnDates) {
        entry.status = 'UNASSIGNED';
        entry.allocations = [];
        entry.notes = undefined;
        entry.updatedAt = now;
      } else if (entry.status === 'WORKING') {
        entry.allocations = entry.allocations.filter((alloc) =>
          assignments.some(
            (a) =>
              a.employeeId === emp.id &&
              a.brandId === alloc.brandId &&
              a.processId === alloc.processId &&
              a.status === 'ACTIVE' &&
              isDateInRange(dateStr, a.effectiveFrom, a.effectiveTo || undefined)
          )
        );
        if (entry.allocations.length === 0) {
          entry.status = 'UNASSIGNED';
        }
      }
    }

    const monthlyWorkDays = new Map<string, number>();
    for (const e of workingEntries) {
      if (e.status === 'WORKING') {
        monthlyWorkDays.set(e.employeeId, (monthlyWorkDays.get(e.employeeId) ?? 0) + 1);
      }
    }

    const getPriorStreak = (empId: string): number => {
      const byDate = new Map<string, RosterDayStatus>();
      for (const pe of previousMonthEntries) {
        if (pe.employeeId === empId) byDate.set(pe.date, pe.status);
      }
      for (const we of workingEntries) {
        if (we.employeeId === empId) byDate.set(we.date, we.status);
      }
      let s = 0;
      for (let i = 1; i <= 7; i++) {
        if (byDate.get(addDaysISO(dateStr, -i)) === 'WORKING') s++;
        else break;
      }
      return s;
    };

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
            !isEmployeeOnApprovedLeave(a.employeeId, dateStr, leaveRequests) &&
            !isEmployeeUnavailable(
              empMap.get(a.employeeId) ?? {
                id: a.employeeId,
                employeeCode: '',
                fullName: '',
                email: '',
                podId: '',
                role: 'AGENT',
                skills: [],
                employmentStatus: 'INACTIVE',
                joiningDate: '2099-01-01',
                weeklyOffPreferences: [],
                availability: { isAvailable: false, preferredShift: 'GENERAL' },
                maxDailyBrands: 1,
                compOffBalance: 0,
                createdAt: now,
                updatedAt: now,
              },
              dateStr
            ).unavailable
        );
        return { proc, brand, rule, required, eligibleAssignments };
      })
      .filter((item) => item.required > 0)
      .sort((a, b) => {
        const slackA = a.eligibleAssignments.length - a.required;
        const slackB = b.eligibleAssignments.length - b.required;
        if (slackA !== slackB) return slackA - slackB;
        if (a.brand.resourceType !== b.brand.resourceType) {
          return a.brand.resourceType === 'SINGLE_RESOURCE' ? -1 : 1;
        }
        return a.proc.processCode.localeCompare(b.proc.processCode);
      });

    for (const item of demandItems) {
      const { proc, brand, rule, required, eligibleAssignments } = item;

      let filled = 0;
      for (const e of dayEntryByEmp.values()) {
        if (
          e.status === 'WORKING' &&
          e.allocations.some((a) => a.brandId === brand.id && a.processId === proc.id)
        ) {
          filled++;
        }
      }

      if (filled >= required) continue;

      const candidates = eligibleAssignments
        .filter((asgn) => {
          const emp = empMap.get(asgn.employeeId);
          if (!emp || emp.employmentStatus === 'INACTIVE') return false;
          const entry = dayEntryByEmp.get(emp.id);
          if (!entry || entry.isManualEdit) return false;
          if (entry.status === 'LEAVE' || entry.status === 'COMP_OFF' || entry.status === 'UNAVAILABLE') {
            return false;
          }

          if (
            entry.status !== 'WORKING' &&
            wouldBreakWeeklyOffRule({
              employeeId: emp.id,
              date: dateStr,
              entries: workingEntries,
              previousMonthEntries,
              maxConsecutiveDays: mandatoryConsecutiveLimit,
            }).violates
          ) {
            return false;
          }

          const currentAllocs: RosterAllocation[] =
            entry.status === 'WORKING' ? entry.allocations : [];

          return isAssignmentEligibleForDay({
            employee: emp,
            brandId: brand.id,
            processId: proc.id,
            shiftType: asgn.shiftType || rule.shiftType,
            currentDayAllocations: currentAllocs,
            rulesByProcessId,
          });
        })
        .map((asgn) => {
          const emp = empMap.get(asgn.employeeId)!;
          const entry = dayEntryByEmp.get(emp.id)!;
          const currentAllocs: RosterAllocation[] =
            entry.status === 'WORKING' ? entry.allocations : [];
          return {
            asgn,
            emp,
            score: scoreAssignmentCandidate({
              employee: emp,
              assignment: asgn,
              brandId: brand.id,
              shiftType: asgn.shiftType || rule.shiftType,
              weekday,
              currentDayAllocations: currentAllocs,
              consecutiveDays: getPriorStreak(emp.id),
              mandatoryConsecutiveLimit,
              monthlyWorkingDays: monthlyWorkDays.get(emp.id) ?? 0,
            }),
          };
        })
        .sort((a, b) => {
          if (b.score !== a.score) return b.score - a.score;
          return a.emp.employeeCode.localeCompare(b.emp.employeeCode);
        });

      const needed = required - filled;
      let addedHere = 0;
      for (let i = 0; i < Math.min(needed, candidates.length); i++) {
        const chosen = candidates[i];
        const entry = dayEntryByEmp.get(chosen.emp.id)!;
        const prevStatus = entry.status;
        if (entry.status !== 'WORKING') {
          entry.allocations = [];
          monthlyWorkDays.set(chosen.emp.id, (monthlyWorkDays.get(chosen.emp.id) ?? 0) + 1);
        }
        entry.status = 'WORKING';
        entry.allocations.push({
          brandId: brand.id,
          processId: proc.id,
          shiftType: chosen.asgn.shiftType || rule.shiftType,
        });
        entry.updatedAt = now;
        addedHere++;

        if (!resetNonManualOnDates) {
          changes.push({
            date: dateStr,
            employeeId: chosen.emp.id,
            employeeName: chosen.emp.fullName,
            action: 'ASSIGNED_COVERAGE',
            previousStatus: prevStatus,
            nextStatus: 'WORKING',
            brandId: brand.id,
            brandName: brand.name,
            processId: proc.id,
            processName: proc.name,
          });
        }
      }

      if (filled + addedHere < required) {
        unfilled.push({
          date: dateStr,
          brandId: brand.id,
          brandName: brand.name,
          processId: proc.id,
          processName: proc.name,
          required,
          filled: filled + addedHere,
          reason:
            eligibleAssignments.length === 0
              ? 'No active assigned employees are available on this date.'
              : 'Remaining assigned candidates are at shift/daily-brand capacity or on mandatory weekly off.',
        });
      }
    }

    for (const emp of activeEmployees) {
      const entry = dayEntryByEmp.get(emp.id);
      if (!entry || entry.isManualEdit) continue;
      if (entry.status === 'WORKING' && entry.allocations.length > 0) continue;
      if (entry.status === 'LEAVE' || entry.status === 'COMP_OFF' || entry.status === 'UNAVAILABLE') {
        continue;
      }
      const prevStatus = entry.status;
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
      const nextNotes = resolved.notes || entry.notes;
      if (
        entry.status === resolved.status &&
        entry.allocations.length === 0 &&
        entry.notes === nextNotes
      ) {
        continue;
      }
      entry.status = resolved.status;
      entry.allocations = [];
      if (nextNotes) entry.notes = nextNotes;
      entry.updatedAt = now;

      if (resetNonManualOnDates && prevStatus !== resolved.status) {
        changes.push({
          date: dateStr,
          employeeId: emp.id,
          employeeName: emp.fullName,
          action: 'RESTORED_STATUS',
          previousStatus: prevStatus,
          nextStatus: resolved.status,
          notes: resolved.notes,
        });
      }
    }
  }

  return {
    updatedEntries: workingEntries,
    changes,
    unfilled,
    skippedLockedPublished: false,
  };
}
