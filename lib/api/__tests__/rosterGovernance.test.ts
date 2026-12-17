import { beforeEach, describe, expect, it, vi } from 'vitest';
import { NextRequest } from 'next/server';
import type { Roster, Conflict, RosterDatabaseSnapshot, RosterEntry } from '@/lib/domain/types';
import { buildInitialSeedData } from '@/lib/db/seedData';
import { revalidateAllRostersInSnapshot } from '@/lib/db/revalidate';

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
    // Deliberately mirrors old bug until fixed or delegates once helper exists
    const matchingIds = new Set(
      memDb.rosters
        .filter((r) => (r.month === roster.month && r.year === roster.year && r.status !== 'PUBLISHED' && r.status !== 'NEEDS_REVISION') || r.id === roster.id)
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

import { PATCH as patchConflict } from '@/app/api/conflicts/[id]/route';
import { POST as assignBackup } from '@/app/api/rosters/[id]/backup/route';
import { PATCH as patchEntry } from '@/app/api/rosters/[id]/entries/route';
import { POST as publishRoster } from '@/app/api/rosters/[id]/publish/route';
import { POST as generateRoster } from '@/app/api/rosters/generate/route';
import { POST as runScenarioApi } from '@/app/api/scenarios/change-management/route';

const TEST_KEY = 'test-manager-key';
const AUTH_JSON = { 'Content-Type': 'application/json', 'x-manager-key': TEST_KEY };

describe('P0-2: Critical conflicts are non-dismissible and block publishing', () => {
  beforeEach(() => {
    memDb = buildInitialSeedData();
    process.env.MANAGER_ACCESS_KEY = TEST_KEY;
  });

  it('rejects dismissing a CRITICAL conflict via PATCH /api/conflicts/[id] while allowing WARNING acknowledgment', async () => {
    const critical = memDb.conflicts.find((c) => c.severity === 'CRITICAL' && c.status === 'OPEN');
    expect(critical).toBeDefined();

    const critReq = new NextRequest(`http://localhost/api/conflicts/${critical!.id}`, {
      method: 'PATCH',
      headers: AUTH_JSON,
      body: JSON.stringify({ status: 'RESOLVED', resolutionNote: 'Trying to dismiss' }),
    });
    const critRes = await patchConflict(critReq, { params: Promise.resolve({ id: critical!.id }) });
    expect(critRes.status).toBe(400);

    const updatedCrit = memDb.conflicts.find((c) => c.id === critical!.id);
    expect(updatedCrit?.status).toBe('OPEN');

    const warning = memDb.conflicts.find((c) => c.severity === 'WARNING' && c.status === 'OPEN');
    if (warning) {
      const warnReq = new NextRequest(`http://localhost/api/conflicts/${warning.id}`, {
        method: 'PATCH',
        headers: AUTH_JSON,
        body: JSON.stringify({ status: 'RESOLVED', resolutionNote: 'Acknowledged warning' }),
      });
      const warnRes = await patchConflict(warnReq, { params: Promise.resolve({ id: warning.id }) });
      expect(warnRes.status).toBe(200);
      expect(memDb.conflicts.find((c) => c.id === warning.id)?.status).toBe('RESOLVED');
    }
  });

  it('never preserves RESOLVED on CRITICAL conflicts during revalidation and blocks publish even if stored CRITICAL is marked RESOLVED', async () => {
    const roster = memDb.rosters[0];
    memDb.conflicts = memDb.conflicts.map((c) =>
      c.severity === 'CRITICAL' ? { ...c, status: 'RESOLVED' as const } : c
    );

    revalidateAllRostersInSnapshot(memDb, 'Check critical non-dismissible');
    const critAfterReval = memDb.conflicts.filter(
      (c) => c.rosterId === roster.id && c.severity === 'CRITICAL'
    );
    expect(critAfterReval.length).toBeGreaterThan(0);
    expect(critAfterReval.every((c) => c.status === 'OPEN')).toBe(true);

    // Even if a stored document has status: 'RESOLVED' on a CRITICAL conflict, publish must still block
    memDb.conflicts = memDb.conflicts.map((c) =>
      c.severity === 'CRITICAL' ? { ...c, status: 'RESOLVED' as const } : c
    );
    const pubReq = new NextRequest(`http://localhost/api/rosters/${roster.id}/publish`, {
      method: 'POST',
      headers: { 'x-manager-key': TEST_KEY },
    });
    const pubRes = await publishRoster(pubReq, { params: Promise.resolve({ id: roster.id }) });
    expect(pubRes.status).toBe(409);
  });
});

describe('P0-3: Backup assignment revalidates without auto-resolving and rejects weekly-off violators', () => {
  beforeEach(() => {
    memDb = buildInitialSeedData();
    process.env.MANAGER_ACCESS_KEY = TEST_KEY;
  });

  it('does not auto-resolve conflictId when staffing remains insufficient and rejects candidates who break the 7-day weekly-off rule', async () => {
    const roster = memDb.rosters[0];
    // Create an understaffed 2-person process scenario on 2026-12-10 with 0 staff
    const kRule = memDb.workingRules.find((r) => r.processId === 'proc-014-cs')!;
    kRule.minDailyStaffing = 2;
    memDb.rosterEntries = memDb.rosterEntries.map((e) => {
      if (e.rosterId !== roster.id || e.date !== '2026-12-10') return e;
      const filtered = e.allocations.filter((a) => a.processId !== 'proc-014-cs');
      if (filtered.length === e.allocations.length) return e;
      return {
        ...e,
        status: filtered.length > 0 ? 'WORKING' : 'WEEKLY_OFF',
        allocations: filtered,
      };
    });
    revalidateAllRostersInSnapshot(memDb, 'Setup understaffed conflict');

    const conflict = memDb.conflicts.find(
      (c) => c.rosterId === roster.id && c.date === '2026-12-10' && c.processId === 'proc-014-cs'
    );
    expect(conflict).toBeDefined();

    // Find an eligible employee with a rest day on Dec 10 who won't break weekly-off limit (emp-001 or emp-008)
    const empFree = memDb.employees.find((e) => e.id === 'emp-008')!;
    memDb.rosterEntries = memDb.rosterEntries.map((e) =>
      e.rosterId === roster.id &&
      e.employeeId === empFree.id &&
      ['2026-12-09', '2026-12-10', '2026-12-11'].includes(e.date)
        ? { ...e, status: 'WEEKLY_OFF', allocations: [] }
        : e
    );

    const bkpReq = new NextRequest(`http://localhost/api/rosters/${roster.id}/backup`, {
      method: 'POST',
      headers: AUTH_JSON,
      body: JSON.stringify({
        date: '2026-12-10',
        brandId: 'brd-014',
        processId: 'proc-014-cs',
        employeeId: empFree.id,
        conflictId: conflict!.id,
      }),
    });
    const bkpRes = await assignBackup(bkpReq, { params: Promise.resolve({ id: roster.id }) });
    expect(bkpRes.status).toBe(200);

    // Since minDailyStaffing is 2 and only 1 employee is now scheduled, validator must still report CRITICAL (OPEN)
    const remainingCritical = memDb.conflicts.filter(
      (c) =>
        c.rosterId === roster.id &&
        c.date === '2026-12-10' &&
        c.processId === 'proc-014-cs' &&
        c.severity === 'CRITICAL'
    );
    expect(remainingCritical.some((c) => c.type === 'INSUFFICIENT_STAFFING' && c.status === 'OPEN')).toBe(
      true
    );

    // Passing a WARNING conflictId to backup assignment must NOT auto-resolve it either
    const warnConflict = memDb.conflicts.find(
      (c) => c.rosterId === roster.id && c.severity === 'WARNING' && c.status === 'OPEN'
    );
    if (warnConflict) {
      const warnBkpReq = new NextRequest(`http://localhost/api/rosters/${roster.id}/backup`, {
        method: 'POST',
        headers: AUTH_JSON,
        body: JSON.stringify({
          date: '2026-12-10',
          brandId: 'brd-014',
          processId: 'proc-014-cs',
          employeeId: empFree.id,
          conflictId: warnConflict.id,
        }),
      });
      await assignBackup(warnBkpReq, { params: Promise.resolve({ id: roster.id }) });
      const stillOpen = memDb.conflicts.find(
        (c) =>
          c.rosterId === roster.id &&
          c.date === warnConflict.date &&
          c.type === warnConflict.type &&
          c.employeeId === warnConflict.employeeId
      );
      expect(stillOpen?.status).toBe('OPEN');
    }

    // Now test rejecting a candidate who already worked 6 consecutive days (Dec 12..17 -> Dec 18 breaks rule)
    const streakEmp = memDb.employees.find((e) => e.id === 'emp-005')!;
    const sixDays = new Set(['2026-12-12', '2026-12-13', '2026-12-14', '2026-12-15', '2026-12-16', '2026-12-17']);
    memDb.rosterEntries = memDb.rosterEntries.map((e) => {
      if (e.rosterId !== roster.id || e.employeeId !== streakEmp.id) return e;
      if (sixDays.has(e.date)) {
        return { ...e, status: 'WORKING', allocations: [{ brandId: 'brd-004', processId: 'proc-004-cs', shiftType: 'GENERAL' }] };
      }
      if (e.date === '2026-12-18') {
        return { ...e, status: 'WEEKLY_OFF', allocations: [] };
      }
      return e;
    });

    const badBkpReq = new NextRequest(`http://localhost/api/rosters/${roster.id}/backup`, {
      method: 'POST',
      headers: AUTH_JSON,
      body: JSON.stringify({
        date: '2026-12-18',
        brandId: 'brd-013',
        processId: 'proc-013-cs',
        employeeId: streakEmp.id,
      }),
    });
    const badBkpRes = await assignBackup(badBkpReq, { params: Promise.resolve({ id: roster.id }) });
    expect(badBkpRes.status).toBe(409);
  });
});

describe('P0-4: Protect published rosters and track Needs Revision state', () => {
  beforeEach(() => {
    memDb = buildInitialSeedData();
    process.env.MANAGER_ACCESS_KEY = TEST_KEY;
  });

  it('keeps the published roster unchanged, creates a new draft version on regeneration, blocks direct edits, and flags NEEDS_REVISION when a post-publish change breaks coverage', async () => {
    const pubRoster = memDb.rosters[0];
    pubRoster.status = 'PUBLISHED';
    pubRoster.publishedAt = '2026-12-01T10:00:00.000Z';
    const originalEntriesSnapshot = structuredClone(
      memDb.rosterEntries.filter((e) => e.rosterId === pubRoster.id)
    );

    // 1. Regenerating the same month creates a new draft version without deleting or mutating the published roster
    const genReq = new NextRequest('http://localhost/api/rosters/generate', {
      method: 'POST',
      headers: AUTH_JSON,
      body: JSON.stringify({ month: 12, year: 2026 }),
    });
    const genRes = await generateRoster(genReq);
    expect(genRes.status).toBe(201);
    const genJson = await genRes.json();

    expect(genJson.roster.id).not.toBe(pubRoster.id);
    expect(memDb.rosters.some((r) => r.id === pubRoster.id && r.status === 'PUBLISHED')).toBe(true);
    expect(memDb.rosters.filter((r) => r.month === 12 && r.year === 2026).length).toBe(2);
    expect(memDb.rosterEntries.filter((e) => e.rosterId === pubRoster.id)).toEqual(
      originalEntriesSnapshot
    );

    // 2. Direct manual edit or backup assignment on published roster must be blocked (409)
    const sampleEntry = originalEntriesSnapshot[0];
    const editReq = new NextRequest(`http://localhost/api/rosters/${pubRoster.id}/entries`, {
      method: 'PATCH',
      headers: AUTH_JSON,
      body: JSON.stringify({
        entryId: sampleEntry.id,
        status: 'WEEKLY_OFF',
        allocations: [],
      }),
    });
    const editRes = await patchEntry(editReq, { params: Promise.resolve({ id: pubRoster.id }) });
    expect(editRes.status).toBe(409);

    // 3. Post-publish change (e.g. approved leave on a scheduled operator) keeps published entries untouched
    // and transitions published roster to NEEDS_REVISION with newly detected critical conflicts
    const targetEntry = originalEntriesSnapshot.find(
      (e) => e.date === '2026-12-10' && e.status === 'WORKING' && e.allocations.length > 0
    )!;
    memDb.leaveRequests.push({
      id: 'leave-post-pub',
      employeeId: targetEntry.employeeId,
      leaveType: 'EMERGENCY',
      startDate: '2026-12-10',
      endDate: '2026-12-10',
      status: 'APPROVED',
      reason: 'Sudden leave after publishing',
      createdAt: '2026-12-05T00:00:00.000Z',
      updatedAt: '2026-12-05T00:00:00.000Z',
    });

    revalidateAllRostersInSnapshot(memDb, 'Post-Publish Leave Approved');

    const refreshedPub = memDb.rosters.find((r) => r.id === pubRoster.id)!;
    expect(refreshedPub.status).toBe('NEEDS_REVISION');
    expect(memDb.rosterEntries.filter((e) => e.rosterId === pubRoster.id)).toEqual(
      originalEntriesSnapshot
    );
    expect(
      memDb.conflicts.some(
        (c) =>
          c.rosterId === pubRoster.id &&
          c.date === '2026-12-10' &&
          c.severity === 'CRITICAL' &&
          c.employeeId === targetEntry.employeeId
      )
    ).toBe(true);
  });
});

describe('P0-5: Real scenario repair and full undo restore', () => {
  beforeEach(() => {
    memDb = buildInitialSeedData();
    process.env.MANAGER_ACCESS_KEY = TEST_KEY;
  });

  it('uses real eligibility rules without forcing unavailable/on-leave backups and restores cleanly on reset', async () => {
    const roster = memDb.rosters[0];
    // On 2026-12-18 (Friday), emp-014 is actively WORKING for Veloce Athletics
    const initialDec18Emp14 = memDb.rosterEntries.find(
      (e) => e.rosterId === roster.id && e.employeeId === 'emp-014' && e.date === '2026-12-18'
    )!;
    expect(initialDec18Emp14.status).toBe('WORKING');
    const dec16Entries = memDb.rosterEntries.filter((e) => e.date === '2026-12-16');

    // Run multi-resource scenario on 2026-12-18 -> remaining team covers via real repair
    const multiReq = new NextRequest('http://localhost/api/scenarios/change-management', {
      method: 'POST',
      headers: AUTH_JSON,
      body: JSON.stringify({ scenario: 'MULTI_RESOURCE_UNAVAILABLE', date: '2026-12-18' }),
    });
    const multiRes = await runScenarioApi(multiReq);
    expect(multiRes.status).toBe(200);
    const multiJson = await multiRes.json();
    expect(multiJson.conflictsTriggered).toBe(0);
    expect(Array.isArray(multiJson.repairSummary?.changes)).toBe(true);
    expect(multiJson.repairSummary.changes.length).toBeGreaterThan(0);
    // Dec 16 entries untouched
    expect(memDb.rosterEntries.filter((e) => e.date === '2026-12-16')).toEqual(dec16Entries);

    // Restore must completely undo both availability and 2026-12-18 roster entries
    const restoreReq = new NextRequest('http://localhost/api/scenarios/change-management', {
      method: 'POST',
      headers: AUTH_JSON,
      body: JSON.stringify({ scenario: 'RESTORE_SCENARIO_EMPLOYEES', date: '2026-12-18' }),
    });
    const restoreRes = await runScenarioApi(restoreReq);
    expect(restoreRes.status).toBe(200);
    expect(memDb.employees.find((e) => e.id === 'emp-014')?.availability.isAvailable).toBe(true);
    const emp14Dec18AfterRestore = memDb.rosterEntries.find(
      (e) => e.rosterId === roster.id && e.employeeId === 'emp-014' && e.date === '2026-12-18'
    );
    expect(emp14Dec18AfterRestore?.status).toBe('WORKING');

    // Now put emp-015 on APPROVED leave on Dec 18 too -> real repair must NEVER force emp-015 WORKING
    memDb.leaveRequests.push({
      id: 'leave-emp15-block',
      employeeId: 'emp-015',
      leaveType: 'SICK',
      startDate: '2026-12-18',
      endDate: '2026-12-18',
      status: 'APPROVED',
      reason: 'Sick on Dec 18',
      createdAt: '2026-12-15T00:00:00.000Z',
      updatedAt: '2026-12-15T00:00:00.000Z',
    });
    const blockedReq = new NextRequest('http://localhost/api/scenarios/change-management', {
      method: 'POST',
      headers: AUTH_JSON,
      body: JSON.stringify({ scenario: 'MULTI_RESOURCE_UNAVAILABLE', date: '2026-12-18' }),
    });
    const blockedRes = await runScenarioApi(blockedReq);
    expect(blockedRes.status).toBe(200);
    const emp15Dec18 = memDb.rosterEntries.find(
      (e) => e.rosterId === roster.id && e.employeeId === 'emp-015' && e.date === '2026-12-18'
    );
    expect(emp15Dec18?.status).toBe('LEAVE');
  });
});
