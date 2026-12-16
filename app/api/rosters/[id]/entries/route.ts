import { NextRequest } from 'next/server';
import { mutateSnapshot } from '@/lib/db/repository';
import {
  getPreviousMonthEntriesForRoster,
  revalidateAllRostersInSnapshot,
} from '@/lib/db/revalidate';
import { UpdateRosterEntryInputSchema } from '@/lib/domain/schemas';
import { wouldBreakWeeklyOffRule } from '@/lib/scheduling/validator';
import { handleApiError, jsonError, jsonOk } from '@/lib/api/http';

export async function PATCH(
  req: NextRequest,
  context: { params: Promise<{ id: string }> }
) {
  try {
    const { id: rosterId } = await context.params;
    const body = await req.json();
    const parsed = UpdateRosterEntryInputSchema.parse(body);
    if (parsed.status === 'WORKING' && parsed.allocations.length === 0) {
      return jsonError('A WORKING entry must include at least one brand/process allocation.', 400);
    }
    const now = new Date().toISOString();

    const result = await mutateSnapshot((db) => {
      const roster = db.rosters.find((r) => r.id === rosterId);
      if (!roster) return null;
      if (roster.status === 'PUBLISHED' || roster.status === 'NEEDS_REVISION') {
        throw new Error(
          'PUBLISHED_LOCKED:Published roster entries cannot be edited directly. Regenerate a new draft version to revise and republish.'
        );
      }

      const idx = db.rosterEntries.findIndex(
        (e) => e.id === parsed.entryId && e.rosterId === rosterId
      );
      if (idx === -1) return null;

      const current = db.rosterEntries[idx];
      if (parsed.status === 'WORKING') {
        const previousMonthEntries = getPreviousMonthEntriesForRoster(
          db.rosters,
          db.rosterEntries,
          roster.month,
          roster.year
        );
        const rosterEntries = db.rosterEntries.filter((e) => e.rosterId === rosterId);
        const check = wouldBreakWeeklyOffRule({
          employeeId: current.employeeId,
          date: current.date,
          entries: rosterEntries,
          previousMonthEntries,
          maxConsecutiveDays: db.settings.maxConsecutiveWorkingDays,
        });
        if (check.violates) {
          throw new Error(
            `WEEKLY_OFF_VIOLATION:Setting WORKING on ${current.date} would create a ${check.streakLength}-day consecutive working streak without a mandatory weekly off.`
          );
        }
      }

      db.rosterEntries[idx] = {
        ...current,
        status: parsed.status,
        allocations:
          parsed.status === 'WORKING'
            ? parsed.allocations.map((a) => ({ ...a, isManualOverride: true }))
            : [],
        notes: parsed.notes ?? current.notes,
        isManualEdit: true,
        updatedAt: now,
      };

      revalidateAllRostersInSnapshot(db, 'Manual Schedule Edit');

      return {
        entry: db.rosterEntries[idx],
        roster: db.rosters.find((r) => r.id === rosterId)!,
        conflicts: db.conflicts.filter((c) => c.rosterId === rosterId),
      };
    });

    if (!result) return jsonError('Roster or entry not found', 404);
    return jsonOk(result);
  } catch (err) {
    if (err instanceof Error && err.message.startsWith('PUBLISHED_LOCKED:')) {
      return jsonError(err.message.slice('PUBLISHED_LOCKED:'.length), 409);
    }
    if (err instanceof Error && err.message.startsWith('WEEKLY_OFF_VIOLATION:')) {
      return jsonError(err.message.slice('WEEKLY_OFF_VIOLATION:'.length), 409);
    }
    return handleApiError(err);
  }
}
