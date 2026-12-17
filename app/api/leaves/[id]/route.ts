import { NextRequest } from 'next/server';
import { mutateSnapshot } from '@/lib/db/repository';
import { reconcileCompOffBalance, revalidateAllRostersInSnapshot } from '@/lib/db/revalidate';
import { LeaveRequestInputSchema } from '@/lib/domain/schemas';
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
    const parsed = LeaveRequestInputSchema.partial().parse(body);
    const now = new Date().toISOString();

    const updated = await mutateSnapshot((db) => {
      const idx = db.leaveRequests.findIndex((l) => l.id === id);
      if (idx === -1) return null;
      const prev = db.leaveRequests[idx];
      const next = { ...prev, ...parsed, updatedAt: now };
      if (next.endDate < next.startDate) {
        throw new Error('INVALID_DATE_RANGE');
      }
      reconcileCompOffBalance(db, prev, next);
      db.leaveRequests[idx] = next;
      revalidateAllRostersInSnapshot(db, `Leave ${next.status}`);
      return next;
    });

    if (!updated) return jsonError('Leave request not found', 404);
    return jsonOk({ leaveRequest: updated });
  } catch (err) {
    if (err instanceof Error && err.message === 'INVALID_DATE_RANGE') {
      return jsonError('End date cannot be earlier than start date', 400);
    }
    if (err instanceof Error && err.message.startsWith('COMP_OFF_INSUFFICIENT:')) {
      return jsonError(err.message.slice('COMP_OFF_INSUFFICIENT:'.length), 400);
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
    const removed = await mutateSnapshot((db) => {
      const target = db.leaveRequests.find((l) => l.id === id);
      if (!target) return null;
      reconcileCompOffBalance(db, target, null);
      db.leaveRequests = db.leaveRequests.filter((l) => l.id !== id);
      revalidateAllRostersInSnapshot(db, 'Leave Request Deleted');
      return target;
    });

    if (!removed) return jsonError('Leave request not found', 404);
    return jsonOk({ deleted: removed.id });
  } catch (err) {
    return handleApiError(err);
  }
}
