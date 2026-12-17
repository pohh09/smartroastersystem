import { NextRequest } from 'next/server';
import { getFullSnapshot, mutateSnapshot } from '@/lib/db/repository';
import { reconcileCompOffBalance, revalidateAllRostersInSnapshot } from '@/lib/db/revalidate';
import { LeaveRequestInputSchema } from '@/lib/domain/schemas';
import { handleApiError, jsonError, jsonOk } from '@/lib/api/http';
import { requireManagerAuth } from '@/lib/api/managerAuth';
import { createId } from '@/lib/utils';

export const dynamic = 'force-dynamic';

export async function GET() {
  try {
    const { data } = await getFullSnapshot();
    return jsonOk({ leaveRequests: data.leaveRequests });
  } catch (err) {
    return handleApiError(err);
  }
}

export async function POST(req: NextRequest) {
  try {
    const authError = requireManagerAuth(req);
    if (authError) return authError;

    const body = await req.json();
    const parsed = LeaveRequestInputSchema.parse(body);
    if (parsed.endDate < parsed.startDate) {
      return jsonError('End date cannot be earlier than start date', 400);
    }

    const now = new Date().toISOString();
    const leaveRequest = await mutateSnapshot((db) => {
      const created = {
        id: createId('leave'),
        ...parsed,
        createdAt: now,
        updatedAt: now,
      };
      reconcileCompOffBalance(db, null, created);
      db.leaveRequests.push(created);
      if (created.status === 'APPROVED') {
        revalidateAllRostersInSnapshot(db, 'Approved Leave Added');
      }
      return created;
    });

    return jsonOk({ leaveRequest }, 201);
  } catch (err) {
    if (err instanceof Error && err.message.startsWith('COMP_OFF_INSUFFICIENT:')) {
      return jsonError(err.message.slice('COMP_OFF_INSUFFICIENT:'.length), 400);
    }
    return handleApiError(err);
  }
}
