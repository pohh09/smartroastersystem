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

import { POST as repairRoster } from '@/app/api/rosters/[id]/repair/route';

describe('P1-6: Repair affected days preview and apply', () => {
  beforeEach(() => {
    memDb = buildInitialSeedData();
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
      headers: { 'Content-Type': 'application/json' },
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
      headers: { 'Content-Type': 'application/json' },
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
