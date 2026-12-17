import { NextRequest } from 'next/server';
import { mutateSnapshot } from '@/lib/db/repository';
import {
  getPreviousMonthEntriesForRoster,
  revalidateAllRostersInSnapshot,
} from '@/lib/db/revalidate';
import { UpdateRosterEntryInputSchema } from '@/lib/domain/schemas';
import { isOperatingDay } from '@/lib/scheduling/calendar';
import {
  hasShiftOverlapConflict,
  isEmployeeOnApprovedLeave,
  isEmployeeUnavailable,
  wouldBreakWeeklyOffRule,
} from '@/lib/scheduling/validator';
import { handleApiError, jsonError, jsonOk } from '@/lib/api/http';
import { requireManagerAuth } from '@/lib/api/managerAuth';

export async function PATCH(
  req: NextRequest,
  context: { params: Promise<{ id: string }> }
) {
  try {
    const authError = requireManagerAuth(req);
    if (authError) return authError;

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
        const employee = db.employees.find((e) => e.id === current.employeeId);
        if (!employee) {
          throw new Error('NOT_FOUND:Employee not found.');
        }

        const approvedLeave = isEmployeeOnApprovedLeave(
          employee.id,
          current.date,
          db.leaveRequests
        );
        if (approvedLeave) {
          throw new Error(
            `HARD_CONSTRAINT:Cannot assign WORKING on ${current.date}: ${employee.fullName} has approved ${approvedLeave.leaveType} leave.`
          );
        }

        const unavail = isEmployeeUnavailable(employee, current.date);
        if (unavail.unavailable) {
          throw new Error(
            `HARD_CONSTRAINT:Cannot assign WORKING on ${current.date}: ${unavail.reason || `${employee.fullName} is unavailable`}.`
          );
        }

        const rulesByProcessId = new Map(db.workingRules.map((r) => [r.processId, r]));
        for (const alloc of parsed.allocations) {
          const brand = db.brands.find((b) => b.id === alloc.brandId);
          const proc = db.processes.find((p) => p.id === alloc.processId);
          if (!brand || !proc) {
            throw new Error('NOT_FOUND:Selected brand or process was not found.');
          }
          if (brand.status !== 'ACTIVE' || proc.status !== 'ACTIVE') {
            throw new Error(
              `HARD_CONSTRAINT:Cannot schedule inactive brand or process (${brand.name} · ${proc.shortCode}).`
            );
          }
          if (proc.brandId !== brand.id) {
            throw new Error('BAD_REQUEST:Selected process does not belong to the selected brand.');
          }
          const rule = rulesByProcessId.get(proc.id);
          if (rule && !isOperatingDay(current.date, rule.operatingPattern, db.publicHolidays)) {
            throw new Error(
              `HARD_CONSTRAINT:Cannot schedule ${brand.name} (${proc.shortCode}) on ${current.date}: process is closed on this date.`
            );
          }
        }

        const shiftCheck = hasShiftOverlapConflict(
          parsed.allocations,
          employee,
          rulesByProcessId
        );
        if (shiftCheck.conflict) {
          throw new Error(
            `HARD_CONSTRAINT:${shiftCheck.reason || 'Incompatible shift or daily brand capacity limit exceeded.'}`
          );
        }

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
    if (err instanceof Error && err.message.startsWith('NOT_FOUND:')) {
      return jsonError(err.message.slice('NOT_FOUND:'.length), 404);
    }
    if (err instanceof Error && err.message.startsWith('BAD_REQUEST:')) {
      return jsonError(err.message.slice('BAD_REQUEST:'.length), 400);
    }
    if (err instanceof Error && err.message.startsWith('HARD_CONSTRAINT:')) {
      return jsonError(err.message.slice('HARD_CONSTRAINT:'.length), 409);
    }
    if (err instanceof Error && err.message.startsWith('PUBLISHED_LOCKED:')) {
      return jsonError(err.message.slice('PUBLISHED_LOCKED:'.length), 409);
    }
    if (err instanceof Error && err.message.startsWith('WEEKLY_OFF_VIOLATION:')) {
      return jsonError(err.message.slice('WEEKLY_OFF_VIOLATION:'.length), 409);
    }
    return handleApiError(err);
  }
}
