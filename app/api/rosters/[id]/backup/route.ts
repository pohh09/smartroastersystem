import { NextRequest } from 'next/server';
import { z } from 'zod';
import { getFullSnapshot, mutateSnapshot } from '@/lib/db/repository';
import { revalidateAllRostersInSnapshot } from '@/lib/db/revalidate';
import { findBackupCandidates } from '@/lib/scheduling/backup';
import { handleApiError, jsonError, jsonOk } from '@/lib/api/http';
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

    const rosterEntries = data.rosterEntries.filter((e) => e.rosterId === rosterId);
    const candidates = findBackupCandidates({
      date,
      brand,
      process,
      employees: data.employees,
      assignments: data.assignments,
      rosterEntries,
      leaveRequests: data.leaveRequests,
      workingRules: data.workingRules,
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
    const { id: rosterId } = await context.params;
    const body = await req.json();
    const parsed = AssignBackupSchema.parse(body);
    const now = new Date().toISOString();

    const result = await mutateSnapshot((db) => {
      const roster = db.rosters.find((r) => r.id === rosterId);
      if (!roster) return null;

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

      if (parsed.conflictId) {
        db.conflicts = db.conflicts.map((c) =>
          c.id === parsed.conflictId
            ? {
                ...c,
                status: 'RESOLVED' as const,
                resolvedAt: now,
                resolvedBy: 'Operations Manager',
                resolutionNote: `Backup assigned: ${parsed.employeeId}`,
              }
            : c
        );
      }

      revalidateAllRostersInSnapshot(db, 'Backup Resource Assigned');
      return {
        roster: db.rosters.find((r) => r.id === rosterId)!,
        conflicts: db.conflicts.filter((c) => c.rosterId === rosterId),
      };
    });

    if (!result) return jsonError('Roster not found', 404);
    return jsonOk(result);
  } catch (err) {
    return handleApiError(err);
  }
}
