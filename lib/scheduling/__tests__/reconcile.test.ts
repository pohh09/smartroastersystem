import { describe, expect, it } from 'vitest';
import type {
  AppSettings,
  Assignment,
  Brand,
  Employee,
  LeaveRequest,
  Process,
  PublicHoliday,
  RosterDatabaseSnapshot,
  WorkingRule,
} from '@/lib/domain/types';
import { revalidateAllRostersInSnapshot } from '@/lib/db/revalidate';
import { findBackupCandidates } from '@/lib/scheduling/backup';
import { generateMonthlyRoster } from '@/lib/scheduling/engine';

const TS = '2026-12-01T00:00:00.000Z';

const baseSettings: AppSettings = {
  companyName: 'RosterFlow Test',
  defaultHolidayRegion: 'IN',
  maxConsecutiveWorkingDays: 6,
  preferSoftWeeklyOffsOverCoverageGap: true,
  autoFlagSingleResourceRisk: true,
};

function makeEmp(overrides: Partial<Employee> & { id: string; employeeCode: string }): Employee {
  return {
    fullName: `Emp ${overrides.employeeCode}`,
    email: `${overrides.employeeCode.toLowerCase()}@test.io`,
    podId: 'pod-1',
    role: 'AGENT',
    skills: ['CS', 'NDR'],
    employmentStatus: 'ACTIVE',
    joiningDate: '2026-01-01',
    weeklyOffPreferences: [0],
    availability: { isAvailable: true, preferredShift: 'GENERAL' },
    maxDailyBrands: 2,
    compOffBalance: 0,
    createdAt: TS,
    updatedAt: TS,
    ...overrides,
  };
}

const brandHolidayOff: Brand = {
  id: 'b-hol',
  brandCode: 'B-HOL',
  name: 'Holiday Brand',
  description: 'Closed on public holidays',
  podId: 'pod-1',
  status: 'ACTIVE',
  resourceType: 'SINGLE_RESOURCE',
  defaultOperatingPattern: 'PUBLIC_HOLIDAYS_OFF',
  createdAt: TS,
  updatedAt: TS,
};

const brand365: Brand = {
  id: 'b-365',
  brandCode: 'B-365',
  name: 'AlwaysOpen 365',
  description: 'Operates 365 days',
  podId: 'pod-1',
  status: 'ACTIVE',
  resourceType: 'SINGLE_RESOURCE',
  defaultOperatingPattern: '365_DAYS',
  createdAt: TS,
  updatedAt: TS,
};

const procHol: Process = {
  id: 'p-hol',
  processCode: 'B-HOL-CS',
  brandId: 'b-hol',
  name: 'CS',
  shortCode: 'CS',
  category: 'CS',
  description: 'CS',
  status: 'ACTIVE',
  createdAt: TS,
  updatedAt: TS,
};

const proc365: Process = {
  id: 'p-365',
  processCode: 'B-365-CS',
  brandId: 'b-365',
  name: 'CS',
  shortCode: 'CS',
  category: 'CS',
  description: 'CS',
  status: 'ACTIVE',
  createdAt: TS,
  updatedAt: TS,
};

const ruleHol: WorkingRule = {
  id: 'r-hol',
  brandId: 'b-hol',
  processId: 'p-hol',
  operatingPattern: 'PUBLIC_HOLIDAYS_OFF',
  minDailyStaffing: 1,
  daySpecificStaffing: {},
  shiftType: 'GENERAL',
  exclusiveShift: false,
  createdAt: TS,
  updatedAt: TS,
};

const rule365: WorkingRule = {
  id: 'r-365',
  brandId: 'b-365',
  processId: 'p-365',
  operatingPattern: '365_DAYS',
  minDailyStaffing: 1,
  daySpecificStaffing: {},
  shiftType: 'GENERAL',
  exclusiveShift: false,
  createdAt: TS,
  updatedAt: TS,
};

const christmas: PublicHoliday = {
  id: 'hol-xmas',
  name: 'Christmas Day',
  date: '2026-12-25',
  region: 'IN',
  createdAt: TS,
  updatedAt: TS,
};

