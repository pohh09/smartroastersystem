import { beforeEach, describe, expect, it, vi } from 'vitest';
import { NextRequest } from 'next/server';
import type {
  AppSettings,
  Assignment,
  Brand,
  Employee,
  Process,
  RosterDatabaseSnapshot,
  WorkingRule,
} from '@/lib/domain/types';
import { buildInitialSeedData } from '@/lib/db/seedData';
import { revalidateAllRostersInSnapshot } from '@/lib/db/revalidate';
import { generateMonthlyRoster } from '@/lib/scheduling/engine';

let memDb: RosterDatabaseSnapshot;

vi.mock('@/lib/db/repository', () => ({
  getFullSnapshot: vi.fn(async () => ({ mode: 'local' as const, data: memDb })),
  mutateSnapshot: vi.fn(async (mutator: (db: RosterDatabaseSnapshot) => unknown) => {
    const clone = structuredClone(memDb);
    const res = await mutator(clone);
    memDb = clone;
    return res;
  }),
  saveGeneratedRoster: vi.fn(async () => {}),
}));

import { POST as createLeave } from '@/app/api/leaves/route';
import { DELETE as deleteLeave, PATCH as patchLeave } from '@/app/api/leaves/[id]/route';
import { POST as repairRoster } from '@/app/api/rosters/[id]/repair/route';

const TEST_KEY = 'test-manager-key';
const AUTH_JSON = { 'Content-Type': 'application/json', 'x-manager-key': TEST_KEY };

describe('P1-6: Repair affected days preview and apply', () => {
  beforeEach(() => {
    memDb = buildInitialSeedData();
    process.env.MANAGER_ACCESS_KEY = TEST_KEY;
  });

  it('previews proposed repairs without mutating the roster, then repairs only affected dates while preserving manual edits', async () => {
    const roster = memDb.rosters[0];
    // Mark a manual edit on Dec 18 for emp-016 that MUST NOT be overwritten, and mark emp-014 sick on Dec 18
    const unaffectedDec12 = structuredClone(
      memDb.rosterEntries.filter((e) => e.rosterId === roster.id && e.date === '2026-12-12')
    );

    const dec18Emp15 = memDb.rosterEntries.find(
      (e) => e.rosterId === roster.id && e.employeeId === 'emp-015' && e.date === '2026-12-18'
    )!;
    dec18Emp15.isManualEdit = true;
    dec18Emp15.notes = 'Keep my manual override';

    memDb.leaveRequests.push({
      id: 'leave-rep-1',
      employeeId: 'emp-014',
      leaveType: 'SICK',
      startDate: '2026-12-18',
      endDate: '2026-12-18',
      status: 'APPROVED',
      reason: 'Flu',
      createdAt: '2026-12-17T00:00:00.000Z',
      updatedAt: '2026-12-17T00:00:00.000Z',
    });
    revalidateAllRostersInSnapshot(memDb, 'Leave Approved');

    const snapshotBeforePreview = structuredClone(memDb.rosterEntries);

    // 1. Preview mode must not persist changes
    const prevReq = new NextRequest(`http://localhost/api/rosters/${roster.id}/repair`, {
      method: 'POST',
      headers: AUTH_JSON,
      body: JSON.stringify({ dates: ['2026-12-18'], preview: true }),
    });
    const prevRes = await repairRoster(prevReq, { params: Promise.resolve({ id: roster.id }) });
    expect(prevRes.status).toBe(200);
    const prevJson = await prevRes.json();
    expect(prevJson.preview).toBe(true);
    expect(prevJson.changes.length).toBeGreaterThan(0);
    expect(memDb.rosterEntries).toEqual(snapshotBeforePreview);

    // 2. Apply mode repairs only Dec 18 and preserves Dec 12 + manual edit on emp-015
    const applyReq = new NextRequest(`http://localhost/api/rosters/${roster.id}/repair`, {
      method: 'POST',
      headers: AUTH_JSON,
      body: JSON.stringify({ dates: ['2026-12-18'], preview: false }),
    });
    const applyRes = await repairRoster(applyReq, { params: Promise.resolve({ id: roster.id }) });
    expect(applyRes.status).toBe(200);

    const emp14After = memDb.rosterEntries.find(
      (e) => e.rosterId === roster.id && e.employeeId === 'emp-014' && e.date === '2026-12-18'
    );
    expect(emp14After?.status).toBe('LEAVE');
    expect(
      memDb.rosterEntries.find(
        (e) => e.rosterId === roster.id && e.employeeId === 'emp-015' && e.date === '2026-12-18'
      )?.notes
    ).toBe('Keep my manual override');
    expect(
      memDb.rosterEntries.filter((e) => e.rosterId === roster.id && e.date === '2026-12-12')
    ).toEqual(unaffectedDec12);
  });
});

