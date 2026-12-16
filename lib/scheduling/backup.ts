import type {
  Assignment,
  Brand,
  Employee,
  LeaveRequest,
  Process,
  RosterEntry,
  WorkingRule,
} from '@/lib/domain/types';
import { isDateInRange } from '@/lib/utils';
import {
  hasShiftOverlapConflict,
  isEmployeeOnApprovedLeave,
  isEmployeeUnavailable,
  wouldBreakWeeklyOffRule,
} from './validator';

export interface BackupEligibilityResult {
  eligible: boolean;
  reason?: string;
  hasExistingAssignment: boolean;
  hasSkillMatch: boolean;
  isSamePod: boolean;
  currentBrandCountOnDate: number;
  monthlyWorkingDays: number;
  entry?: RosterEntry;
}

export function evaluateBackupCandidate(params: {
  employee: Employee;
  date: string;
  brand: Brand;
  process: Process;
  assignments: Assignment[];
  rosterEntries: RosterEntry[];
  leaveRequests: LeaveRequest[];
  workingRules: WorkingRule[];
  previousMonthEntries?: RosterEntry[];
  maxConsecutiveWorkingDays?: number;
}): BackupEligibilityResult {
  const {
    employee: emp,
    date,
    brand,
    process,
    assignments,
    rosterEntries,
    leaveRequests,
    workingRules,
    previousMonthEntries = [],
    maxConsecutiveWorkingDays = 6,
  } = params;

  const entry = rosterEntries.find((e) => e.employeeId === emp.id && e.date === date);
  const existingAllocs = entry?.status === 'WORKING' ? entry.allocations : [];
  const currentBrandCountOnDate = new Set(existingAllocs.map((a) => a.brandId)).size;
  const monthlyWorkingDays = rosterEntries.filter(
    (e) => e.employeeId === emp.id && e.status === 'WORKING'
  ).length;
  const isSamePod = emp.podId === brand.podId;
  const hasSkillMatch = emp.skills.some(
    (s) =>
      s.toUpperCase() === process.shortCode.toUpperCase() ||
      s.toUpperCase() === process.category.toUpperCase()
  );
  const hasExistingAssignment = assignments.some(
    (a) =>
      a.employeeId === emp.id &&
      a.brandId === brand.id &&
      a.processId === process.id &&
      a.status === 'ACTIVE' &&
      isDateInRange(date, a.effectiveFrom, a.effectiveTo || undefined)
  );

  const fail = (reason: string): BackupEligibilityResult => ({
    eligible: false,
    reason,
    hasExistingAssignment,
    hasSkillMatch,
    isSamePod,
    currentBrandCountOnDate,
    monthlyWorkingDays,
    entry,
  });

  if (brand.status !== 'ACTIVE' || process.status !== 'ACTIVE' || process.brandId !== brand.id) {
    return fail('Target brand or process is not active.');
  }

  if (emp.employmentStatus === 'INACTIVE') {
    return fail(`${emp.fullName} is marked INACTIVE and cannot be assigned.`);
  }

  const approvedLeave = isEmployeeOnApprovedLeave(emp.id, date, leaveRequests);
  if (approvedLeave) {
    return fail(
      `${emp.fullName} is on approved ${approvedLeave.leaveType} on ${date}.`
    );
  }

  const unavail = isEmployeeUnavailable(emp, date);
  if (unavail.unavailable) {
    return fail(`${emp.fullName} is unavailable on ${date}: ${unavail.reason}.`);
  }

  if (
    entry?.status === 'LEAVE' ||
    entry?.status === 'COMP_OFF' ||
    entry?.status === 'UNAVAILABLE'
  ) {
    return fail(`${emp.fullName} has roster status ${entry.status} on ${date}.`);
  }

  if (existingAllocs.some((a) => a.brandId === brand.id && a.processId === process.id)) {
    return fail(`${emp.fullName} is already assigned to ${brand.name} (${process.shortCode}) on ${date}.`);
  }

  const rulesByProcessId = new Map(workingRules.map((r) => [r.processId, r]));
  const targetShift = rulesByProcessId.get(process.id)?.shiftType ?? 'GENERAL';
  const simulatedAllocs = [
    ...existingAllocs,
    { brandId: brand.id, processId: process.id, shiftType: targetShift },
  ];
  const clash = hasShiftOverlapConflict(simulatedAllocs, emp, rulesByProcessId);
  if (clash.conflict) {
    return fail(clash.reason ?? 'Backup assignment violates shift or daily brand capacity.');
  }

  if (entry?.status !== 'WORKING') {
    const weeklyCheck = wouldBreakWeeklyOffRule({
      employeeId: emp.id,
      date,
      entries: rosterEntries,
      previousMonthEntries,
      maxConsecutiveDays: maxConsecutiveWorkingDays,
    });
    if (weeklyCheck.violates) {
      return fail(
        `Cannot assign backup on ${date}: ${emp.fullName} would work ${weeklyCheck.streakLength} consecutive days without a mandatory weekly off.`
      );
    }
  }

  const roleOrSkillEligible =
    hasSkillMatch ||
    hasExistingAssignment ||
    emp.role === 'SPECIALIST' ||
    emp.role === 'POD_LEAD' ||
    process.category === 'CUSTOM';
  if (!roleOrSkillEligible) {
    return fail(
      `${emp.fullName} lacks an active assignment, ${process.shortCode} skill, or specialist/pod-lead relief eligibility.`
    );
  }

  return {
    eligible: true,
    hasExistingAssignment,
    hasSkillMatch,
    isSamePod,
    currentBrandCountOnDate,
    monthlyWorkingDays,
    entry,
  };
}

