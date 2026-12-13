import { NextRequest } from 'next/server';
import { getFullSnapshot, mutateSnapshot } from '@/lib/db/repository';
import { revalidateAllRostersInSnapshot } from '@/lib/db/revalidate';
import { EmployeeInputSchema } from '@/lib/domain/schemas';
import { handleApiError, jsonError, jsonOk } from '@/lib/api/http';
import { createId } from '@/lib/utils';

export const dynamic = 'force-dynamic';

export async function GET() {
  try {
    const { data } = await getFullSnapshot();
    return jsonOk({ employees: data.employees });
  } catch (err) {
    return handleApiError(err);
  }
}

export async function POST(req: NextRequest) {
  try {
    const body = await req.json();
    const parsed = EmployeeInputSchema.parse(body);
    const now = new Date().toISOString();

    const created = await mutateSnapshot((db) => {
      if (db.employees.some((e) => e.employeeCode === parsed.employeeCode)) {
        throw new Error(`Employee code ${parsed.employeeCode} already exists`);
      }
      if (db.employees.some((e) => e.email.toLowerCase() === parsed.email.toLowerCase())) {
        throw new Error(`Employee email ${parsed.email} already exists`);
      }
      const employee = {
        id: createId('emp'),
        ...parsed,
        createdAt: now,
        updatedAt: now,
      };
      db.employees.push(employee);
      revalidateAllRostersInSnapshot(db, 'Employee Added');
      return employee;
    });

    return jsonOk({ employee: created }, 201);
  } catch (err) {
    if (err instanceof Error && err.message.includes('already exists')) {
      return jsonError(err.message, 409);
    }
    return handleApiError(err);
  }
}
