import { NextRequest } from 'next/server';
import { getFullSnapshot, mutateSnapshot } from '@/lib/db/repository';
import { revalidateAllRostersInSnapshot } from '@/lib/db/revalidate';
import { PublicHolidayInputSchema } from '@/lib/domain/schemas';
import { handleApiError, jsonOk } from '@/lib/api/http';
import { requireManagerAuth } from '@/lib/api/managerAuth';
import { createId } from '@/lib/utils';

export const dynamic = 'force-dynamic';

export async function GET() {
  try {
    const { data } = await getFullSnapshot();
    return jsonOk({ publicHolidays: data.publicHolidays });
  } catch (err) {
    return handleApiError(err);
  }
}

export async function POST(req: NextRequest) {
  try {
    const authError = requireManagerAuth(req);
    if (authError) return authError;

    const body = await req.json();
    const parsed = PublicHolidayInputSchema.parse(body);
    const now = new Date().toISOString();

    const holiday = await mutateSnapshot((db) => {
      const created = {
        id: createId('hol'),
        ...parsed,
        createdAt: now,
        updatedAt: now,
      };
      db.publicHolidays.push(created);
      revalidateAllRostersInSnapshot(db, `Holiday Added (${created.name})`);
      return created;
    });

    return jsonOk({ holiday }, 201);
  } catch (err) {
    return handleApiError(err);
  }
}
