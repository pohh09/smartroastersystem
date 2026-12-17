import { NextRequest } from 'next/server';
import { mutateSnapshot } from '@/lib/db/repository';
import { revalidateAllRostersInSnapshot } from '@/lib/db/revalidate';
import { handleApiError, jsonError, jsonOk } from '@/lib/api/http';
import { requireManagerAuth } from '@/lib/api/managerAuth';

export async function POST(
  req: NextRequest,
  context: { params: Promise<{ id: string }> }
) {
  try {
    const authError = requireManagerAuth(req);
    if (authError) return authError;

    const { id } = await context.params;
    const now = new Date().toISOString();

    const result = await mutateSnapshot((db) => {
      const idx = db.rosters.findIndex((r) => r.id === id);
      if (idx === -1) return { status: 'NOT_FOUND' as const };

      revalidateAllRostersInSnapshot(db, 'Pre-Publish Validation');
      const updatedRoster = db.rosters[idx];
      const detectedCritical = db.conflicts.filter(
        (c) => c.rosterId === id && c.severity === 'CRITICAL'
      );

      if (detectedCritical.length > 0) {
        return {
          status: 'BLOCKED' as const,
          roster: updatedRoster,
          openCriticalCount: detectedCritical.length,
        };
      }

      db.rosters[idx] = {
        ...updatedRoster,
        status: 'PUBLISHED',
        publishedAt: now,
        auditLog: [
          ...updatedRoster.auditLog.slice(-19),
          {
            timestamp: now,
            action: 'PUBLISHED',
            actor: 'Operations Manager',
            details: `Published validated roster (${updatedRoster.summary.coveragePercentage}% coverage, 0 critical conflicts).`,
          },
        ],
        updatedAt: now,
      };
      return { status: 'OK' as const, roster: db.rosters[idx] };
    });

    if (result.status === 'NOT_FOUND') return jsonError('Roster not found', 404);
    if (result.status === 'BLOCKED') {
      return jsonError(
        `Cannot publish roster with ${result.openCriticalCount} unresolved critical conflict(s). Resolve them in Conflict Center first.`,
        409,
        { openCriticalCount: result.openCriticalCount }
      );
    }

    return jsonOk({ roster: result.roster });
  } catch (err) {
    return handleApiError(err);
  }
}
