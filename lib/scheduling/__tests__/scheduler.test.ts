import { describe, expect, it } from 'vitest';
import type {
  AppSettings,
  Assignment,
  Brand,
  Employee,
  LeaveRequest,
  Process,
  PublicHoliday,
  RosterEntry,
  WorkingRule,
} from '@/lib/domain/types';
import { generateMonthlyRoster } from '@/lib/scheduling/engine';
import { validateRoster } from '@/lib/scheduling/validator';
import { isOperatingDay } from '@/lib/scheduling/calendar';
import { findBackupCandidates } from '@/lib/scheduling/backup';
import { buildInitialSeedData } from '@/lib/db/seedData';

const TS = '2026-12-01T00:00:00.000Z';

const baseSettings: AppSettings = {
  companyName: 'RosterFlow Test',
  defaultHolidayRegion: 'IN',
  maxConsecutiveWorkingDays: 6,
  preferSoftWeeklyOffsOverCoverageGap: true,
  autoFlagSingleResourceRisk: true,
};

function makeEmployee(overrides: Partial<Employee> & { id: string; employeeCode: string }): Employee {
  return {
    fullName: `Employee ${overrides.employeeCode}`,
    email: `${overrides.employeeCode.toLowerCase()}@test.io`,
    podId: 'pod-1',
    role: 'AGENT',
    skills: ['CS', 'ACC', 'RETENTION', 'NDR'],
    employmentStatus: 'ACTIVE',
    joiningDate: '2025-01-01',
    weeklyOffPreferences: [0],
    availability: { isAvailable: true, preferredShift: 'GENERAL' },
    maxDailyBrands: 2,
    compOffBalance: 0,
    createdAt: TS,
    updatedAt: TS,
    ...overrides,
  };
}

function makeBrand(overrides: Partial<Brand> & { id: string; name: string }): Brand {
  return {
    brandCode: overrides.id.toUpperCase(),
    description: 'Test brand',
    podId: 'pod-1',
    status: 'ACTIVE',
    resourceType: 'SINGLE_RESOURCE',
    defaultOperatingPattern: 'PUBLIC_HOLIDAYS_OFF',
    createdAt: TS,
    updatedAt: TS,
    ...overrides,
  };
}

function makeProcessAndRule(opts: {
  id: string;
  brandId: string;
  pattern: WorkingRule['operatingPattern'];
  minDailyStaffing?: number;
  shiftType?: WorkingRule['shiftType'];
  exclusiveShift?: boolean;
}): { process: Process; rule: WorkingRule } {
  return {
    process: {
      id: opts.id,
      processCode: opts.id.toUpperCase(),
      brandId: opts.brandId,
      name: 'Customer Support',
      shortCode: 'CS',
      category: 'CS',
      description: 'Test process',
      status: 'ACTIVE',
      createdAt: TS,
      updatedAt: TS,
    },
    rule: {
      id: `rule-${opts.id}`,
      brandId: opts.brandId,
      processId: opts.id,
      operatingPattern: opts.pattern,
      minDailyStaffing: opts.minDailyStaffing ?? 1,
      daySpecificStaffing: {},
      shiftType: opts.shiftType ?? 'GENERAL',
      exclusiveShift: opts.exclusiveShift ?? false,
      createdAt: TS,
      updatedAt: TS,
    },
  };
}

function makeAssignment(
  id: string,
  employeeId: string,
  brandId: string,
  processId: string,
  shiftType: Assignment['shiftType'] = 'GENERAL'
): Assignment {
  return {
    id,
    employeeId,
    brandId,
    processId,
    allocationType: 'PRIMARY',
    shiftType,
    status: 'ACTIVE',
    effectiveFrom: '2025-01-01',
    createdAt: TS,
    updatedAt: TS,
  };
}

const christmasHoliday: PublicHoliday = {
  id: 'hol-xmas',
  name: 'Christmas Day',
  date: '2026-12-25',
  region: 'IN',
  createdAt: TS,
  updatedAt: TS,
};

