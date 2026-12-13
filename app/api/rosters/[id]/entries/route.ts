import { NextRequest } from 'next/server';
import { mutateSnapshot } from '@/lib/db/repository';
import { revalidateAllRostersInSnapshot } from '@/lib/db/revalidate';
import { UpdateRosterEntryInputSchema } from '@/lib/domain/schemas';
import { handleApiError, jsonError, jsonOk } from '@/lib/api/http';

export async function PATCH(
  req: NextRequest,
  context: { params: Promise<{ id: string }> }
) {
  try {
    const { id: rosterId } = await context.params;
    const body = await req.json();
    const parsed = UpdateRosterEntryInputSchema.parse(body);
    const now = new Date().toISOString();

    const result = await mutateSnapshot((db) => {
      const roster = db.rosters.find((r) => r.id === rosterId);
      if (!roster) return null;

      const idx = db.rosterEntries.findIndex(
        (e) => e.id === parsed.entryId && e.rosterId === rosterId
      );
      if (idx === -1) return null;

      const current = db.rosterEntries[idx];
      db.rosterEntries[idx] = {
        ...current,
        status: parsed.status,
        allocations:
          parsed.status === 'WORKING'
            ? parsed.allocations.map((a) => ({ ...a, isManualOverride: true }))
            : [],
        notes: parsed.notes ?? current.notes,
        isManualEdit: true,
        updatedAt: now,
      };

      revalidateAllRostersInSnapshot(db, 'Manual Schedule Edit');

      return {
        entry: db.rosterEntries[idx],
        roster: db.rosters.find((r) => r.id === rosterId)!,
        conflicts: db.conflicts.filter((c) => c.rosterId === rosterId),
      };
    });

    if (!result) return jsonError('Roster or entry not found', 404);
    return jsonOk(result);
  } catch (err) {
    return handleApiError(err);
  }
}
