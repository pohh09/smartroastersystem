import { NextRequest } from 'next/server';
import { z } from 'zod';
import { mutateSnapshot } from '@/lib/db/repository';
import { handleApiError, jsonError, jsonOk } from '@/lib/api/http';
import { requireManagerAuth } from '@/lib/api/managerAuth';

const UpdateConflictSchema = z.object({
  status: z.enum(['OPEN', 'RESOLVED']),
  resolutionNote: z.string().max(500).optional(),
  resolvedBy: z.string().max(100).optional(),
});

export async function PATCH(
  req: NextRequest,
  context: { params: Promise<{ id: string }> }
) {
  try {
    const authError = requireManagerAuth(req);
    if (authError) return authError;

    const { id } = await context.params;
    const body = await req.json();
    const parsed = UpdateConflictSchema.parse(body);
    const now = new Date().toISOString();

    const updated = await mutateSnapshot((db) => {
      const idx = db.conflicts.findIndex((c) => c.id === id);
      if (idx === -1) return null;

      const cur = db.conflicts[idx];
      if (cur.severity === 'CRITICAL' && parsed.status === 'RESOLVED') {
        throw new Error(
          'CRITICAL_NON_DISMISSIBLE:Critical conflicts cannot be dismissed manually. Resolve the underlying schedule issue and revalidate.'
        );
      }

      db.conflicts[idx] = {
        ...cur,
        status: parsed.status,
        resolvedAt: parsed.status === 'RESOLVED' ? now : undefined,
        resolvedBy:
          parsed.status === 'RESOLVED'
            ? parsed.resolvedBy || 'Operations Manager'
            : undefined,
        resolutionNote: parsed.resolutionNote ?? cur.resolutionNote,
        updatedAt: now,
      };

      const rosterIdx = db.rosters.findIndex((r) => r.id === cur.rosterId);
      if (rosterIdx !== -1) {
        const rosterConflicts = db.conflicts.filter((c) => c.rosterId === cur.rosterId);
        const totalCritical = rosterConflicts.filter((c) => c.severity === 'CRITICAL').length;
        const openWarning = rosterConflicts.filter(
          (c) => c.status === 'OPEN' && c.severity === 'WARNING'
        ).length;
        const currentRoster = db.rosters[rosterIdx];
        const wasPublished =
          currentRoster.status === 'PUBLISHED' || currentRoster.status === 'NEEDS_REVISION';
        const nextStatus = wasPublished
          ? totalCritical > 0
            ? 'NEEDS_REVISION'
            : 'PUBLISHED'
          : totalCritical > 0
            ? 'CONFLICTED'
            : 'VALIDATED';
        db.rosters[rosterIdx] = {
          ...currentRoster,
          status: nextStatus,
          summary: {
            ...currentRoster.summary,
            criticalConflicts: totalCritical,
            warningConflicts: openWarning,
          },
          updatedAt: now,
        };
      }

      return db.conflicts[idx];
    });

    if (!updated) return jsonError('Conflict not found', 404);
    return jsonOk({ conflict: updated });
  } catch (err) {
    if (err instanceof Error && err.message.startsWith('CRITICAL_NON_DISMISSIBLE:')) {
      return jsonError(err.message.slice('CRITICAL_NON_DISMISSIBLE:'.length), 400);
    }
    return handleApiError(err);
  }
}
