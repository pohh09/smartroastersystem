import { NextRequest } from 'next/server';
import { mutateSnapshot } from '@/lib/db/repository';
import { PodInputSchema } from '@/lib/domain/schemas';
import { handleApiError, jsonError, jsonOk } from '@/lib/api/http';

export async function PATCH(
  req: NextRequest,
  context: { params: Promise<{ id: string }> }
) {
  try {
    const { id } = await context.params;
    const body = await req.json();
    const parsed = PodInputSchema.partial().parse(body);
    const now = new Date().toISOString();

    const updated = await mutateSnapshot((db) => {
      const idx = db.pods.findIndex((p) => p.id === id);
      if (idx === -1) return null;
      db.pods[idx] = { ...db.pods[idx], ...parsed, updatedAt: now };
      return db.pods[idx];
    });

    if (!updated) return jsonError('Pod not found', 404);
    return jsonOk({ pod: updated });
  } catch (err) {
    return handleApiError(err);
  }
}