describe('Post-generation Employee Backfill & Brand-Specific Holiday Rules', () => {
  it('backfills UNASSIGNED/WEEKLY_OFF/UNAVAILABLE/LEAVE entries without auto-assigning work or altering manual edits', () => {
    const e1 = makeEmp({ id: 'e1', employeeCode: 'EMP-001', weeklyOffPreferences: [0] });
    const asgn1: Assignment = {
      id: 'a1',
      employeeId: 'e1',
      brandId: 'b-hol',
      processId: 'p-hol',
      allocationType: 'PRIMARY',
      shiftType: 'GENERAL',
      status: 'ACTIVE',
      effectiveFrom: '2026-01-01',
      createdAt: TS,
      updatedAt: TS,
    };

    const generated = generateMonthlyRoster({
      month: 12,
      year: 2026,
      employees: [e1],
      brands: [brandHolidayOff],
      processes: [procHol],
      workingRules: [ruleHol],
      assignments: [asgn1],
      publicHolidays: [christmas],
      leaveRequests: [],
      settings: baseSettings,
    });

    // Mark a manual edit on e1 (Dec 10) that must stay preserved
    const entriesWithManual = generated.entries.map((entry) =>
      entry.employeeId === 'e1' && entry.date === '2026-12-10'
        ? { ...entry, isManualEdit: true, notes: 'Manual keep' }
        : entry
    );

    // Now hire e2 mid-month (joining Dec 10), unavailable Dec 15, approved leave Dec 22, weekly off pref Sunday [0]
    const e2 = makeEmp({
      id: 'e2',
      employeeCode: 'EMP-002',
      joiningDate: '2026-12-10',
      weeklyOffPreferences: [0],
      availability: {
        isAvailable: true,
        unavailableFrom: '2026-12-15',
        unavailableTo: '2026-12-15',
        reason: 'Onboarding orientation',
        preferredShift: 'GENERAL',
      },
    });
    const e2Leave: LeaveRequest = {
      id: 'lv-e2',
      employeeId: 'e2',
      leaveType: 'COMP_OFF',
      startDate: '2026-12-22',
      endDate: '2026-12-22',
      status: 'APPROVED',
      reason: 'Pre-approved comp-off',
      createdAt: TS,
      updatedAt: TS,
    };

    const db: RosterDatabaseSnapshot = {
      pods: [],
      employees: [e1, e2],
      brands: [brandHolidayOff],
      processes: [procHol],
      workingRules: [ruleHol],
      assignments: [asgn1],
      publicHolidays: [christmas],
      leaveRequests: [e2Leave],
      rosters: [generated.roster],
      rosterEntries: entriesWithManual,
      conflicts: generated.conflicts,
      settings: baseSettings,
    };

    revalidateAllRostersInSnapshot(db, 'Employee Added');

    const e2Entries = db.rosterEntries.filter((e) => e.employeeId === 'e2');
    expect(e2Entries).toHaveLength(31);

    expect(e2Entries.every((e) => e.allocations.length === 0)).toBe(true);
    expect(e2Entries.filter((e) => e.status === 'WORKING')).toHaveLength(0);

    // Dec 1..9 before joining -> UNAVAILABLE
    expect(e2Entries.find((e) => e.date === '2026-12-05')?.status).toBe('UNAVAILABLE');
    // Dec 15 unavailable window -> UNAVAILABLE
    expect(e2Entries.find((e) => e.date === '2026-12-15')?.status).toBe('UNAVAILABLE');
    // Dec 22 approved COMP_OFF -> COMP_OFF
    expect(e2Entries.find((e) => e.date === '2026-12-22')?.status).toBe('COMP_OFF');
    // Dec 13, 20, 27 Sundays after joining -> WEEKLY_OFF (actual weekly-off rule preserved)
    expect(e2Entries.find((e) => e.date === '2026-12-13')?.status).toBe('WEEKLY_OFF');
    expect(e2Entries.find((e) => e.date === '2026-12-20')?.status).toBe('WEEKLY_OFF');
    // Dec 11 regular weekday -> UNASSIGNED (NOT WEEKLY_OFF)
    expect(e2Entries.find((e) => e.date === '2026-12-11')?.status).toBe('UNASSIGNED');
    // Dec 25 Christmas (e2 has 0 brand assignments) -> NOT blocked as PUBLIC_HOLIDAY, remains UNASSIGNED
    expect(e2Entries.find((e) => e.date === '2026-12-25')?.status).toBe('UNASSIGNED');

    const updatedRoster = db.rosters[0];
    expect(updatedRoster.summary.unassignedDays).toBe(17);
    expect(e2Entries.filter((e) => e.status === 'WEEKLY_OFF')).toHaveLength(3);
    expect(updatedRoster.summary.weeklyOffs).toBe(6); // 3 Sundays for e2 + 3 mandatory weekly offs for e1

    const e1Manual = db.rosterEntries.find((e) => e.employeeId === 'e1' && e.date === '2026-12-10');
    expect(e1Manual?.isManualEdit).toBe(true);
    expect(e1Manual?.notes).toBe('Manual keep');
  });

  it('keeps an employee eligible for 365-day brands on a holiday even if another brand observes the holiday', () => {
    const e1 = makeEmp({ id: 'e1', employeeCode: 'EMP-001', skills: ['CS'] });
    const e2 = makeEmp({
      id: 'e2',
      employeeCode: 'EMP-002',
      skills: ['CS'],
      availability: {
        isAvailable: false,
        unavailableFrom: '2026-12-25',
        unavailableTo: '2026-12-25',
        preferredShift: 'GENERAL',
      },
    });
    const asgnHol: Assignment = {
      id: 'a-hol',
      employeeId: 'e1',
      brandId: 'b-hol',
      processId: 'p-hol',
      allocationType: 'PRIMARY',
      shiftType: 'GENERAL',
      status: 'ACTIVE',
      effectiveFrom: '2026-01-01',
      createdAt: TS,
      updatedAt: TS,
    };
    const asgn365: Assignment = {
      id: 'a-365',
      employeeId: 'e2',
      brandId: 'b-365',
      processId: 'p-365',
      allocationType: 'PRIMARY',
      shiftType: 'GENERAL',
      status: 'ACTIVE',
      effectiveFrom: '2026-01-01',
      createdAt: TS,
      updatedAt: TS,
    };

    const sundayAndHolRule: WorkingRule = {
      ...ruleHol,
      operatingPattern: 'SUNDAYS_AND_HOLIDAYS_OFF',
    };

    const generated = generateMonthlyRoster({
      month: 12,
      year: 2026,
      employees: [e1, e2],
      brands: [brandHolidayOff, brand365],
      processes: [procHol, proc365],
      workingRules: [sundayAndHolRule, rule365],
      assignments: [asgnHol, asgn365],
      publicHolidays: [christmas],
      leaveRequests: [],
      settings: baseSettings,
    });

    // e1 is PUBLIC_HOLIDAY on Dec 25 because b-hol observes Christmas
    const e1Xmas = generated.entries.find((e) => e.employeeId === 'e1' && e.date === '2026-12-25');
    expect(e1Xmas?.status).toBe('PUBLIC_HOLIDAY');

    // e2 (assigned to 365-day b-365) is unavailable on Dec 25 -> b-365 needs backup on Christmas
    // Backup finder MUST still recommend e1 as eligible for b-365 on Dec 25!
    const candidates = findBackupCandidates({
      date: '2026-12-25',
      brand: brand365,
      process: proc365,
      employees: [e1, e2],
      assignments: [asgnHol, asgn365],
      rosterEntries: generated.entries,
      leaveRequests: [],
      workingRules: [sundayAndHolRule, rule365],
    });
    expect(candidates.map((c) => c.employee.id)).toContain('e1');
  });

  it('never modifies PUBLISHED roster history when a new employee is added', () => {
    const e1 = makeEmp({ id: 'e1', employeeCode: 'EMP-001', weeklyOffPreferences: [0] });
    const asgn1: Assignment = {
      id: 'a1',
      employeeId: 'e1',
      brandId: 'b-hol',
      processId: 'p-hol',
      allocationType: 'PRIMARY',
      shiftType: 'GENERAL',
      status: 'ACTIVE',
      effectiveFrom: '2026-01-01',
      createdAt: TS,
      updatedAt: TS,
    };

    const sundayOffRule: WorkingRule = {
      ...ruleHol,
      operatingPattern: 'SUNDAYS_AND_HOLIDAYS_OFF',
    };

    const generated = generateMonthlyRoster({
      month: 12,
      year: 2026,
      employees: [e1],
      brands: [brandHolidayOff],
      processes: [procHol],
      workingRules: [sundayOffRule],
      assignments: [asgn1],
      publicHolidays: [christmas],
      leaveRequests: [],
      settings: baseSettings,
    });

    const publishedRoster = {
      ...generated.roster,
      status: 'PUBLISHED' as const,
      publishedAt: '2026-12-01T10:00:00.000Z',
    };
    const originalAuditLen = publishedRoster.auditLog.length;

    const e2 = makeEmp({ id: 'e2', employeeCode: 'EMP-002' });
    const db: RosterDatabaseSnapshot = {
      pods: [],
      employees: [e1, e2],
      brands: [brandHolidayOff],
      processes: [procHol],
      workingRules: [sundayOffRule],
      assignments: [asgn1],
      publicHolidays: [christmas],
      leaveRequests: [],
      rosters: [publishedRoster],
      rosterEntries: generated.entries,
      conflicts: generated.conflicts,
      settings: baseSettings,
    };

    revalidateAllRostersInSnapshot(db, 'Employee Added');

    // Published roster remains untouched
    expect(db.rosters[0].status).toBe('PUBLISHED');
    expect(db.rosters[0].publishedAt).toBe('2026-12-01T10:00:00.000Z');
    expect(db.rosters[0].auditLog).toHaveLength(originalAuditLen);
    expect(db.rosterEntries).toHaveLength(31);
    expect(db.rosterEntries.some((e) => e.employeeId === 'e2')).toBe(false);
  });
});
