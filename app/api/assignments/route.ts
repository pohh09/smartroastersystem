import { NextRequest } from 'next/server';
import { getFullSnapshot, mutateSnapshot } from '@/lib/db/repository';
import { revalidateAllRostersInSnapshot } from '@/lib/db/revalidate';
import { AssignmentInputSchema } from '@/lib/domain/schemas';
import { handleApiError, jsonError, jsonOk } from '@/lib/api/http';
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
    const body = await req.json();
    const parsed = AssignmentInputSchema.parse(body);
    const now = new Date().toISOString();

    const created = await mutateSnapshot((db) => {
      const duplicate = db.assignments.find(
        (a) =>
          a.employeeId === parsed.employeeId &&
          a.brandId === parsed.brandId &&
          a.processId === parsed.processId &&
          a.status === 'ACTIVE'
      );
      if (duplicate) {
        throw new Error('This employee already has an active assignment to this brand process.');
      }

      const assignment = {
        id: createId('asgn'),
        ...parsed,
        createdAt: now,
        updatedAt: now,
      };
      db.assignments.push(assignment);

      // Keep brand resourceType accurate based on distinct active primary/secondary operators (exclude BACKUP)
      const distinctEmployees = new Set(
        db.assignments
          .filter(
            (a) =>
              a.brandId === parsed.brandId &&
              a.status === 'ACTIVE' &&
              a.allocationType !== 'BACKUP'
          )
          .map((a) => a.employeeId)
      );
      const brandIdx = db.brands.findIndex((b) => b.id === parsed.brandId);
      if (brandIdx !== -1) {
        db.brands[brandIdx] = {
          ...db.brands[brandIdx],
          resourceType: distinctEmployees.size > 1 ? 'MULTI_RESOURCE' : 'SINGLE_RESOURCE',
          updatedAt: now,
        };
      }

      revalidateAllRostersInSnapshot(db, 'Assignment Added');
      return assignment;
    });

    return jsonOk({ assignment: created }, 201);
  } catch (err) {
    if (err instanceof Error && err.message.includes('already has')) {
      return jsonError(err.message, 409);
    }
    return handleApiError(err);
  }
}
