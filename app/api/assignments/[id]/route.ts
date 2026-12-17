import { NextRequest } from 'next/server';
import { mutateSnapshot } from '@/lib/db/repository';
import {
  revalidateAllRostersInSnapshot,
  syncBrandResourceTypeInSnapshot,
} from '@/lib/db/revalidate';
import { AssignmentInputSchema } from '@/lib/domain/schemas';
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
    const parsed = AssignmentInputSchema.partial().parse(body);
    const now = new Date().toISOString();

    const updated = await mutateSnapshot((db) => {
      const idx = db.assignments.findIndex((a) => a.id === id);
      if (idx === -1) return null;

      const current = db.assignments[idx];
      const next = { ...current, ...parsed, updatedAt: now };

      if (next.effectiveTo && next.effectiveTo < next.effectiveFrom) {
        throw new Error('BAD_REQUEST:Effective end date cannot be earlier than effective start date.');
      }

      const emp = db.employees.find((e) => e.id === next.employeeId);
      const brand = db.brands.find((b) => b.id === next.brandId);
      const proc = db.processes.find((p) => p.id === next.processId);
      if (!emp || !brand || !proc) {
        throw new Error('NOT_FOUND:Employee, brand, or process not found.');
      }
      if (proc.brandId !== brand.id) {
        throw new Error('BAD_REQUEST:Selected process does not belong to the selected brand.');
      }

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
      syncBrandResourceTypeInSnapshot(db, current.brandId, now);
      if (next.brandId !== current.brandId) {
        syncBrandResourceTypeInSnapshot(db, next.brandId, now);
      }
      revalidateAllRostersInSnapshot(db, 'Assignment Updated');
      return next;
    });

    if (!updated) return jsonError('Assignment not found', 404);
    return jsonOk({ assignment: updated });
  } catch (err) {
    if (err instanceof Error && err.message.startsWith('NOT_FOUND:')) {
      return jsonError(err.message.slice('NOT_FOUND:'.length), 404);
    }
    if (err instanceof Error && err.message.startsWith('BAD_REQUEST:')) {
      return jsonError(err.message.slice('BAD_REQUEST:'.length), 400);
    }
    if (err instanceof Error && err.message.includes('already has')) {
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

    const removed = await mutateSnapshot((db) => {
      const target = db.assignments.find((a) => a.id === id);
      if (!target) return null;
      db.assignments = db.assignments.filter((a) => a.id !== id);
      syncBrandResourceTypeInSnapshot(db, target.brandId, now);
      revalidateAllRostersInSnapshot(db, 'Assignment Removed');
      return target;
    });

    if (!removed) return jsonError('Assignment not found', 404);
    return jsonOk({ deleted: removed.id });
  } catch (err) {
    return handleApiError(err);
  }
}
