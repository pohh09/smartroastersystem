import { NextRequest } from 'next/server';
import { mutateSnapshot } from '@/lib/db/repository';
import { revalidateAllRostersInSnapshot } from '@/lib/db/revalidate';
import { EmployeeInputSchema } from '@/lib/domain/schemas';
import { handleApiError, jsonError, jsonOk } from '@/lib/api/http';

export async function PATCH(
  req: NextRequest,
  context: { params: Promise<{ id: string }> }
) {
  try {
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
      db.employees[idx] = next;
      revalidateAllRostersInSnapshot(db, `Employee Updated (${next.fullName})`);
      return next;
    });

    if (!updated) return jsonError('Employee not found', 404);
    return jsonOk({ employee: updated });
  } catch (err) {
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
