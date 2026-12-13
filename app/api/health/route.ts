import { getSafeActiveDatabaseName } from '@/lib/db/mongoose';
import { getFullSnapshot } from '@/lib/db/repository';
import { handleApiError, jsonOk } from '@/lib/api/http';

export const dynamic = 'force-dynamic';

export async function GET() {
  try {
    const { mode, data } = await getFullSnapshot();
    const openCriticalConflicts = data.conflicts.filter(
      (c) => c.status === 'OPEN' && c.severity === 'CRITICAL'
    ).length;
    return jsonOk({
      ok: true,
      mode,
      database: getSafeActiveDatabaseName(),
      employees: data.employees.length,
      brands: data.brands.length,
      openCriticalConflicts,
    });
  } catch (err) {
    return handleApiError(err);
  }
}
