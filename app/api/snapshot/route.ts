import { getFullSnapshot } from '@/lib/db/repository';
import { handleApiError, jsonOk } from '@/lib/api/http';

export const dynamic = 'force-dynamic';

export async function GET() {
  try {
    const snapshot = await getFullSnapshot();
    return jsonOk(snapshot);
  } catch (err) {
    return handleApiError(err);
  }
}
