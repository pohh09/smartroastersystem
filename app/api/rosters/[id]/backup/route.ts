import { NextRequest } from 'next/server';
import { z } from 'zod';
import { getFullSnapshot, mutateSnapshot } from '@/lib/db/repository';
import {
  getPreviousMonthEntriesForRoster,
  revalidateAllRostersInSnapshot,
} from '@/lib/db/revalidate';
import { evaluateBackupCandidate, findBackupCandidates } from '@/lib/scheduling/backup';
import { handleApiError, jsonError, jsonOk } from '@/lib/api/http';
import { requireManagerAuth } from '@/lib/api/managerAuth';
import { createId } from '@/lib/utils';

const AssignBackupSchema = z.object({
  date: z.string().regex(/^\d{4}-\d{2}-\d{2}$/),
  brandId: z.string().min(1),
  processId: z.string().min(1),
  employeeId: z.string().min(1),
  conflictId: z.string().optional(),
});

export async function GET(
  req: NextRequest,
  context: { params: Promise<{ id: string }> }
) {
  try {
    const { id: rosterId } = await context.params;
    const { searchParams } = new URL(req.url);
    const date = searchParams.get('date');
    const brandId = searchParams.get('brandId');
    const processId = searchParams.get('processId');

    if (!date || !brandId || !processId) {
      return jsonError('date, brandId, and processId query params are required', 400);
    }

    const { data } = await getFullSnapshot();
    const brand = data.brands.find((b) => b.id === brandId);
    const process = data.processes.find((p) => p.id === processId);
    if (!brand || !process) {
      return jsonError('Brand or process not found', 404);
    }

    const roster = data.rosters.find((r) => r.id === rosterId);
    const rosterEntries = data.rosterEntries.filter((e) => e.rosterId === rosterId);
    const previousMonthEntries = roster
      ? getPreviousMonthEntriesForRoster(data.rosters, data.rosterEntries, roster.month, roster.year)
      : [];
    const candidates = findBackupCandidates({
      date,
      brand,
      process,
      employees: data.employees,
      assignments: data.assignments,
      rosterEntries,
      leaveRequests: data.leaveRequests,
      workingRules: data.workingRules,
      previousMonthEntries,
      maxConsecutiveWorkingDays: data.settings.maxConsecutiveWorkingDays,
    });

    return jsonOk({ candidates });
  } catch (err) {
    return handleApiError(err);
  }
}

export async function POST(
  req: NextRequest,
  context: { params: Promise<{ id: string }> }
) {
  try {
    const authError = requireManagerAuth(req);
    if (authError) return authError;

    const { id: rosterId } = await context.params;
    const body = await req.json();
    const parsed = AssignBackupSchema.parse(body);
    const now = new Date().toISOString();

    const result = await mutateSnapshot((db) => {
      const roster = db.rosters.find((r) => r.id === rosterId);
      if (!roster) return { status: 'NOT_FOUND' as const, message: 'Roster not found' };
      if (roster.status === 'PUBLISHED' || roster.status === 'NEEDS_REVISION') {
        throw new Error(
          'PUBLISHED_LOCKED:Published roster entries cannot be modified directly. Create a new draft version to assign backup coverage.'
        );
      }

      const brand = db.brands.find((b) => b.id === parsed.brandId);
      const process = db.processes.find((p) => p.id === parsed.processId);
      const employee = db.employees.find((e) => e.id === parsed.employeeId);
      if (!brand || !process || !employee) {
        return {
          status: 'NOT_FOUND' as const,
          message: 'Brand, process, or employee not found',
        };
      }

      const previousMonthEntries = getPreviousMonthEntriesForRoster(
        db.rosters,
        db.rosterEntries,
        roster.month,
        roster.year
      );
      const rosterEntries = db.rosterEntries.filter((e) => e.rosterId === rosterId);
      const eligibility = evaluateBackupCandidate({
        employee,
        date: parsed.date,
        brand,
        process,
        assignments: db.assignments,
        rosterEntries,
        leaveRequests: db.leaveRequests,
        workingRules: db.workingRules,
        previousMonthEntries,
        maxConsecutiveWorkingDays: db.settings.maxConsecutiveWorkingDays,
      });
      if (!eligibility.eligible) {
        throw new Error(
          `BACKUP_INELIGIBLE:${eligibility.reason || 'Candidate is not eligible for backup coverage on this date.'}`
        );
      }

      const rule = db.workingRules.find((r) => r.processId === parsed.processId);
      const shiftType = rule?.shiftType ?? 'GENERAL';

      const entryIdx = db.rosterEntries.findIndex(
        (e) =>
          e.rosterId === rosterId &&
          e.employeeId === parsed.employeeId &&
          e.date === parsed.date
      );

      if (entryIdx !== -1) {
        const entry = db.rosterEntries[entryIdx];
        const nextAllocs =
          entry.status === 'WORKING' ? [...entry.allocations] : [];
        if (
          !nextAllocs.some(
            (a) => a.brandId === parsed.brandId && a.processId === parsed.processId
          )
        ) {
          nextAllocs.push({
            brandId: parsed.brandId,
            processId: parsed.processId,
            shiftType,
            isManualOverride: true,
          });
        }

        db.rosterEntries[entryIdx] = {
          ...entry,
          status: 'WORKING',
          allocations: nextAllocs,
          isManualEdit: true,
          notes: `Assigned as backup coverage for ${parsed.brandId}`,
          updatedAt: now,
        };
      } else {
        db.rosterEntries.push({
          id: createId('RENT'),
          rosterId,
          date: parsed.date,
          employeeId: parsed.employeeId,
          status: 'WORKING',
          allocations: [
            {
              brandId: parsed.brandId,
              processId: parsed.processId,
              shiftType,
              isManualOverride: true,
            },
          ],
          isManualEdit: true,
          notes: `Assigned as backup coverage`,
          createdAt: now,
          updatedAt: now,
        });
      }

      revalidateAllRostersInSnapshot(db, 'Backup Resource Assigned');
      return {
        status: 'OK' as const,
        roster: db.rosters.find((r) => r.id === rosterId)!,
        conflicts: db.conflicts.filter((c) => c.rosterId === rosterId),
      };
    });

    if (result.status === 'NOT_FOUND') return jsonError(result.message, 404);
    return jsonOk({ roster: result.roster, conflicts: result.conflicts });
  } catch (err) {
    if (err instanceof Error && err.message.startsWith('PUBLISHED_LOCKED:')) {
      return jsonError(err.message.slice('PUBLISHED_LOCKED:'.length), 409);
    }
    if (err instanceof Error && err.message.startsWith('BACKUP_INELIGIBLE:')) {
      return jsonError(err.message.slice('BACKUP_INELIGIBLE:'.length), 409);
    }
    if (err instanceof Error && err.message.startsWith('WEEKLY_OFF_VIOLATION:')) {
      return jsonError(err.message.slice('WEEKLY_OFF_VIOLATION:'.length), 409);
    }
    return handleApiError(err);
  }
}
