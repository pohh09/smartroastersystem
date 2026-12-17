import { NextRequest } from 'next/server';
import { isAdminSeedEnabled } from '@/lib/api/adminAuth';
import { getFullSnapshot, mutateSnapshot } from '@/lib/db/repository';
import { revalidateAllRostersInSnapshot } from '@/lib/db/revalidate';
import { AppSettingsSchema } from '@/lib/domain/schemas';
import { handleApiError, jsonOk } from '@/lib/api/http';
import { requireManagerAuth } from '@/lib/api/managerAuth';

export const dynamic = 'force-dynamic';

export async function GET() {
  try {
    const { mode, data } = await getFullSnapshot();
    return jsonOk({
      mode,
      settings: data.settings,
      adminSeedEnabled: isAdminSeedEnabled(),
    });
  } catch (err) {
    return handleApiError(err);
  }
}

export async function PATCH(req: NextRequest) {
  try {
    const authError = requireManagerAuth(req);
    if (authError) return authError;

    const body = await req.json();
    const parsed = AppSettingsSchema.partial().parse(body);

    const settings = await mutateSnapshot((db) => {
      db.settings = { ...db.settings, ...parsed };
      revalidateAllRostersInSnapshot(db, 'Settings Updated');
      return db.settings;
    });

    return jsonOk({ settings });
  } catch (err) {
    return handleApiError(err);
  }
}
