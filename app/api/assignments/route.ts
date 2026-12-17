import { NextRequest } from 'next/server';
import { getFullSnapshot, mutateSnapshot } from '@/lib/db/repository';
import {
  revalidateAllRostersInSnapshot,
  syncBrandResourceTypeInSnapshot,
} from '@/lib/db/revalidate';
import { AssignmentInputSchema } from '@/lib/domain/schemas';
import { handleApiError, jsonError, jsonOk } from '@/lib/api/http';
import { requireManagerAuth } from '@/lib/api/managerAuth';
import { createId } from '@/lib/utils';

export const dynamic = 'force-dynamic';

export async function GET() {
  try {
    const { data } = await getFullSnapshot();
    return jsonOk({ assignments: data.assignments });
  } catch (err) {
    return handleApiError(err);
  }
}

export async function POST(req: NextRequest) {
  try {
    const authError = requireManagerAuth(req);
    if (authError) return authError;

    const body = await req.json();
    const parsed = AssignmentInputSchema.parse(body);
    if (parsed.effectiveTo && parsed.effectiveTo < parsed.effectiveFrom) {
      return jsonError('Effective end date cannot be earlier than effective start date.', 400);
    }
    const now = new Date().toISOString();

    const created = await mutateSnapshot((db) => {
      const emp = db.employees.find((e) => e.id === parsed.employeeId);
      const brand = db.brands.find((b) => b.id === parsed.brandId);
      const proc = db.processes.find((p) => p.id === parsed.processId);
      if (!emp || !brand || !proc) {
        throw new Error('NOT_FOUND:Employee, brand, or process not found.');
      }
      if (proc.brandId !== brand.id) {
        throw new Error('BAD_REQUEST:Selected process does not belong to the selected brand.');
      }

      const duplicate = db.assignments.find(
        (a) =>
          a.employeeId === parsed.employeeId &&
          a.brandId === parsed.brandId &&
          a.processId === parsed.processId &&
          a.status === 'ACTIVE'
      );
      if (duplicate) {
        throw new Error('CONFLICT:This employee already has an active assignment to this brand process.');
      }

      const assignment = {
        id: createId('asgn'),
        ...parsed,
        createdAt: now,
        updatedAt: now,
      };
      db.assignments.push(assignment);
      syncBrandResourceTypeInSnapshot(db, parsed.brandId, now);
      revalidateAllRostersInSnapshot(db, 'Assignment Added');
      return assignment;
    });

    return jsonOk({ assignment: created }, 201);
  } catch (err) {
    if (err instanceof Error && err.message.startsWith('NOT_FOUND:')) {
      return jsonError(err.message.slice('NOT_FOUND:'.length), 404);
    }
    if (err instanceof Error && err.message.startsWith('BAD_REQUEST:')) {
      return jsonError(err.message.slice('BAD_REQUEST:'.length), 400);
    }
    if (err instanceof Error && (err.message.startsWith('CONFLICT:') || err.message.includes('already has'))) {
      return jsonError(err.message.replace(/^CONFLICT:/, ''), 409);
    }
    return handleApiError(err);
  }
}