export interface BackupCandidate {
  employee: Employee;
  score: number;
  isSamePod: boolean;
  hasSkillMatch: boolean;
  currentDayStatus: string;
  currentBrandCountOnDate: number;
  monthlyWorkingDays: number;
  reasons: string[];
}

export interface FindBackupInput {
  date: string;
  brand: Brand;
  process: Process;
  employees: Employee[];
  assignments: Assignment[];
  rosterEntries: RosterEntry[];
  leaveRequests: LeaveRequest[];
  workingRules: WorkingRule[];
  previousMonthEntries?: RosterEntry[];
  maxConsecutiveWorkingDays?: number;
}

export function findBackupCandidates(input: FindBackupInput): BackupCandidate[] {
  const {
    date,
    brand,
    process,
    employees,
    assignments,
    rosterEntries,
    leaveRequests,
    workingRules,
    previousMonthEntries = [],
    maxConsecutiveWorkingDays = 6,
  } = input;

  const rulesByProcessId = new Map(workingRules.map((r) => [r.processId, r]));
  const targetRule = rulesByProcessId.get(process.id);
  const targetShift = targetRule?.shiftType ?? 'GENERAL';

  const candidates: BackupCandidate[] = [];

  for (const emp of employees) {
    const check = evaluateBackupCandidate({
      employee: emp,
      date,
      brand,
      process,
      assignments,
      rosterEntries,
      leaveRequests,
      workingRules,
      previousMonthEntries,
      maxConsecutiveWorkingDays,
    });
    if (!check.eligible) continue;

    const {
      hasExistingAssignment,
      hasSkillMatch,
      isSamePod,
      currentBrandCountOnDate,
      monthlyWorkingDays,
      entry,
    } = check;

    let score = 0;
    const reasons: string[] = [];

    if (hasExistingAssignment) {
      score += 40;
      reasons.push('Previously trained/assigned on this brand process');
    }
    if (hasSkillMatch) {
      score += 35;
      reasons.push(`Matching ${process.shortCode} process skill`);
    }
    if (isSamePod) {
      score += 25;
      reasons.push('Same operational pod');
    }
    if (emp.role === 'SPECIALIST' || emp.role === 'SENIOR_AGENT') {
      score += 15;
      reasons.push(`${emp.role === 'SPECIALIST' ? 'Cross-pod Specialist' : 'Senior Agent'}`);
    }
    if (currentBrandCountOnDate === 0) {
      score += 30;
      reasons.push(
        entry?.status === 'WEEKLY_OFF'
          ? 'Currently on Weekly Off (eligible for comp-off swap)'
          : entry?.status === 'PUBLIC_HOLIDAY'
            ? 'Primary brand on Public Holiday (eligible for operating brand coverage)'
            : 'Available / Unassigned capacity on this date'
      );
    } else {
      reasons.push(`Handling ${currentBrandCountOnDate} brand(s) (within max ${emp.maxDailyBrands})`);
    }

    if (emp.availability.preferredShift === targetShift) {
      score += 20;
      reasons.push(`Matches preferred ${targetShift} shift`);
    } else {
      score -= 10;
      reasons.push(`Preferred shift is ${emp.availability.preferredShift} (process uses ${targetShift})`);
    }

    score -= monthlyWorkingDays;

    candidates.push({
      employee: emp,
      score,
      isSamePod,
      hasSkillMatch,
      currentDayStatus: entry?.status ?? 'UNSCHEDULED',
      currentBrandCountOnDate,
      monthlyWorkingDays,
      reasons,
    });
  }

  return candidates.sort((a, b) => b.score - a.score);
}
