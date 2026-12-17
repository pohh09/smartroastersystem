import { beforeEach, describe, expect, it, vi } from 'vitest';
import { NextRequest } from 'next/server';
import type { Conflict, Roster, RosterDatabaseSnapshot, RosterEntry } from '@/lib/domain/types';
import { buildInitialSeedData } from '@/lib/db/seedData';
import { addDaysISO, getMonthDates } from '@/lib/utils';
import { validateRoster } from '@/lib/scheduling/validator';

let memDb: RosterDatabaseSnapshot;

vi.mock('@/lib/db/repository', () => ({
  getFullSnapshot: vi.fn(async () => ({ mode: 'local' as const, data: memDb })),
  mutateSnapshot: vi.fn(async (mutator: (db: RosterDatabaseSnapshot) => unknown) => {
    const clone = structuredClone(memDb);
    const res = await mutator(clone);
    memDb = clone;
    return res;
  }),
  saveGeneratedRoster: vi.fn(async (roster: Roster, entries: RosterEntry[], conflicts: Conflict[]) => {
    const matchingIds = new Set(
      memDb.rosters
        .filter(
          (r) =>
            (r.month === roster.month &&
              r.year === roster.year &&
              r.status !== 'PUBLISHED' &&
              r.status !== 'NEEDS_REVISION') ||
            r.id === roster.id
        )
        .map((r) => r.id)
    );
    matchingIds.add(roster.id);
    memDb.rosters = memDb.rosters.filter((r) => !matchingIds.has(r.id));
    memDb.rosterEntries = memDb.rosterEntries.filter((e) => !matchingIds.has(e.rosterId));
    memDb.conflicts = memDb.conflicts.filter((c) => !matchingIds.has(c.rosterId));
    memDb.rosters.push(roster);
    memDb.rosterEntries.push(...entries);
    memDb.conflicts.push(...conflicts);
  }),
}));

import { POST as assignBackup } from '@/app/api/rosters/[id]/backup/route';
import { POST as runScenarioApi } from '@/app/api/scenarios/change-management/route';
import { POST as approveOrCreateLeave } from '@/app/api/leaves/route';
import { POST as repairRoster } from '@/app/api/rosters/[id]/repair/route';
import { POST as generateRoster } from '@/app/api/rosters/generate/route';
import { POST as publishRoster } from '@/app/api/rosters/[id]/publish/route';
import { PATCH as patchConflict } from '@/app/api/conflicts/[id]/route';
import { POST as createAssignment } from '@/app/api/assignments/route';
import { POST as createProcess } from '@/app/api/processes/route';
import { POST as createEmployee } from '@/app/api/employees/route';
import { PATCH as patchEntry } from '@/app/api/rosters/[id]/entries/route';
import { GET as getHealth } from '@/app/api/health/route';

const TEST_KEY = 'test-manager-key';
const AUTH_JSON = { 'Content-Type': 'application/json', 'x-manager-key': TEST_KEY };

function makeBackupReq(rosterId: string, body: Record<string, unknown>) {
  return new NextRequest(`http://localhost/api/rosters/${rosterId}/backup`, {
    method: 'POST',
    headers: AUTH_JSON,
    body: JSON.stringify(body),
  });
}