describe('P1-7: preferredShift soft scoring and violation warning', () => {
  const TS = '2026-12-01T00:00:00.000Z';
  const settings: AppSettings = {
    companyName: 'Test',
    defaultHolidayRegion: 'IN',
    maxConsecutiveWorkingDays: 6,
    preferSoftWeeklyOffsOverCoverageGap: true,
    autoFlagSingleResourceRisk: true,
  };
  const brand: Brand = {
    id: 'b-shift',
    brandCode: 'B-SH',
    name: 'Shift Brand',
    description: 'Shift test',
    podId: 'pod-1',
    status: 'ACTIVE',
    resourceType: 'MULTI_RESOURCE',
    defaultOperatingPattern: 'SUNDAYS_AND_HOLIDAYS_OFF',
    createdAt: TS,
    updatedAt: TS,
  };
  const proc: Process = {
    id: 'p-shift',
    processCode: 'B-SH-CS',
    brandId: 'b-shift',
    name: 'Evening Support',
    shortCode: 'CS',
    category: 'CS',
    description: 'CS',
    status: 'ACTIVE',
    createdAt: TS,
    updatedAt: TS,
  };
  const rule: WorkingRule = {
    id: 'r-shift',
    brandId: 'b-shift',
    processId: 'p-shift',
    operatingPattern: 'SUNDAYS_AND_HOLIDAYS_OFF',
    minDailyStaffing: 1,
    daySpecificStaffing: {},
    shiftType: 'EVENING',
    exclusiveShift: false,
    createdAt: TS,
    updatedAt: TS,
  };

  it('prefers matching preferredShift candidate and emits WARNING when overridden for coverage', () => {
    const eMorning: Employee = {
      id: 'e-morn',
      employeeCode: 'EMP-001',
      fullName: 'Morning Person',
      email: 'm@test.io',
      podId: 'pod-1',
      role: 'AGENT',
      skills: ['CS'],
      employmentStatus: 'ACTIVE',
      joiningDate: '2025-01-01',
      weeklyOffPreferences: [0],
      availability: { isAvailable: true, preferredShift: 'MORNING' },
      maxDailyBrands: 2,
      compOffBalance: 0,
      createdAt: TS,
      updatedAt: TS,
    };
    const eEvening: Employee = {
      ...eMorning,
      id: 'e-eve',
      employeeCode: 'EMP-002',
      fullName: 'Evening Person',
      email: 'e@test.io',
      availability: { isAvailable: true, preferredShift: 'EVENING' },
    };
    const asgns: Assignment[] = [
      {
        id: 'a-1',
        employeeId: 'e-morn',
        brandId: 'b-shift',
        processId: 'p-shift',
        allocationType: 'PRIMARY',
        shiftType: 'EVENING',
        status: 'ACTIVE',
        effectiveFrom: '2025-01-01',
        createdAt: TS,
        updatedAt: TS,
      },
      {
        id: 'a-2',
        employeeId: 'e-eve',
        brandId: 'b-shift',
        processId: 'p-shift',
        allocationType: 'PRIMARY',
        shiftType: 'EVENING',
        status: 'ACTIVE',
        effectiveFrom: '2025-01-01',
        createdAt: TS,
        updatedAt: TS,
      },
    ];

    const withChoice = generateMonthlyRoster({
      month: 12,
      year: 2026,
      employees: [eMorning, eEvening],
      brands: [brand],
      processes: [proc],
      workingRules: [rule],
      assignments: asgns,
      publicHolidays: [],
      leaveRequests: [],
      settings,
    });

    // eEvening must win preference for EVENING shifts without shift warnings on Dec 10
    const dec10Evening = withChoice.entries.find(
      (e) => e.employeeId === 'e-eve' && e.date === '2026-12-10'
    );
    expect(dec10Evening?.status).toBe('WORKING');
    expect(
      withChoice.conflicts.some(
        (c) => c.date === '2026-12-10' && c.type === 'PREFERENCE_VIOLATION'
      )
    ).toBe(false);

    // When ONLY eMorning is available, coverage is maintained and PREFERENCE_VIOLATION WARNING is emitted
    const forcedMismatch = generateMonthlyRoster({
      month: 12,
      year: 2026,
      employees: [eMorning],
      brands: [brand],
      processes: [proc],
      workingRules: [rule],
      assignments: [asgns[0]],
      publicHolidays: [],
      leaveRequests: [],
      settings,
    });
    const shiftWarn = forcedMismatch.conflicts.find(
      (c) => c.date === '2026-12-10' && c.type === 'PREFERENCE_VIOLATION'
    );
    expect(shiftWarn?.severity).toBe('WARNING');
    expect(forcedMismatch.roster.summary.criticalConflicts).toBe(0);
  });
});

