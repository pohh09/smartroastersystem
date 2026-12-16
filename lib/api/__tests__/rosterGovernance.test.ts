import { beforeEach, describe, expect, it, vi } from 'vitest';
import { NextRequest } from 'next/server';
import type { RosterDatabaseSnapshot } from '@/lib/domain/types';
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
  saveGeneratedRoster: vi.fn(async () => {}),
}));

import { PATCH as patchConflict } from '@/app/api/conflicts/[id]/route';
import { POST as assignBackup } from '@/app/api/rosters/[id]/backup/route';
import { POST as publishRoster } from '@/app/api/rosters/[id]/publish/route';

describe('P0-2: Critical conflicts are non-dismissible and block publishing', () => {
  beforeEach(() => {
    memDb = buildInitialSeedData();
  });

  it('rejects dismissing a CRITICAL conflict via PATCH /api/conflicts/[id] while allowing WARNING acknowledgment', async () => {
    const critical = memDb.conflicts.find((c) => c.severity === 'CRITICAL' && c.status === 'OPEN');
    expect(critical).toBeDefined();

    const critReq = new NextRequest(`http://localhost/api/conflicts/${critical!.id}`, {
      method: 'PATCH',
      headers: { 'Content-Type': 'application/json' },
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
        headers: { 'Content-Type': 'application/json' },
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
    });
    const pubRes = await publishRoster(pubReq, { params: Promise.resolve({ id: roster.id }) });
    expect(pubRes.status).toBe(409);
  });
});

describe('P0-3: Backup assignment revalidates without auto-resolving and rejects weekly-off violators', () => {
  beforeEach(() => {
    memDb = buildInitialSeedData();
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
      headers: { 'Content-Type': 'application/json' },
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
        headers: { 'Content-Type': 'application/json' },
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
      headers: { 'Content-Type': 'application/json' },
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
