import type {
  Assignment,
  Brand,
  Employee,
  LeaveRequest,
  Process,
  RosterEntry,
  WorkingRule,
} from '@/lib/domain/types';
import {
  hasShiftOverlapConflict,
  isEmployeeOnApprovedLeave,
  isEmployeeUnavailable,
  wouldBreakWeeklyOffRule,
} from './validator';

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

  const entriesOnDate = new Map(
    rosterEntries.filter((e) => e.date === date).map((e) => [e.employeeId, e])
  );

  const monthlyWorkCounts = new Map<string, number>();
  for (const e of rosterEntries) {
    if (e.status === 'WORKING') {
      monthlyWorkCounts.set(e.employeeId, (monthlyWorkCounts.get(e.employeeId) ?? 0) + 1);
    }
  }

  const candidates: BackupCandidate[] = [];

  for (const emp of employees) {
    if (emp.employmentStatus === 'INACTIVE') continue;
    if (isEmployeeOnApprovedLeave(emp.id, date, leaveRequests)) continue;
    if (isEmployeeUnavailable(emp, date).unavailable) continue;

    const entry = entriesOnDate.get(emp.id);
    if (
      entry?.status === 'LEAVE' ||
      entry?.status === 'COMP_OFF' ||
      entry?.status === 'UNAVAILABLE'
    ) {
      continue;
    }

    const existingAllocs = entry?.status === 'WORKING' ? entry.allocations : [];

    // Already working on this exact process today -> not a new backup
    if (
      existingAllocs.some((a) => a.brandId === brand.id && a.processId === process.id)
    ) {
      continue;
    }

    // Check if adding this allocation would cause shift/capacity conflict
    const simulatedAllocs = [
      ...existingAllocs,
      { brandId: brand.id, processId: process.id, shiftType: targetShift },
    ];
    const clash = hasShiftOverlapConflict(simulatedAllocs, emp, rulesByProcessId);
    if (clash.conflict) continue;

    if (
      entry?.status !== 'WORKING' &&
      wouldBreakWeeklyOffRule({
        employeeId: emp.id,
        date,
        entries: rosterEntries,
        previousMonthEntries,
        maxConsecutiveDays: maxConsecutiveWorkingDays,
      }).violates
    ) {
      continue;
    }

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
        a.status === 'ACTIVE'
    );

    const isEligible =
      hasSkillMatch ||
      hasExistingAssignment ||
      emp.role === 'SPECIALIST' ||
      emp.role === 'POD_LEAD' ||
      process.category === 'CUSTOM';

    if (!isEligible) continue;

    const currentBrandCountOnDate = new Set(existingAllocs.map((a) => a.brandId)).size;
    const monthlyWorkingDays = monthlyWorkCounts.get(emp.id) ?? 0;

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