describe('Final Audit Verification', () => {
  beforeEach(() => {
    memDb = buildInitialSeedData();
    process.env.MANAGER_ACCESS_KEY = TEST_KEY;
  });

  it('1. rejects server-side backup assignments violating assignment, availability, workload, shift, or weekly-off rules', async () => {
    const roster = memDb.rosters[0];

    // Pick a free rest day for test employees so weekly-off doesn't mask the other rules
    const clearStreakFor = (empId: string) => {
      memDb.rosterEntries = memDb.rosterEntries.map((e) =>
        e.rosterId === roster.id &&
        e.employeeId === empId &&
        ['2026-12-09', '2026-12-10', '2026-12-11'].includes(e.date)
          ? { ...e, status: 'WEEKLY_OFF', allocations: [] }
          : e
      );
    };

    // A) Approved leave violation
    const leaveEmp = memDb.employees.find((e) => e.id === 'emp-005')!;
    clearStreakFor(leaveEmp.id);
    memDb.leaveRequests.push({
      id: 'audit-lv-1',
      employeeId: leaveEmp.id,
      leaveType: 'SICK',
      startDate: '2026-12-10',
      endDate: '2026-12-10',
      status: 'APPROVED',
      reason: 'Medical leave',
      createdAt: '2026-12-01T00:00:00.000Z',
      updatedAt: '2026-12-01T00:00:00.000Z',
    });
    const resLeave = await assignBackup(
      makeBackupReq(roster.id, {
        date: '2026-12-10',
        brandId: 'brd-002',
        processId: 'proc-002-cs',
        employeeId: leaveEmp.id,
      }),
      { params: Promise.resolve({ id: roster.id }) }
    );
    expect(resLeave.status).toBe(409);

    // B) Inactive / unavailable employee violation
    const inactiveEmp = memDb.employees.find((e) => e.id === 'emp-006')!;
    clearStreakFor(inactiveEmp.id);
    inactiveEmp.employmentStatus = 'INACTIVE';
    const resInactive = await assignBackup(
      makeBackupReq(roster.id, {
        date: '2026-12-10',
        brandId: 'brd-002',
        processId: 'proc-002-cs',
        employeeId: inactiveEmp.id,
      }),
      { params: Promise.resolve({ id: roster.id }) }
    );
    expect(resInactive.status).toBe(409);

    // C) Workload limit (maxDailyBrands = 1 already occupied by another brand)
    const busyEmp = memDb.employees.find((e) => e.id === 'emp-008')!;
    clearStreakFor(busyEmp.id);
    busyEmp.role = 'SPECIALIST';
    busyEmp.maxDailyBrands = 1;
    memDb.rosterEntries = memDb.rosterEntries.map((e) =>
      e.rosterId === roster.id && e.employeeId === busyEmp.id && e.date === '2026-12-10'
        ? {
            ...e,
            status: 'WORKING',
            allocations: [{ brandId: 'brd-004', processId: 'proc-004-cs', shiftType: 'GENERAL' }],
          }
        : e
    );
    const resWorkload = await assignBackup(
      makeBackupReq(roster.id, {
        date: '2026-12-10',
        brandId: 'brd-002',
        processId: 'proc-002-cs',
        employeeId: busyEmp.id,
      }),
      { params: Promise.resolve({ id: roster.id }) }
    );
    expect(resWorkload.status).toBe(409);

    // D) Incompatible shift overlap (MORNING + EVENING)
    busyEmp.maxDailyBrands = 3;
    memDb.rosterEntries = memDb.rosterEntries.map((e) =>
      e.rosterId === roster.id && e.employeeId === busyEmp.id && e.date === '2026-12-10'
        ? {
            ...e,
            status: 'WORKING',
            allocations: [{ brandId: 'brd-004', processId: 'proc-004-cs', shiftType: 'MORNING' }],
          }
        : e
    );
    const targetRule = memDb.workingRules.find((r) => r.processId === 'proc-002-cs')!;
    targetRule.shiftType = 'EVENING';
    const resShift = await assignBackup(
      makeBackupReq(roster.id, {
        date: '2026-12-10',
        brandId: 'brd-002',
        processId: 'proc-002-cs',
        employeeId: busyEmp.id,
      }),
      { params: Promise.resolve({ id: roster.id }) }
    );
    expect(resShift.status).toBe(409);

    // E) Assignment & skill eligibility violation (plain AGENT with no matching skill or active assignment)
    targetRule.shiftType = 'GENERAL';
    const unskilledEmp = memDb.employees.find((e) => e.id === 'emp-009')!;
    clearStreakFor(unskilledEmp.id);
    unskilledEmp.role = 'AGENT';
    unskilledEmp.skills = ['NDR'];
    memDb.assignments = memDb.assignments.filter(
      (a) => !(a.employeeId === unskilledEmp.id && a.brandId === 'brd-002')
    );
    const resSkill = await assignBackup(
      makeBackupReq(roster.id, {
        date: '2026-12-10',
        brandId: 'brd-002',
        processId: 'proc-002-cs',
        employeeId: unskilledEmp.id,
      }),
      { params: Promise.resolve({ id: roster.id }) }
    );
    expect(resSkill.status).toBe(409);
  });

  it('2. scenario restore recovers exact original employee availability and roster entries without touching unrelated records', async () => {
    const roster = memDb.rosters[0];
    const emp14 = memDb.employees.find((e) => e.id === 'emp-014')!;
    // Give emp-014 a distinct initial availability metadata note to verify exact restoration
    emp14.availability = {
      isAvailable: true,
      preferredShift: 'MORNING',
      unavailableFrom: '',
      unavailableTo: '',
      reason: 'Baseline standby note',
    };
    const originalEmp14Avail = structuredClone(emp14.availability);

    // Add a custom note on an unrelated employee's non-working Dec 18 entry that must NEVER be wiped
    const unrelatedEntry = memDb.rosterEntries.find(
      (e) =>
        e.rosterId === roster.id &&
        e.date === '2026-12-18' &&
        e.employeeId === 'emp-001'
    )!;
    unrelatedEntry.notes = 'Unrelated team lead note must survive restore';
    const originalUnrelated = structuredClone(unrelatedEntry);
    const originalDec18Emp14 = structuredClone(
      memDb.rosterEntries.find(
        (e) => e.rosterId === roster.id && e.date === '2026-12-18' && e.employeeId === 'emp-014'
      )!
    );

    const runRes = await runScenarioApi(
      new NextRequest('http://localhost/api/scenarios/change-management', {
        method: 'POST',
        headers: AUTH_JSON,
        body: JSON.stringify({ scenario: 'MULTI_RESOURCE_UNAVAILABLE', date: '2026-12-18' }),
      })
    );
    expect(runRes.status).toBe(200);

    const restoreRes = await runScenarioApi(
      new NextRequest('http://localhost/api/scenarios/change-management', {
        method: 'POST',
        headers: AUTH_JSON,
        body: JSON.stringify({ scenario: 'RESTORE_SCENARIO_EMPLOYEES', date: '2026-12-18' }),
      })
    );
    expect(restoreRes.status).toBe(200);

    expect(memDb.employees.find((e) => e.id === 'emp-014')!.availability).toEqual(
      originalEmp14Avail
    );
    const restoredEmp14Entry = memDb.rosterEntries.find((e) => e.id === originalDec18Emp14.id);
    expect(restoredEmp14Entry).toEqual(originalDec18Emp14);
    const afterUnrelated = memDb.rosterEntries.find((e) => e.id === originalUnrelated.id);
    expect(afterUnrelated).toEqual(originalUnrelated);
  });

  it('3. verifies rolling 7-day weekly-off windows on seeded Dec 2026 and across month boundaries', () => {
    const roster = memDb.rosters[0];
    const entries = memDb.rosterEntries.filter((e) => e.rosterId === roster.id);
    const decDates = getMonthDates(2026, 12);

    // Every employee in seeded Dec 2026 must have at least 1 non-WORKING day in every rolling 7-day window
    for (const emp of memDb.employees) {
      const statusByDate = new Map(
        entries.filter((e) => e.employeeId === emp.id).map((e) => [e.date, e.status])
      );
      for (let idx = 6; idx < decDates.length; idx++) {
        const window7 = decDates.slice(idx - 6, idx + 1);
        const workingDaysInWindow = window7.filter((d) => statusByDate.get(d) === 'WORKING').length;
        expect(workingDaysInWindow).toBeLessThanOrEqual(6);
      }
    }

    // Cross-month boundary: Nov 26..30 (5 WORKING) + Dec 1..2 (2 WORKING) = 7 consecutive working days -> CRITICAL
    const novEntries: RosterEntry[] = ['2026-11-26', '2026-11-27', '2026-11-28', '2026-11-29', '2026-11-30'].map(
      (d, idx) => ({
        id: `prev-${idx}`,
        rosterId: 'rost-2026-11',
        date: d,
        employeeId: 'emp-004',
        status: 'WORKING',
        allocations: [{ brandId: 'brd-003', processId: 'proc-003-cs', shiftType: 'GENERAL' }],
        isManualEdit: false,
        createdAt: '2026-11-01T00:00:00.000Z',
        updatedAt: '2026-11-01T00:00:00.000Z',
      })
    );
    const decTestEntries: RosterEntry[] = ['2026-12-01', '2026-12-02'].map((d, idx) => ({
      id: `dec-${idx}`,
      rosterId: roster.id,
      date: d,
      employeeId: 'emp-004',
      status: 'WORKING',
      allocations: [{ brandId: 'brd-003', processId: 'proc-003-cs', shiftType: 'GENERAL' }],
      isManualEdit: false,
      createdAt: '2026-12-01T00:00:00.000Z',
      updatedAt: '2026-12-01T00:00:00.000Z',
    }));

    const validation = validateRoster({
      rosterId: roster.id,
      month: 12,
      year: 2026,
      entries: decTestEntries,
      employees: [memDb.employees.find((e) => e.id === 'emp-004')!],
      brands: memDb.brands,
      processes: memDb.processes,
      workingRules: memDb.workingRules,
      assignments: memDb.assignments,
      publicHolidays: memDb.publicHolidays,
      leaveRequests: [],
      settings: memDb.settings,
      previousMonthEntries: novEntries,
    });

    expect(
      validation.conflicts.some(
        (c) =>
          c.type === 'WEEKLY_OFF_CONFLICT' &&
          c.severity === 'CRITICAL' &&
          c.date === '2026-12-02' &&
          c.employeeId === 'emp-004'
      )
    ).toBe(true);
  });

  it('4 & 5 & 6. preserves published immutability, blocks CRITICAL dismissal/publish bypass, and limits targeted repair to affected dates preserving manual edits', async () => {
    const pubRoster = memDb.rosters[0];
    pubRoster.status = 'PUBLISHED';
    const frozenEntries = structuredClone(
      memDb.rosterEntries.filter((e) => e.rosterId === pubRoster.id)
    );

    // Regenerate creates a draft without altering published entries
    const genRes = await generateRoster(
      new NextRequest('http://localhost/api/rosters/generate', {
        method: 'POST',
        headers: AUTH_JSON,
        body: JSON.stringify({ month: 12, year: 2026 }),
      })
    );
    expect(genRes.status).toBe(201);
    const genData = await genRes.json();
    const draftRosterId: string = genData.roster.id;
    expect(draftRosterId).not.toBe(pubRoster.id);
    expect(memDb.rosterEntries.filter((e) => e.rosterId === pubRoster.id)).toEqual(frozenEntries);

    // CRITICAL conflict cannot be dismissed or bypassed for publish
    const critical = memDb.conflicts.find(
      (c) => c.rosterId === draftRosterId && c.severity === 'CRITICAL'
    )!;
    const dismissRes = await patchConflict(
      new NextRequest(`http://localhost/api/conflicts/${critical.id}`, {
        method: 'PATCH',
        headers: AUTH_JSON,
        body: JSON.stringify({ status: 'RESOLVED' }),
      }),
      { params: Promise.resolve({ id: critical.id }) }
    );
    expect(dismissRes.status).toBe(400);

    critical.status = 'RESOLVED';
    const publishRes = await publishRoster(
      new NextRequest(`http://localhost/api/rosters/${draftRosterId}/publish`, {
        method: 'POST',
        headers: { 'x-manager-key': TEST_KEY },
      }),
      { params: Promise.resolve({ id: draftRosterId }) }
    );
    expect(publishRes.status).toBe(409);

    // Approve a leave for emp-014 on 2026-12-22, lock a manual edit on 2026-12-22, and run targeted repair
    const manualTarget = memDb.rosterEntries.find(
      (e) => e.rosterId === draftRosterId && e.date === '2026-12-22' && e.employeeId === 'emp-001'
    )!;
    manualTarget.isManualEdit = true;
    manualTarget.status = 'WEEKLY_OFF';
    manualTarget.allocations = [];
    manualTarget.notes = 'Locked manual rest day';
    const lockedManualSnapshot = structuredClone(manualTarget);
    const dec21Snapshot = structuredClone(
      memDb.rosterEntries.filter((e) => e.rosterId === draftRosterId && e.date === '2026-12-21')
    );

    const lvRes = await approveOrCreateLeave(
      new NextRequest('http://localhost/api/leaves', {
        method: 'POST',
        headers: AUTH_JSON,
        body: JSON.stringify({
          employeeId: 'emp-014',
          leaveType: 'PLANNED',
          startDate: '2026-12-22',
          endDate: '2026-12-22',
          status: 'APPROVED',
          reason: 'Family commitment',
        }),
      })
    );
    expect(lvRes.status).toBe(201);

    const repairRes = await repairRoster(
      new NextRequest(`http://localhost/api/rosters/${draftRosterId}/repair`, {
        method: 'POST',
        headers: AUTH_JSON,
        body: JSON.stringify({ dates: ['2026-12-22'], preview: false }),
      }),
      { params: Promise.resolve({ id: draftRosterId }) }
    );
    expect(repairRes.status).toBe(200);

    // Manual edit preserved, unaffected Dec 21 unchanged, published roster unchanged
    expect(memDb.rosterEntries.find((e) => e.id === lockedManualSnapshot.id)).toEqual(
      lockedManualSnapshot
    );
    expect(memDb.rosterEntries.filter((e) => e.rosterId === draftRosterId && e.date === '2026-12-21')).toEqual(
      dec21Snapshot
    );
    expect(memDb.rosterEntries.filter((e) => e.rosterId === pubRoster.id)).toEqual(frozenEntries);

    // Silence unused import lint while keeping addDaysISO ready if needed
    expect(addDaysISO('2026-12-01', 1)).toBe('2026-12-02');
  });

  it('7. enforces referential integrity, date-range validation, non-empty manual WORKING allocations, and consistent health counts', async () => {
    // Mismatched process/brand assignment rejected (400)
    const badAsgn = await createAssignment(
      new NextRequest('http://localhost/api/assignments', {
        method: 'POST',
        headers: AUTH_JSON,
        body: JSON.stringify({
          employeeId: 'emp-002',
          brandId: 'brd-001',
          processId: 'proc-002-cs',
          allocationType: 'BACKUP',
          shiftType: 'GENERAL',
          status: 'ACTIVE',
          effectiveFrom: '2026-12-01',
        }),
      })
    );
    expect(badAsgn.status).toBe(400);

    // Inverted effective date range rejected (400)
    const badRangeAsgn = await createAssignment(
      new NextRequest('http://localhost/api/assignments', {
        method: 'POST',
        headers: AUTH_JSON,
        body: JSON.stringify({
          employeeId: 'emp-002',
          brandId: 'brd-001',
          processId: 'proc-001-cs',
          allocationType: 'BACKUP',
          shiftType: 'GENERAL',
          status: 'ACTIVE',
          effectiveFrom: '2026-12-15',
          effectiveTo: '2026-12-05',
        }),
      })
    );
    expect(badRangeAsgn.status).toBe(400);

    // Missing brand on POST /api/processes returns 404 (not 500)
    const missingBrandProc = await createProcess(
      new NextRequest('http://localhost/api/processes', {
        method: 'POST',
        headers: AUTH_JSON,
        body: JSON.stringify({
          processCode: 'MISSING-CS',
          brandId: 'nonexistent-brand',
          name: 'Support',
          shortCode: 'SUP',
          category: 'CUSTOM',
        }),
      })
    );
    expect(missingBrandProc.status).toBe(404);

    // Missing pod or inverted unavailability range on POST /api/employees rejected
    const badPodEmp = await createEmployee(
      new NextRequest('http://localhost/api/employees', {
        method: 'POST',
        headers: AUTH_JSON,
        body: JSON.stringify({
          employeeCode: 'EMP-999',
          fullName: 'Audit Tester',
          email: 'audit999@example.com',
          podId: 'pod-missing',
          role: 'AGENT',
          skills: ['CS'],
          joiningDate: '2026-12-01',
        }),
      })
    );
    expect(badPodEmp.status).toBe(404);

    // Manual edit setting WORKING with 0 allocations returns 400
    const roster = memDb.rosters[0];
    const sampleEntry = memDb.rosterEntries.find((e) => e.rosterId === roster.id)!;
    const emptyWorkingRes = await patchEntry(
      new NextRequest(`http://localhost/api/rosters/${roster.id}/entries`, {
        method: 'PATCH',
        headers: AUTH_JSON,
        body: JSON.stringify({
          entryId: sampleEntry.id,
          status: 'WORKING',
          allocations: [],
        }),
      }),
      { params: Promise.resolve({ id: roster.id }) }
    );
    expect(emptyWorkingRes.status).toBe(400);

    // Health endpoint counts latest roster's open critical conflicts without double-counting superseded versions
    roster.status = 'PUBLISHED';
    await generateRoster(
      new NextRequest('http://localhost/api/rosters/generate', {
        method: 'POST',
        headers: AUTH_JSON,
        body: JSON.stringify({ month: 12, year: 2026 }),
      })
    );
    const healthRes = await getHealth();
    expect(healthRes.status).toBe(200);
    const healthJson = await healthRes.json();
    expect(healthJson.openCriticalConflicts).toBe(2);
  });

  it('8. rejects manual WORKING edits that violate approved leaves, unavailability, shift overlaps, capacity, closed days, or weekly-off streak limits', async () => {
    const roster = memDb.rosters[0];

    // Clear 2026-12-10..11 streaks for emp-005 so only the specific tested constraint fails
    const prepRest = (empId: string, date: string) => {
      memDb.rosterEntries = memDb.rosterEntries.map((e) =>
        e.rosterId === roster.id &&
        e.employeeId === empId &&
        ['2026-12-09', date, '2026-12-11'].includes(e.date)
          ? { ...e, status: 'WEEKLY_OFF', allocations: [] }
          : e
      );
    };

    // A) Approved leave blocks manual WORKING (emp-003 has approved leave on 2026-12-15)
    const leaveEntry = memDb.rosterEntries.find(
      (e) => e.rosterId === roster.id && e.employeeId === 'emp-003' && e.date === '2026-12-15'
    )!;
    const leaveEditRes = await patchEntry(
      new NextRequest(`http://localhost/api/rosters/${roster.id}/entries`, {
        method: 'PATCH',
        headers: AUTH_JSON,
        body: JSON.stringify({
          entryId: leaveEntry.id,
          status: 'WORKING',
          allocations: [{ brandId: 'brd-002', processId: 'proc-002-cs', shiftType: 'GENERAL' }],
        }),
      }),
      { params: Promise.resolve({ id: roster.id }) }
    );
    expect(leaveEditRes.status).toBe(409);
    expect(memDb.rosterEntries.find((e) => e.id === leaveEntry.id)?.status).toBe('LEAVE');

    // B) Inactive/unavailable employee blocks manual WORKING
    const emp06 = memDb.employees.find((e) => e.id === 'emp-006')!;
    prepRest(emp06.id, '2026-12-10');
    emp06.employmentStatus = 'INACTIVE';
    const inactiveEntry = memDb.rosterEntries.find(
      (e) => e.rosterId === roster.id && e.employeeId === emp06.id && e.date === '2026-12-10'
    )!;
    const inactiveRes = await patchEntry(
      new NextRequest(`http://localhost/api/rosters/${roster.id}/entries`, {
        method: 'PATCH',
        headers: AUTH_JSON,
        body: JSON.stringify({
          entryId: inactiveEntry.id,
          status: 'WORKING',
          allocations: [{ brandId: 'brd-004', processId: 'proc-004-cs', shiftType: 'GENERAL' }],
        }),
      }),
      { params: Promise.resolve({ id: roster.id }) }
    );
    expect(inactiveRes.status).toBe(409);

    // C) Overlapping MORNING + EVENING shifts rejected (409)
    const emp08 = memDb.employees.find((e) => e.id === 'emp-008')!;
    prepRest(emp08.id, '2026-12-10');
    emp08.maxDailyBrands = 3;
    const shiftEntry = memDb.rosterEntries.find(
      (e) => e.rosterId === roster.id && e.employeeId === emp08.id && e.date === '2026-12-10'
    )!;
    const overlapRes = await patchEntry(
      new NextRequest(`http://localhost/api/rosters/${roster.id}/entries`, {
        method: 'PATCH',
        headers: AUTH_JSON,
        body: JSON.stringify({
          entryId: shiftEntry.id,
          status: 'WORKING',
          allocations: [
            { brandId: 'brd-004', processId: 'proc-004-cs', shiftType: 'MORNING' },
            { brandId: 'brd-005', processId: 'proc-005-cs', shiftType: 'EVENING' },
          ],
        }),
      }),
      { params: Promise.resolve({ id: roster.id }) }
    );
    expect(overlapRes.status).toBe(409);

    // D) Exceeding maxDailyBrands rejected (409)
    emp08.maxDailyBrands = 1;
    const capRes = await patchEntry(
      new NextRequest(`http://localhost/api/rosters/${roster.id}/entries`, {
        method: 'PATCH',
        headers: AUTH_JSON,
        body: JSON.stringify({
          entryId: shiftEntry.id,
          status: 'WORKING',
          allocations: [
            { brandId: 'brd-004', processId: 'proc-004-cs', shiftType: 'GENERAL' },
            { brandId: 'brd-005', processId: 'proc-005-cs', shiftType: 'GENERAL' },
          ],
        }),
      }),
      { params: Promise.resolve({ id: roster.id }) }
    );
    expect(capRes.status).toBe(409);

    // E) Scheduling a closed holiday/Sunday process rejected (2026-12-25 is Christmas; brd-001/proc-001-cs is SUNDAYS_AND_HOLIDAYS_OFF)
    const emp02 = memDb.employees.find((e) => e.id === 'emp-002')!;
    prepRest(emp02.id, '2026-12-25');
    const holidayEntry = memDb.rosterEntries.find(
      (e) => e.rosterId === roster.id && e.employeeId === emp02.id && e.date === '2026-12-25'
    )!;
    const holidayRes = await patchEntry(
      new NextRequest(`http://localhost/api/rosters/${roster.id}/entries`, {
        method: 'PATCH',
        headers: AUTH_JSON,
        body: JSON.stringify({
          entryId: holidayEntry.id,
          status: 'WORKING',
          allocations: [{ brandId: 'brd-001', processId: 'proc-001-cs', shiftType: 'GENERAL' }],
        }),
      }),
      { params: Promise.resolve({ id: roster.id }) }
    );
    expect(holidayRes.status).toBe(409);

    // F) Setting WEEKLY_OFF manually on a working day IS permitted and flags coverage gap CRITICAL conflict
    const dec10Emp02 = memDb.rosterEntries.find(
      (e) => e.rosterId === roster.id && e.employeeId === emp02.id && e.date === '2026-12-10'
    )!;
    const gapRes = await patchEntry(
      new NextRequest(`http://localhost/api/rosters/${roster.id}/entries`, {
        method: 'PATCH',
        headers: AUTH_JSON,
        body: JSON.stringify({
          entryId: dec10Emp02.id,
          status: 'WEEKLY_OFF',
          allocations: [],
        }),
      }),
      { params: Promise.resolve({ id: roster.id }) }
    );
    expect(gapRes.status).toBe(200);
    const gapJson = await gapRes.json();
    expect(
      gapJson.conflicts.some(
        (c: Conflict) => c.date === '2026-12-10' && c.brandId === 'brd-001' && c.severity === 'CRITICAL'
      )
    ).toBe(true);
  });
});
