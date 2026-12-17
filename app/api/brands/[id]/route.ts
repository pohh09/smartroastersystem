import { NextRequest } from 'next/server';
import { mutateSnapshot } from '@/lib/db/repository';
import { revalidateAllRostersInSnapshot } from '@/lib/db/revalidate';
import { BrandInputSchema } from '@/lib/domain/schemas';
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
    const parsed = BrandInputSchema.partial().parse(body);
    const now = new Date().toISOString();

    const updated = await mutateSnapshot((db) => {
      const idx = db.brands.findIndex((b) => b.id === id);
      if (idx === -1) return null;
      const next = { ...db.brands[idx], ...parsed, updatedAt: now };
      if (db.brands.some((b) => b.id !== id && b.brandCode === next.brandCode)) {
        throw new Error(`Brand code ${next.brandCode} already exists`);
      }
      db.brands[idx] = next;
      revalidateAllRostersInSnapshot(db, `Brand Updated (${next.name})`);
      return next;
    });

    if (!updated) return jsonError('Brand not found', 404);
    return jsonOk({ brand: updated });
  } catch (err) {
    if (err instanceof Error && err.message.includes('already exists')) {
      return jsonError(err.message, 409);
    }
    return handleApiError(err);
  }
}

export async function DELETE(
  req: NextRequest,
  context: { params: Promise<{ id: string }> }
) {
  try {
    const authError = requireManagerAuth(req);
    if (authError) return authError;

    const { id } = await context.params;
    const now = new Date().toISOString();

    const updated = await mutateSnapshot((db) => {
      const idx = db.brands.findIndex((b) => b.id === id);
      if (idx === -1) return null;
      db.brands[idx] = { ...db.brands[idx], status: 'INACTIVE', updatedAt: now };
      revalidateAllRostersInSnapshot(db, `Brand Deactivated (${db.brands[idx].name})`);
      return db.brands[idx];
    });

    if (!updated) return jsonError('Brand not found', 404);
    return jsonOk({ brand: updated });
  } catch (err) {
    return handleApiError(err);
  }
}
