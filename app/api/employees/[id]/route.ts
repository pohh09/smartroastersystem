import { NextRequest } from 'next/server';
import { mutateSnapshot } from '@/lib/db/repository';
import { revalidateAllRostersInSnapshot } from '@/lib/db/revalidate';
import { EmployeeInputSchema } from '@/lib/domain/schemas';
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
    const parsed = EmployeeInputSchema.partial().parse(body);
    const now = new Date().toISOString();

    const updated = await mutateSnapshot((db) => {
      const idx = db.employees.findIndex((e) => e.id === id);
      if (idx === -1) return null;

      const current = db.employees[idx];
      const next = {
        ...current,
        ...parsed,
        availability: parsed.availability
          ? { ...current.availability, ...parsed.availability }
          : current.availability,
        updatedAt: now,
      };

      if (!db.pods.some((p) => p.id === next.podId)) {
        throw new Error('NOT_FOUND:Target pod not found.');
      }
      if (
        next.availability.unavailableFrom &&
        next.availability.unavailableTo &&
        next.availability.unavailableTo < next.availability.unavailableFrom
      ) {
        throw new Error('BAD_REQUEST:Unavailability end date cannot be earlier than start date.');
      }
      if (db.employees.some((e) => e.id !== id && e.employeeCode === next.employeeCode)) {
        throw new Error(`Employee code ${next.employeeCode} already exists`);
      }
      if (
        db.employees.some(
          (e) => e.id !== id && e.email.toLowerCase() === next.email.toLowerCase()
        )
      ) {
        throw new Error(`Employee email ${next.email} already exists`);
      }

      db.employees[idx] = next;
      revalidateAllRostersInSnapshot(db, `Employee Updated (${next.fullName})`);
      return next;
    });

    if (!updated) return jsonError('Employee not found', 404);
    return jsonOk({ employee: updated });
  } catch (err) {
    if (err instanceof Error && err.message.startsWith('NOT_FOUND:')) {
      return jsonError(err.message.slice('NOT_FOUND:'.length), 404);
    }
    if (err instanceof Error && err.message.startsWith('BAD_REQUEST:')) {
      return jsonError(err.message.slice('BAD_REQUEST:'.length), 400);
    }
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
      const idx = db.employees.findIndex((e) => e.id === id);
      if (idx === -1) return null;
      // Soft-deactivate employee to preserve roster audit history
      db.employees[idx] = {
        ...db.employees[idx],
        employmentStatus: 'INACTIVE',
        updatedAt: now,
      };
      revalidateAllRostersInSnapshot(db, `Employee Deactivated (${db.employees[idx].fullName})`);
      return db.employees[idx];
    });

    if (!updated) return jsonError('Employee not found', 404);
    return jsonOk({ employee: updated });
  } catch (err) {
    return handleApiError(err);
  }
}
