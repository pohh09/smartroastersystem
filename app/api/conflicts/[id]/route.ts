import { NextRequest } from 'next/server';
import { z } from 'zod';
import { mutateSnapshot } from '@/lib/db/repository';
import { handleApiError, jsonError, jsonOk } from '@/lib/api/http';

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
    const { id } = await context.params;
    const body = await req.json();
    const parsed = UpdateConflictSchema.parse(body);
    const now = new Date().toISOString();

    const updated = await mutateSnapshot((db) => {
      const idx = db.conflicts.findIndex((c) => c.id === id);
      if (idx === -1) return null;

      const cur = db.conflicts[idx];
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
        const openCritical = rosterConflicts.filter(
          (c) => c.status === 'OPEN' && c.severity === 'CRITICAL'
        ).length;
        const openWarning = rosterConflicts.filter(
          (c) => c.status === 'OPEN' && c.severity === 'WARNING'
        ).length;
        const currentRoster = db.rosters[rosterIdx];
        const nextStatus =
          openCritical > 0
            ? 'CONFLICTED'
            : currentRoster.status === 'PUBLISHED'
              ? 'PUBLISHED'
              : 'VALIDATED';
        db.rosters[rosterIdx] = {
          ...currentRoster,
          status: nextStatus,
          summary: {
            ...currentRoster.summary,
            criticalConflicts: openCritical,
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
    return handleApiError(err);
  }
}