describe('P1-8: compOffBalance enforcement and deduction', () => {
  beforeEach(() => {
    memDb = buildInitialSeedData();
    process.env.MANAGER_ACCESS_KEY = TEST_KEY;
  });

  it('blocks comp-off approval when compOffBalance is zero, deducts on approval, and refunds on rejection/deletion', async () => {
    const zeroEmp = memDb.employees.find((e) => e.id === 'emp-002')!;
    expect(zeroEmp.compOffBalance).toBe(0);

    // 1. Direct approved comp-off with 0 balance must fail with 400
    const badPostReq = new NextRequest('http://localhost/api/leaves', {
      method: 'POST',
      headers: AUTH_JSON,
      body: JSON.stringify({
        employeeId: zeroEmp.id,
        leaveType: 'COMP_OFF',
        startDate: '2026-12-22',
        endDate: '2026-12-22',
        status: 'APPROVED',
        reason: 'Comp-off test',
      }),
    });
    const badPostRes = await createLeave(badPostReq);
    expect(badPostRes.status).toBe(400);

    // 2. Pending comp-off created, then PATCH to APPROVED with 0 balance must fail with 400
    const pendingPostReq = new NextRequest('http://localhost/api/leaves', {
      method: 'POST',
      headers: AUTH_JSON,
      body: JSON.stringify({
        employeeId: zeroEmp.id,
        leaveType: 'COMP_OFF',
        startDate: '2026-12-22',
        endDate: '2026-12-22',
        status: 'PENDING',
        reason: 'Pending comp-off test',
      }),
    });
    const pendingPostRes = await createLeave(pendingPostReq);
    expect(pendingPostRes.status).toBe(201);
    const { leaveRequest: pendingLeave } = await pendingPostRes.json();

    const badApproveReq = new NextRequest(`http://localhost/api/leaves/${pendingLeave.id}`, {
      method: 'PATCH',
      headers: AUTH_JSON,
      body: JSON.stringify({ status: 'APPROVED' }),
    });
    const badApproveRes = await patchLeave(badApproveReq, {
      params: Promise.resolve({ id: pendingLeave.id }),
    });
    expect(badApproveRes.status).toBe(400);

    // 3. Employee with compOffBalance = 2 gets deducted by 1 when 1-day COMP_OFF is approved, and refunded on DELETE
    const balEmp = memDb.employees.find((e) => e.id === 'emp-006')!;
    const initialBal = balEmp.compOffBalance;
    expect(initialBal).toBeGreaterThanOrEqual(1);

    const goodPostReq = new NextRequest('http://localhost/api/leaves', {
      method: 'POST',
      headers: AUTH_JSON,
      body: JSON.stringify({
        employeeId: balEmp.id,
        leaveType: 'COMP_OFF',
        startDate: '2026-12-23',
        endDate: '2026-12-23',
        status: 'APPROVED',
        reason: 'Approved comp-off deduction test',
      }),
    });
    const goodPostRes = await createLeave(goodPostReq);
    expect(goodPostRes.status).toBe(201);
    const { leaveRequest: approvedLeave } = await goodPostRes.json();
    expect(memDb.employees.find((e) => e.id === balEmp.id)?.compOffBalance).toBe(initialBal - 1);

    const delReq = new NextRequest(`http://localhost/api/leaves/${approvedLeave.id}`, {
      method: 'DELETE',
      headers: { 'x-manager-key': TEST_KEY },
    });
    const delRes = await deleteLeave(delReq, {
      params: Promise.resolve({ id: approvedLeave.id }),
    });
    expect(delRes.status).toBe(200);
    expect(memDb.employees.find((e) => e.id === balEmp.id)?.compOffBalance).toBe(initialBal);
  });
});
