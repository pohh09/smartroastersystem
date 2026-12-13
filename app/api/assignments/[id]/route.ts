import { NextRequest } from 'next/server';
import { mutateSnapshot } from '@/lib/db/repository';
import { revalidateAllRostersInSnapshot } from '@/lib/db/revalidate';
import { AssignmentInputSchema } from '@/lib/domain/schemas';
import { handleApiError, jsonError, jsonOk } from '@/lib/api/http';

function syncBrandResourceType(
  db: Parameters<Parameters<typeof mutateSnapshot>[0]>[0],
  brandId: string,
  now: string
) {
  const distinctPrimaryStaff = new Set(
    db.assignments
      .filter(
        (a) =>
          a.brandId === brandId &&
          a.status === 'ACTIVE' &&
          a.allocationType !== 'BACKUP'
      )
      .map((a) => a.employeeId)
  );
  const brandIdx = db.brands.findIndex((b) => b.id === brandId);
  if (brandIdx !== -1) {
    db.brands[brandIdx] = {
      ...db.brands[brandIdx],
      resourceType: distinctPrimaryStaff.size > 1 ? 'MULTI_RESOURCE' : 'SINGLE_RESOURCE',
      updatedAt: now,
    };
  }
}

export async function PATCH(
  req: NextRequest,
  context: { params: Promise<{ id: string }> }
) {
  try {
    const { id } = await context.params;
    const body = await req.json();
    const parsed = AssignmentInputSchema.partial().parse(body);
    const now = new Date().toISOString();

    const updated = await mutateSnapshot((db) => {
      const idx = db.assignments.findIndex((a) => a.id === id);
      if (idx === -1) return null;

      const current = db.assignments[idx];
      const next = { ...current, ...parsed, updatedAt: now };

      if (next.status === 'ACTIVE') {
        const duplicate = db.assignments.find(
          (a) =>
            a.id !== id &&
            a.employeeId === next.employeeId &&
            a.brandId === next.brandId &&
            a.processId === next.processId &&
            a.status === 'ACTIVE'
        );
        if (duplicate) {
          throw new Error('This employee already has an active assignment to this brand process.');
        }
      }

      db.assignments[idx] = next;
      syncBrandResourceType(db, current.brandId, now);
      if (next.brandId !== current.brandId) {
        syncBrandResourceType(db, next.brandId, now);
      }
      revalidateAllRostersInSnapshot(db, 'Assignment Updated');
      return next;
    });

    if (!updated) return jsonError('Assignment not found', 404);
    return jsonOk({ assignment: updated });
  } catch (err) {
    if (err instanceof Error && err.message.includes('already has')) {
      return jsonError(err.message, 409);
    }
    return handleApiError(err);
  }
}

export async function DELETE(
  _req: NextRequest,
  context: { params: Promise<{ id: string }> }
) {
  try {
    const { id } = await context.params;
    const now = new Date().toISOString();

    const removed = await mutateSnapshot((db) => {
      const target = db.assignments.find((a) => a.id === id);
      if (!target) return null;
      db.assignments = db.assignments.filter((a) => a.id !== id);
      syncBrandResourceType(db, target.brandId, now);
      revalidateAllRostersInSnapshot(db, 'Assignment Removed');
      return target;
    });

    if (!removed) return jsonError('Assignment not found', 404);
    return jsonOk({ deleted: removed.id });
  } catch (err) {
    return handleApiError(err);
  }
}
