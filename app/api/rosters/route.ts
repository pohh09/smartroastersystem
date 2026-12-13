import { getFullSnapshot } from '@/lib/db/repository';
import { handleApiError, jsonOk } from '@/lib/api/http';

export const dynamic = 'force-dynamic';

export async function GET() {
  try {
    const { data } = await getFullSnapshot();
    return jsonOk({
      rosters: data.rosters,
      rosterEntries: data.rosterEntries,
      conflicts: data.conflicts,
    });
  } catch (err) {
    return handleApiError(err);
  }
}
