import { NextRequest } from 'next/server';
import { getFullSnapshot, mutateSnapshot } from '@/lib/db/repository';
import { revalidateAllRostersInSnapshot } from '@/lib/db/revalidate';
import { EmployeeInputSchema } from '@/lib/domain/schemas';
import { handleApiError, jsonError, jsonOk } from '@/lib/api/http';
import { requireManagerAuth } from '@/lib/api/managerAuth';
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
    const authError = requireManagerAuth(req);
    if (authError) return authError;

    const body = await req.json();
    const parsed = EmployeeInputSchema.parse(body);
    if (
      parsed.availability.unavailableFrom &&
      parsed.availability.unavailableTo &&
      parsed.availability.unavailableTo < parsed.availability.unavailableFrom
    ) {
      return jsonError('Unavailability end date cannot be earlier than start date.', 400);
    }
    const now = new Date().toISOString();

    const created = await mutateSnapshot((db) => {
      if (!db.pods.some((p) => p.id === parsed.podId)) {
        throw new Error('NOT_FOUND:Target pod not found.');
      }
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
    if (err instanceof Error && err.message.startsWith('NOT_FOUND:')) {
      return jsonError(err.message.slice('NOT_FOUND:'.length), 404);
    }
    if (err instanceof Error && err.message.includes('already exists')) {
      return jsonError(err.message, 409);
    }
    return handleApiError(err);
  }
}
