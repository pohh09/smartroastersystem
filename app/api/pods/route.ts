import { NextRequest } from 'next/server';
import { getFullSnapshot, mutateSnapshot } from '@/lib/db/repository';
import { PodInputSchema } from '@/lib/domain/schemas';
import { handleApiError, jsonError, jsonOk } from '@/lib/api/http';
import { requireManagerAuth } from '@/lib/api/managerAuth';
import { createId } from '@/lib/utils';

export const dynamic = 'force-dynamic';

export async function GET() {
  try {
    const { data } = await getFullSnapshot();
    return jsonOk({ pods: data.pods });
  } catch (err) {
    return handleApiError(err);
  }
}

export async function POST(req: NextRequest) {
  try {
    const authError = requireManagerAuth(req);
    if (authError) return authError;

    const body = await req.json();
    const parsed = PodInputSchema.parse(body);
    const now = new Date().toISOString();

    const created = await mutateSnapshot((db) => {
      if (db.pods.some((p) => p.podCode === parsed.podCode)) {
        throw new Error(`Pod code ${parsed.podCode} already exists`);
      }
      const pod = {
        id: createId('pod'),
        ...parsed,
        createdAt: now,
        updatedAt: now,
      };
      db.pods.push(pod);
      return pod;
    });

    return jsonOk({ pod: created }, 201);
  } catch (err) {
    if (err instanceof Error && err.message.includes('already exists')) {
      return jsonError(err.message, 409);
    }
    return handleApiError(err);
  }
}
