import { NextRequest } from 'next/server';
import { mutateSnapshot } from '@/lib/db/repository';
import { revalidateAllRostersInSnapshot } from '@/lib/db/revalidate';
import { handleApiError, jsonError, jsonOk } from '@/lib/api/http';
import { requireManagerAuth } from '@/lib/api/managerAuth';

export async function POST(
  req: NextRequest,
  context: { params: Promise<{ id: string }> }
) {
  try {
    const authError = requireManagerAuth(req);
    if (authError) return authError;

    const { id } = await context.params;

    const result = await mutateSnapshot((db) => {
      const target = db.rosters.find((r) => r.id === id);
      if (!target) return null;
      revalidateAllRostersInSnapshot(db, 'Manual Roster Validation');
      return {
        roster: db.rosters.find((r) => r.id === id)!,
        conflicts: db.conflicts.filter((c) => c.rosterId === id),
      };
    });

    if (!result) return jsonError('Roster not found', 404);
    return jsonOk(result);
  } catch (err) {
    return handleApiError(err);
  }
}
