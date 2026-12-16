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
