import { NextRequest } from 'next/server';
import { z } from 'zod';
import { getFullSnapshot, mutateSnapshot } from '@/lib/db/repository';
import {
  getPreviousMonthEntriesForRoster,
  revalidateAllRostersInSnapshot,
} from '@/lib/db/revalidate';
import { DateStringSchema } from '@/lib/domain/schemas';
import { repairAffectedDates } from '@/lib/scheduling/repair';
import { handleApiError, jsonError, jsonOk } from '@/lib/api/http';
import { requireManagerAuth } from '@/lib/api/managerAuth';

const RepairRequestSchema = z.object({
  dates: z.array(DateStringSchema).optional(),
  preview: z.boolean().optional().default(true),
});

export async function POST(
  req: NextRequest,
  context: { params: Promise<{ id: string }> }
) {
  try {
    const authError = requireManagerAuth(req);
    if (authError) return authError;

    const { id: rosterId } = await context.params;
    const body = await req.json();
    const parsed = RepairRequestSchema.parse(body);

    if (parsed.preview) {
      const { data } = await getFullSnapshot();
      const roster = data.rosters.find((r) => r.id === rosterId);
      if (!roster) return jsonError('Roster not found', 404);
      if (roster.status === 'PUBLISHED' || roster.status === 'NEEDS_REVISION') {
        return jsonError(
          'Published rosters cannot be repaired directly. Generate a new draft version first.',
          409
        );
      }

      const targetDates =
        parsed.dates && parsed.dates.length > 0
          ? parsed.dates
          : Array.from(
              new Set(
                data.conflicts
                  .filter(
                    (c) =>
                      c.rosterId === rosterId &&
                      c.status === 'OPEN' &&
                      c.severity === 'CRITICAL'
                  )
                  .map((c) => c.date)
              )
            );

      const previousMonthEntries = getPreviousMonthEntriesForRoster(
        data.rosters,
        data.rosterEntries,
        roster.month,
        roster.year
      );
      const rosterEntries = data.rosterEntries.filter((e) => e.rosterId === rosterId);
      const result = repairAffectedDates({
        roster,
        entries: rosterEntries,
        dates: targetDates,
        employees: data.employees,
        brands: data.brands,
        processes: data.processes,
        workingRules: data.workingRules,
        assignments: data.assignments,
        publicHolidays: data.publicHolidays,
        leaveRequests: data.leaveRequests,
        settings: data.settings,
        previousMonthEntries,
      });

      return jsonOk({
        preview: true,
        rosterId,
        dates: targetDates,
        changes: result.changes,
        unfilled: result.unfilled,
      });
    }

    const applied = await mutateSnapshot((db) => {
      const roster = db.rosters.find((r) => r.id === rosterId);
      if (!roster) return { status: 'NOT_FOUND' as const };
      if (roster.status === 'PUBLISHED' || roster.status === 'NEEDS_REVISION') {
        throw new Error(
          'PUBLISHED_LOCKED:Published rosters cannot be repaired directly. Generate a new draft version first.'
        );
      }

      const targetDates =
        parsed.dates && parsed.dates.length > 0
          ? parsed.dates
          : Array.from(
              new Set(
                db.conflicts
                  .filter(
                    (c) =>
                      c.rosterId === rosterId &&
                      c.status === 'OPEN' &&
                      c.severity === 'CRITICAL'
                  )
                  .map((c) => c.date)
              )
            );

      const previousMonthEntries = getPreviousMonthEntriesForRoster(
        db.rosters,
        db.rosterEntries,
        roster.month,
        roster.year
      );
      const rosterEntries = db.rosterEntries.filter((e) => e.rosterId === rosterId);
      const repaired = repairAffectedDates({
        roster,
        entries: rosterEntries,
        dates: targetDates,
        employees: db.employees,
        brands: db.brands,
        processes: db.processes,
        workingRules: db.workingRules,
        assignments: db.assignments,
        publicHolidays: db.publicHolidays,
        leaveRequests: db.leaveRequests,
        settings: db.settings,
        previousMonthEntries,
      });

      db.rosterEntries = [
        ...db.rosterEntries.filter((e) => e.rosterId !== rosterId),
        ...repaired.updatedEntries,
      ];

      revalidateAllRostersInSnapshot(db, 'Repair Affected Days');

      return {
        status: 'OK' as const,
        preview: false,
        dates: targetDates,
        changes: repaired.changes,
        unfilled: repaired.unfilled,
        roster: db.rosters.find((r) => r.id === rosterId)!,
        conflicts: db.conflicts.filter((c) => c.rosterId === rosterId),
      };
    });

    if (applied.status === 'NOT_FOUND') return jsonError('Roster not found', 404);
    return jsonOk(applied);
  } catch (err) {
    if (err instanceof Error && err.message.startsWith('PUBLISHED_LOCKED:')) {
      return jsonError(err.message.slice('PUBLISHED_LOCKED:'.length), 409);
    }
    return handleApiError(err);
  }
}