describe('RosterFlow Deterministic Scheduling & Validation Engine', () => {
  it('1. A 365-day brand receives coverage on Sundays and public holidays (with relief backup)', () => {
    const emp = makeEmployee({ id: 'e1', employeeCode: 'EMP-001', weeklyOffPreferences: [0] });
    const relief = makeEmployee({ id: 'e2', employeeCode: 'EMP-002', weeklyOffPreferences: [3] });
    const brand = makeBrand({ id: 'b1', name: 'AllYear Brand', defaultOperatingPattern: '365_DAYS' });
    const { process, rule } = makeProcessAndRule({ id: 'p1', brandId: 'b1', pattern: '365_DAYS' });
    const asgn1 = makeAssignment('a1', 'e1', 'b1', 'p1');
    const asgn2: Assignment = { ...makeAssignment('a2', 'e2', 'b1', 'p1'), allocationType: 'BACKUP' };

    const result = generateMonthlyRoster({
      month: 12,
      year: 2026,
      employees: [emp, relief],
      brands: [brand],
      processes: [process],
      workingRules: [rule],
      assignments: [asgn1, asgn2],
      publicHolidays: [christmasHoliday],
      leaveRequests: [],
      settings: baseSettings,
    });

    // 2026-12-06 is a Sunday, 2026-12-25 is Christmas
    const sundayWorking = result.entries.filter((e) => e.date === '2026-12-06' && e.status === 'WORKING');
    const holidayWorking = result.entries.filter((e) => e.date === '2026-12-25' && e.status === 'WORKING');

    expect(sundayWorking.length).toBeGreaterThanOrEqual(1);
    expect(holidayWorking.length).toBeGreaterThanOrEqual(1);
    expect(result.roster.summary.coveragePercentage).toBe(100);
    expect(result.roster.summary.criticalConflicts).toBe(0);
  });

  it('2. A holiday-off brand does not require staffing on public holidays', () => {
    const emp = makeEmployee({ id: 'e1', employeeCode: 'EMP-001' });
    const brand = makeBrand({ id: 'b1', name: 'HolidayOff Brand', defaultOperatingPattern: 'PUBLIC_HOLIDAYS_OFF' });
    const { process, rule } = makeProcessAndRule({ id: 'p1', brandId: 'b1', pattern: 'PUBLIC_HOLIDAYS_OFF' });
    const asgn = makeAssignment('a1', 'e1', 'b1', 'p1');

    expect(isOperatingDay('2026-12-25', 'PUBLIC_HOLIDAYS_OFF', [christmasHoliday])).toBe(false);
    expect(isOperatingDay('2026-12-06', 'PUBLIC_HOLIDAYS_OFF', [christmasHoliday])).toBe(true);

    const result = generateMonthlyRoster({
      month: 12,
      year: 2026,
      employees: [emp],
      brands: [brand],
      processes: [process],
      workingRules: [rule],
      assignments: [asgn],
      publicHolidays: [christmasHoliday],
      leaveRequests: [],
      settings: baseSettings,
    });

    const holidayEntry = result.entries.find((e) => e.date === '2026-12-25');
    expect(holidayEntry?.status).toBe('PUBLIC_HOLIDAY');
    expect(holidayEntry?.allocations).toHaveLength(0);
  });

  it('3. A Sunday-off brand does not require Sunday staffing', () => {
    const emp = makeEmployee({ id: 'e1', employeeCode: 'EMP-001', weeklyOffPreferences: [0] });
    const brand = makeBrand({ id: 'b1', name: 'SundayOff Brand', defaultOperatingPattern: 'SUNDAYS_AND_HOLIDAYS_OFF' });
    const { process, rule } = makeProcessAndRule({ id: 'p1', brandId: 'b1', pattern: 'SUNDAYS_AND_HOLIDAYS_OFF' });
    const asgn = makeAssignment('a1', 'e1', 'b1', 'p1');

    const result = generateMonthlyRoster({
      month: 12,
      year: 2026,
      employees: [emp],
      brands: [brand],
      processes: [process],
      workingRules: [rule],
      assignments: [asgn],
      publicHolidays: [christmasHoliday],
      leaveRequests: [],
      settings: baseSettings,
    });

    const sundayEntry = result.entries.find((e) => e.date === '2026-12-06');
    const holidayEntry = result.entries.find((e) => e.date === '2026-12-25');
    expect(sundayEntry?.status).toBe('WEEKLY_OFF');
    expect(holidayEntry?.status).toBe('PUBLIC_HOLIDAY');
    expect(result.roster.summary.criticalConflicts).toBe(0);
  });

  it('4. Approved leave prevents employee assignment', () => {
    const emp = makeEmployee({ id: 'e1', employeeCode: 'EMP-001' });
    const brand = makeBrand({ id: 'b1', name: 'Solstice' });
    const { process, rule } = makeProcessAndRule({ id: 'p1', brandId: 'b1', pattern: 'SUNDAYS_AND_HOLIDAYS_OFF' });
    const asgn = makeAssignment('a1', 'e1', 'b1', 'p1');
    const leave: LeaveRequest = {
      id: 'l1',
      employeeId: 'e1',
      leaveType: 'PLANNED',
      startDate: '2026-12-15',
      endDate: '2026-12-16',
      status: 'APPROVED',
      reason: 'Vacation',
      createdAt: TS,
      updatedAt: TS,
    };

    const result = generateMonthlyRoster({
      month: 12,
      year: 2026,
      employees: [emp],
      brands: [brand],
      processes: [process],
      workingRules: [rule],
      assignments: [asgn],
      publicHolidays: [],
      leaveRequests: [leave],
      settings: baseSettings,
    });

    const dec15 = result.entries.find((e) => e.date === '2026-12-15');
    const dec16 = result.entries.find((e) => e.date === '2026-12-16');
    expect(dec15?.status).toBe('LEAVE');
    expect(dec15?.allocations).toHaveLength(0);
    expect(dec16?.status).toBe('LEAVE');
  });

  it('5. Weekly offs are respected when staffing permits', () => {
    const e1 = makeEmployee({ id: 'e1', employeeCode: 'EMP-001', weeklyOffPreferences: [0] });
    const e2 = makeEmployee({ id: 'e2', employeeCode: 'EMP-002', weeklyOffPreferences: [3] });
    const brand = makeBrand({ id: 'b1', name: 'MultiBrand', resourceType: 'MULTI_RESOURCE' });
    const { process, rule } = makeProcessAndRule({ id: 'p1', brandId: 'b1', pattern: '365_DAYS', minDailyStaffing: 1 });
    const assignments = [
      makeAssignment('a1', 'e1', 'b1', 'p1'),
      makeAssignment('a2', 'e2', 'b1', 'p1'),
    ];

    const result = generateMonthlyRoster({
      month: 12,
      year: 2026,
      employees: [e1, e2],
      brands: [brand],
      processes: [process],
      workingRules: [rule],
      assignments,
      publicHolidays: [],
      leaveRequests: [],
      settings: baseSettings,
    });

    // 2026-12-06 is Sunday -> e1 should get WEEKLY_OFF while e2 covers!
    const e1Sun = result.entries.find((e) => e.employeeId === 'e1' && e.date === '2026-12-06');
    const e2Sun = result.entries.find((e) => e.employeeId === 'e2' && e.date === '2026-12-06');
    expect(e1Sun?.status).toBe('WEEKLY_OFF');
    expect(e2Sun?.status).toBe('WORKING');

    // 2026-12-09 is Wednesday -> e2 should get WEEKLY_OFF while e1 covers!
    const e1Wed = result.entries.find((e) => e.employeeId === 'e1' && e.date === '2026-12-09');
    const e2Wed = result.entries.find((e) => e.employeeId === 'e2' && e.date === '2026-12-09');
    expect(e2Wed?.status).toBe('WEEKLY_OFF');
    expect(e1Wed?.status).toBe('WORKING');
  });

  it('6. Multiple employees can cover the same process', () => {
    const e1 = makeEmployee({ id: 'e1', employeeCode: 'EMP-001', weeklyOffPreferences: [1] });
    const e2 = makeEmployee({ id: 'e2', employeeCode: 'EMP-002', weeklyOffPreferences: [2] });
    const brand = makeBrand({ id: 'b1', name: 'Kinetix', resourceType: 'MULTI_RESOURCE' });
    const { process, rule } = makeProcessAndRule({
      id: 'p1',
      brandId: 'b1',
      pattern: 'SUNDAYS_AND_HOLIDAYS_OFF',
      minDailyStaffing: 2,
    });
    const assignments = [
      makeAssignment('a1', 'e1', 'b1', 'p1'),
      makeAssignment('a2', 'e2', 'b1', 'p1'),
    ];

    const result = generateMonthlyRoster({
      month: 12,
      year: 2026,
      employees: [e1, e2],
      brands: [brand],
      processes: [process],
      workingRules: [rule],
      assignments,
      publicHolidays: [],
      leaveRequests: [],
      settings: baseSettings,
    });

    const dec10Working = result.entries.filter(
      (e) => e.date === '2026-12-10' && e.status === 'WORKING'
    );
    expect(dec10Working).toHaveLength(2);
    expect(result.roster.summary.coveragePercentage).toBe(100);
  });

  it('7. Single-resource brand unavailability produces a critical coverage conflict', () => {
    const emp = makeEmployee({
      id: 'e1',
      employeeCode: 'EMP-001',
      availability: {
        isAvailable: false,
        unavailableFrom: '2026-12-17',
        unavailableTo: '2026-12-17',
        reason: 'Medical emergency',
        preferredShift: 'GENERAL',
      },
    });
    const brand = makeBrand({ id: 'b1', name: 'Aurelia Skincare', resourceType: 'SINGLE_RESOURCE' });
    const { process, rule } = makeProcessAndRule({ id: 'p1', brandId: 'b1', pattern: 'SUNDAYS_AND_HOLIDAYS_OFF' });
    const asgn = makeAssignment('a1', 'e1', 'b1', 'p1');

    const result = generateMonthlyRoster({
      month: 12,
      year: 2026,
      employees: [emp],
      brands: [brand],
      processes: [process],
      workingRules: [rule],
      assignments: [asgn],
      publicHolidays: [],
      leaveRequests: [],
      settings: baseSettings,
    });

    const dec17Conflict = result.conflicts.find(
      (c) => c.date === '2026-12-17' && c.severity === 'CRITICAL'
    );
    expect(dec17Conflict).toBeDefined();
    expect(dec17Conflict?.type).toBe('NO_AVAILABLE_EMPLOYEE');
    expect(result.roster.status).toBe('CONFLICTED');
  });

  it('8. Multiple-resource brand maintains coverage when one employee is unavailable', () => {
    const e1 = makeEmployee({
      id: 'e1',
      employeeCode: 'EMP-001',
      availability: {
        isAvailable: false,
        unavailableFrom: '2026-12-17',
        unavailableTo: '2026-12-17',
        preferredShift: 'GENERAL',
      },
    });
    const e2 = makeEmployee({ id: 'e2', employeeCode: 'EMP-002', weeklyOffPreferences: [0] });
    const brand = makeBrand({ id: 'b1', name: 'Veloce Athletics', resourceType: 'MULTI_RESOURCE' });
    const { process, rule } = makeProcessAndRule({
      id: 'p1',
      brandId: 'b1',
      pattern: 'SUNDAYS_AND_HOLIDAYS_OFF',
      minDailyStaffing: 1,
    });
    const assignments = [
      makeAssignment('a1', 'e1', 'b1', 'p1'),
      makeAssignment('a2', 'e2', 'b1', 'p1'),
    ];

    const result = generateMonthlyRoster({
      month: 12,
      year: 2026,
      employees: [e1, e2],
      brands: [brand],
      processes: [process],
      workingRules: [rule],
      assignments,
      publicHolidays: [],
      leaveRequests: [],
      settings: baseSettings,
    });

    const dec17Critical = result.conflicts.filter(
      (c) => c.date === '2026-12-17' && c.severity === 'CRITICAL'
    );
    expect(dec17Critical).toHaveLength(0);
    const e2Dec17 = result.entries.find((e) => e.employeeId === 'e2' && e.date === '2026-12-17');
    expect(e2Dec17?.status).toBe('WORKING');
  });

  it('9. An employee cannot be double-booked across incompatible shifts', () => {
    const emp = makeEmployee({ id: 'e1', employeeCode: 'EMP-001', maxDailyBrands: 2 });
    const b1 = makeBrand({ id: 'b1', name: 'Morning Brand' });
    const b2 = makeBrand({ id: 'b2', name: 'Evening Brand' });
    const p1 = makeProcessAndRule({ id: 'p1', brandId: 'b1', pattern: 'SUNDAYS_AND_HOLIDAYS_OFF', shiftType: 'MORNING' });
    const p2 = makeProcessAndRule({ id: 'p2', brandId: 'b2', pattern: 'SUNDAYS_AND_HOLIDAYS_OFF', shiftType: 'EVENING' });

    const result = generateMonthlyRoster({
      month: 12,
      year: 2026,
      employees: [emp],
      brands: [b1, b2],
      processes: [p1.process, p2.process],
      workingRules: [p1.rule, p2.rule],
      assignments: [
        makeAssignment('a1', 'e1', 'b1', 'p1', 'MORNING'),
        makeAssignment('a2', 'e1', 'b2', 'p2', 'EVENING'),
      ],
      publicHolidays: [],
      leaveRequests: [],
      settings: baseSettings,
    });

    // Engine will never assign both MORNING and EVENING to emp on the same day -> b2 will be flagged uncovered rather than double-booking
    const workingEntries = result.entries.filter((e) => e.status === 'WORKING');
    for (const entry of workingEntries) {
      const shifts = new Set(entry.allocations.map((a) => a.shiftType));
      expect(!(shifts.has('MORNING') && shifts.has('EVENING'))).toBe(true);
    }

    // Also test validator directly when a manual edit forces double-booking
    const badEntry: RosterEntry = {
      id: 'bad-1',
      rosterId: 'r1',
      date: '2026-12-10',
      employeeId: 'e1',
      status: 'WORKING',
      allocations: [
        { brandId: 'b1', processId: 'p1', shiftType: 'MORNING' },
        { brandId: 'b2', processId: 'p2', shiftType: 'EVENING' },
      ],
      isManualEdit: true,
      createdAt: TS,
      updatedAt: TS,
    };
    const val = validateRoster({
      rosterId: 'r1',
      month: 12,
      year: 2026,
      entries: [badEntry],
      employees: [emp],
      brands: [b1, b2],
      processes: [p1.process, p2.process],
      workingRules: [p1.rule, p2.rule],
      assignments: [],
      publicHolidays: [],
      leaveRequests: [],
      settings: baseSettings,
    });
    expect(val.conflicts.some((c) => c.type === 'DOUBLE_BOOKING')).toBe(true);
  });

  it('10. Manual schedule changes trigger revalidation and detect resulting gaps', () => {
    const emp = makeEmployee({ id: 'e1', employeeCode: 'EMP-001' });
    const brand = makeBrand({ id: 'b1', name: 'Aurelia' });
    const { process, rule } = makeProcessAndRule({ id: 'p1', brandId: 'b1', pattern: 'SUNDAYS_AND_HOLIDAYS_OFF' });
    const asgn = makeAssignment('a1', 'e1', 'b1', 'p1');

    const initial = generateMonthlyRoster({
      month: 12,
      year: 2026,
      employees: [emp],
      brands: [brand],
      processes: [process],
      workingRules: [rule],
      assignments: [asgn],
      publicHolidays: [],
      leaveRequests: [],
      settings: baseSettings,
    });
    expect(initial.roster.summary.criticalConflicts).toBe(0);

    // Manually flip 2026-12-10 from WORKING to WEEKLY_OFF
    const editedEntries = initial.entries.map((e) =>
      e.date === '2026-12-10'
        ? { ...e, status: 'WEEKLY_OFF' as const, allocations: [], isManualEdit: true }
        : e
    );

    const revalidated = validateRoster({
      rosterId: initial.roster.id,
      month: 12,
      year: 2026,
      entries: editedEntries,
      employees: [emp],
      brands: [brand],
      processes: [process],
      workingRules: [rule],
      assignments: [asgn],
      publicHolidays: [],
      leaveRequests: [],
      settings: baseSettings,
    });

    expect(revalidated.isValid).toBe(false);
    expect(revalidated.conflicts.some((c) => c.date === '2026-12-10' && c.severity === 'CRITICAL')).toBe(true);
  });

  it('11. Minimum staffing requirements (e.g. 2 staff) are enforced', () => {
    const e1 = makeEmployee({ id: 'e1', employeeCode: 'EMP-001', weeklyOffPreferences: [0] });
    const e2 = makeEmployee({ id: 'e2', employeeCode: 'EMP-002', weeklyOffPreferences: [0] });
    const brand = makeBrand({ id: 'b1', name: 'HighVolume', resourceType: 'MULTI_RESOURCE' });
    const { process, rule } = makeProcessAndRule({
      id: 'p1',
      brandId: 'b1',
      pattern: 'SUNDAYS_AND_HOLIDAYS_OFF',
      minDailyStaffing: 2,
    });

    // Only 1 employee assigned to a process needing minDailyStaffing = 2
    const result = generateMonthlyRoster({
      month: 12,
      year: 2026,
      employees: [e1, e2],
      brands: [brand],
      processes: [process],
      workingRules: [rule],
      assignments: [makeAssignment('a1', 'e1', 'b1', 'p1')],
      publicHolidays: [],
      leaveRequests: [],
      settings: baseSettings,
    });

    expect(result.roster.status).toBe('CONFLICTED');
    expect(result.conflicts.some((c) => c.type === 'INSUFFICIENT_STAFFING')).toBe(true);
  });

  it('12. Impossible scheduling scenario is flagged and never silently marked valid', () => {
    const brand = makeBrand({ id: 'b1', name: 'Unstaffed Brand' });
    const { process, rule } = makeProcessAndRule({ id: 'p1', brandId: 'b1', pattern: '365_DAYS', minDailyStaffing: 2 });

    const result = generateMonthlyRoster({
      month: 12,
      year: 2026,
      employees: [],
      brands: [brand],
      processes: [process],
      workingRules: [rule],
      assignments: [],
      publicHolidays: [],
      leaveRequests: [],
      settings: baseSettings,
    });

    expect(result.roster.status).toBe('CONFLICTED');
    expect(result.roster.summary.coveragePercentage).toBe(0);
    expect(result.roster.summary.criticalConflicts).toBe(31);
    expect(result.conflicts[0]?.type).toBe('NO_AVAILABLE_EMPLOYEE');
  });

  it('13. Backup finder suggests only eligible skilled/available employees within capacity', () => {
    const brand = makeBrand({ id: 'b1', name: 'Aurelia', podId: 'pod-1' });
    const ndrProc: Process = {
      id: 'p-ndr',
      processCode: 'B1-NDR',
      brandId: 'b1',
      name: 'Non-Delivery Report (NDR)',
      shortCode: 'NDR',
      category: 'NDR',
      description: 'NDR',
      status: 'ACTIVE',
      createdAt: TS,
      updatedAt: TS,
    };
    const ndrRule: WorkingRule = {
      id: 'r-ndr',
      brandId: 'b1',
      processId: 'p-ndr',
      operatingPattern: 'SUNDAYS_AND_HOLIDAYS_OFF',
      minDailyStaffing: 1,
      daySpecificStaffing: {},
      shiftType: 'GENERAL',
      exclusiveShift: false,
      createdAt: TS,
      updatedAt: TS,
    };

    const skilledAvailable = makeEmployee({ id: 'e-ok', employeeCode: 'E1', skills: ['NDR'], podId: 'pod-1' });
    const unskilledAgent = makeEmployee({ id: 'e-noskill', employeeCode: 'E2', skills: ['CS'], role: 'AGENT' });
    const onLeave = makeEmployee({ id: 'e-leave', employeeCode: 'E3', skills: ['NDR'] });
    const inactive = makeEmployee({ id: 'e-inact', employeeCode: 'E4', skills: ['NDR'], employmentStatus: 'INACTIVE' });

    const leave: LeaveRequest = {
      id: 'lv-1',
      employeeId: 'e-leave',
      leaveType: 'PLANNED',
      startDate: '2026-12-17',
      endDate: '2026-12-17',
      status: 'APPROVED',
      reason: 'Off',
      createdAt: TS,
      updatedAt: TS,
    };

    const candidates = findBackupCandidates({
      date: '2026-12-17',
      brand,
      process: ndrProc,
      employees: [skilledAvailable, unskilledAgent, onLeave, inactive],
      assignments: [],
      rosterEntries: [],
      leaveRequests: [leave],
      workingRules: [ndrRule],
    });

    expect(candidates.map((c) => c.employee.id)).toEqual(['e-ok']);
  });

  it('14. Removing an assignment after roster generation triggers coverage gap on revalidation', () => {
    const emp = makeEmployee({ id: 'e1', employeeCode: 'EMP-001' });
    const brand = makeBrand({ id: 'b1', name: 'Aurelia' });
    const { process, rule } = makeProcessAndRule({ id: 'p1', brandId: 'b1', pattern: 'SUNDAYS_AND_HOLIDAYS_OFF' });
    const asgn = makeAssignment('a1', 'e1', 'b1', 'p1');

    const generated = generateMonthlyRoster({
      month: 12,
      year: 2026,
      employees: [emp],
      brands: [brand],
      processes: [process],
      workingRules: [rule],
      assignments: [asgn],
      publicHolidays: [],
      leaveRequests: [],
      settings: baseSettings,
    });
    expect(generated.roster.summary.criticalConflicts).toBe(0);

    // Simulate deleting the assignment after roster generation
    const revalidated = validateRoster({
      rosterId: generated.roster.id,
      month: 12,
      year: 2026,
      entries: generated.entries,
      employees: [emp],
      brands: [brand],
      processes: [process],
      workingRules: [rule],
      assignments: [],
      publicHolidays: [],
      leaveRequests: [],
      settings: baseSettings,
    });

    expect(revalidated.isValid).toBe(false);
    expect(revalidated.summary.coveragePercentage).toBe(0);
  });

  it('15. Mandatory weekly off enforces max 6 consecutive working days, crosses month boundaries, assigns relief, or flags CRITICAL', () => {
    const primary = makeEmployee({ id: 'e1', employeeCode: 'EMP-001', weeklyOffPreferences: [0] });
    const relief = makeEmployee({ id: 'e2', employeeCode: 'EMP-002', weeklyOffPreferences: [3] });
    const brand = makeBrand({ id: 'b1', name: 'AllYear', resourceType: 'SINGLE_RESOURCE', defaultOperatingPattern: '365_DAYS' });
    const { process, rule } = makeProcessAndRule({ id: 'p1', brandId: 'b1', pattern: '365_DAYS' });

    const previousMonthEntries: RosterEntry[] = [
      '2026-11-25',
      '2026-11-26',
      '2026-11-27',
      '2026-11-28',
      '2026-11-29',
      '2026-11-30',
    ].map((d, idx) => ({
      id: `prev-${idx}`,
      rosterId: 'rost-2026-11',
      date: d,
      employeeId: 'e1',
      status: 'WORKING',
      allocations: [{ brandId: 'b1', processId: 'p1', shiftType: 'GENERAL' }],
      isManualEdit: false,
      createdAt: TS,
      updatedAt: TS,
    }));

    const withRelief = generateMonthlyRoster({
      month: 12,
      year: 2026,
      employees: [primary, relief],
      brands: [brand],
      processes: [process],
      workingRules: [rule],
      assignments: [
        makeAssignment('a1', 'e1', 'b1', 'p1'),
        { ...makeAssignment('a2', 'e2', 'b1', 'p1'), allocationType: 'BACKUP' },
      ],
      publicHolidays: [],
      leaveRequests: [],
      settings: baseSettings,
      previousMonthEntries,
    });

    // Primary worked Nov 25..30 (6 straight days) -> MUST rest Dec 1, relief covers Dec 1
    const dec1Primary = withRelief.entries.find((e) => e.employeeId === 'e1' && e.date === '2026-12-01');
    const dec1Relief = withRelief.entries.find((e) => e.employeeId === 'e2' && e.date === '2026-12-01');
    expect(dec1Primary?.status).toBe('WEEKLY_OFF');
    expect(dec1Relief?.status).toBe('WORKING');
    expect(withRelief.roster.summary.criticalConflicts).toBe(0);

    // Without relief, slot stays empty on mandatory rest days and raises CRITICAL conflict
    const withoutRelief = generateMonthlyRoster({
      month: 12,
      year: 2026,
      employees: [primary],
      brands: [brand],
      processes: [process],
      workingRules: [rule],
      assignments: [makeAssignment('a1', 'e1', 'b1', 'p1')],
      publicHolidays: [],
      leaveRequests: [],
      settings: baseSettings,
      previousMonthEntries,
    });
    const noReliefDec1 = withoutRelief.entries.find((e) => e.employeeId === 'e1' && e.date === '2026-12-01');
    expect(noReliefDec1?.status).toBe('WEEKLY_OFF');
    expect(withoutRelief.conflicts.some((c) => c.date === '2026-12-01' && c.severity === 'CRITICAL')).toBe(true);

    // Validator catches a manual 7-day working streak across month boundary as CRITICAL
    const forcedWorkOnDec1 = withRelief.entries.map((e) =>
      e.employeeId === 'e1' && e.date === '2026-12-01'
        ? { ...e, status: 'WORKING' as const, allocations: [{ brandId: 'b1', processId: 'p1', shiftType: 'GENERAL' as const }], isManualEdit: true }
        : e
    );
    const valStreak = validateRoster({
      rosterId: 'r-streak',
      month: 12,
      year: 2026,
      entries: forcedWorkOnDec1,
      employees: [primary, relief],
      brands: [brand],
      processes: [process],
      workingRules: [rule],
      assignments: [makeAssignment('a1', 'e1', 'b1', 'p1')],
      publicHolidays: [],
      leaveRequests: [],
      settings: baseSettings,
      previousMonthEntries,
    });
    expect(
      valStreak.conflicts.some(
        (c) => c.employeeId === 'e1' && c.date === '2026-12-01' && c.severity === 'CRITICAL'
      )
    ).toBe(true);

    // Backup finder rejects candidates whose working streak would exceed 6 days
    const sixDaysEntries: RosterEntry[] = [
      '2026-12-10',
      '2026-12-11',
      '2026-12-12',
      '2026-12-13',
      '2026-12-14',
      '2026-12-16',
    ].map((d, idx) => ({
      id: `bkp-${idx}`,
      rosterId: 'r-bkp',
      date: d,
      employeeId: 'e2',
      status: 'WORKING',
      allocations: [{ brandId: 'b-other', processId: 'p-other', shiftType: 'GENERAL' }],
      isManualEdit: false,
      createdAt: TS,
      updatedAt: TS,
    }));
    const backupOnDec15 = findBackupCandidates({
      date: '2026-12-15',
      brand,
      process,
      employees: [relief],
      assignments: [],
      rosterEntries: sixDaysEntries,
      leaveRequests: [],
      workingRules: [rule],
    });
    expect(backupOnDec15).toHaveLength(0);
  });

  it('16. Seeded Dec 2026 roster guarantees weekly offs and max 6 consecutive working days for every employee', () => {
    const seed = buildInitialSeedData();
    const roster = seed.rosters[0];
    const entries = seed.rosterEntries.filter((e) => e.rosterId === roster.id);

    for (const emp of seed.employees) {
      const empEntries = entries
        .filter((e) => e.employeeId === emp.id)
        .sort((a, b) => a.date.localeCompare(b.date));
      let streak = 0;
      let maxStreak = 0;
      let weeklyOffs = 0;
      for (const e of empEntries) {
        if (e.status === 'WEEKLY_OFF') weeklyOffs++;
        if (e.status === 'WORKING') {
          streak++;
          maxStreak = Math.max(maxStreak, streak);
        } else {
          streak = 0;
        }
      }
      expect(maxStreak, `${emp.employeeCode} exceeded 6 consecutive working days`).toBeLessThanOrEqual(6);
      expect(weeklyOffs, `${emp.employeeCode} got zero weekly offs`).toBeGreaterThan(0);
    }

    // Verify Solstice Nutrition CS relief covers Dec 7, 14, 15, and 23 while preserving Dec 16 demo gap
    for (const coveredDate of ['2026-12-07', '2026-12-14', '2026-12-15', '2026-12-23']) {
      expect(
        entries.some(
          (e) =>
            e.date === coveredDate &&
            e.status === 'WORKING' &&
            e.allocations.some((a) => a.processId === 'proc-002-cs')
        )
      ).toBe(true);
    }
    expect(
      seed.conflicts.filter((c) => c.severity === 'CRITICAL').map((c) => `${c.date}:${c.type}`).sort()
    ).toEqual(['2026-12-16:MULTI_BRAND_IMPACT', '2026-12-16:NO_AVAILABLE_EMPLOYEE']);
  });
});
