import { NextRequest } from 'next/server';
import { mutateSnapshot } from '@/lib/db/repository';
import { PodInputSchema } from '@/lib/domain/schemas';
import { handleApiError, jsonError, jsonOk } from '@/lib/api/http';
import { requireManagerAuth } from '@/lib/api/managerAuth';

export async function PATCH(
  req: NextRequest,
  context: { params: Promise<{ id: string }> }
) {
  try {
    const authError = requireManagerAuth(req);
    if (authError) return authError;

    const { id } = await context.params;
    const body = await req.json();
    const parsed = PodInputSchema.partial().parse(body);
    const now = new Date().toISOString();

    const updated = await mutateSnapshot((db) => {
      const idx = db.pods.findIndex((p) => p.id === id);
      if (idx === -1) return null;
      const next = { ...db.pods[idx], ...parsed, updatedAt: now };
      if (db.pods.some((p) => p.id !== id && p.podCode === next.podCode)) {
        throw new Error(`Pod code ${next.podCode} already exists`);
      }
      if (next.leadEmployeeId && !db.employees.some((e) => e.id === next.leadEmployeeId)) {
        throw new Error('NOT_FOUND:Selected pod lead employee was not found.');
      }
      db.pods[idx] = next;
      return db.pods[idx];
    });

    if (!updated) return jsonError('Pod not found', 404);
    return jsonOk({ pod: updated });
  } catch (err) {
    if (err instanceof Error && err.message.startsWith('NOT_FOUND:')) {
      return jsonError(err.message.slice('NOT_FOUND:'.length), 404);
    }
    if (err instanceof Error && err.message.includes('already exists')) {
      return jsonError(err.message, 409);
    }
    return handleApiError(err);
  }
}
