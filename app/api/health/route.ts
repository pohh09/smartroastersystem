import { getSafeActiveDatabaseName } from '@/lib/db/mongoose';
import { getFullSnapshot } from '@/lib/db/repository';
import { handleApiError, jsonOk } from '@/lib/api/http';
import { isManagerAuthConfigured } from '@/lib/api/managerAuth';

export const dynamic = 'force-dynamic';

export async function GET() {
  try {
    const { mode, data } = await getFullSnapshot();
    const latestRoster =
      [...data.rosters].sort((a, b) => {
        if (b.year !== a.year) return b.year - a.year;
        if (b.month !== a.month) return b.month - a.month;
        return (b.version ?? 1) - (a.version ?? 1);
      })[0] ?? null;
    const openCriticalConflicts = latestRoster
      ? data.conflicts.filter(
          (c) =>
            c.rosterId === latestRoster.id &&
            c.status === 'OPEN' &&
            c.severity === 'CRITICAL'
        ).length
      : 0;
    return jsonOk({
      ok: true,
      mode,
      database: getSafeActiveDatabaseName(),
      employees: data.employees.length,
      brands: data.brands.length,
      openCriticalConflicts,
      managerAuthEnabled: isManagerAuthConfigured(),
    });
  } catch (err) {
    return handleApiError(err);
  }
}
