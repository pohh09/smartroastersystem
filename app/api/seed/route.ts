import { NextRequest } from 'next/server';
import { verifyAdminSeedRequest } from '@/lib/api/adminAuth';
import { handleApiError, jsonError, jsonOk } from '@/lib/api/http';
import { resetToSeedData } from '@/lib/db/repository';

export const dynamic = 'force-dynamic';

export async function POST(req: NextRequest) {
  try {
    const auth = verifyAdminSeedRequest(req.headers);
    if (!auth.authorized) {
      return jsonError(auth.error, auth.status);
    }

    const result = await resetToSeedData();
    return jsonOk({
      ok: true,
      mode: result.mode,
      message: 'Database reset to realistic RosterFlow sample dataset (32 employees, 15 brands, 4 pods).',
    });
  } catch (err) {
    return handleApiError(err);
  }
}
