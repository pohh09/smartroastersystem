import { NextRequest } from 'next/server';
import { mutateSnapshot } from '@/lib/db/repository';
import { revalidateAllRostersInSnapshot } from '@/lib/db/revalidate';
import { handleApiError, jsonError, jsonOk } from '@/lib/api/http';

export async function DELETE(
  _req: NextRequest,
  context: { params: Promise<{ id: string }> }
) {
  try {
    const { id } = await context.params;
    const removed = await mutateSnapshot((db) => {
      const target = db.publicHolidays.find((h) => h.id === id);
      if (!target) return null;
      db.publicHolidays = db.publicHolidays.filter((h) => h.id !== id);
      revalidateAllRostersInSnapshot(db, `Holiday Removed (${target.name})`);
      return target;
    });

    if (!removed) return jsonError('Public holiday not found', 404);
    return jsonOk({ deleted: removed.id });
  } catch (err) {
    return handleApiError(err);
  }
}
