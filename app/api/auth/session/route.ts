import { NextRequest } from 'next/server';
import { jsonOk } from '@/lib/api/http';
import { getManagerSessionFromRequest, isManagerAuthConfigured } from '@/lib/api/managerAuth';

export const dynamic = 'force-dynamic';

export async function GET(req: NextRequest) {
  const authConfigured = isManagerAuthConfigured();
  const session = getManagerSessionFromRequest(req);
  return jsonOk({
    authConfigured,
    authenticated: session.authenticated,
    managerName: session.authenticated ? session.managerName : null,
  });
}
