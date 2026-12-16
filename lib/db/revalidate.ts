import type { LeaveRequest, Roster, RosterDatabaseSnapshot, RosterEntry } from '@/lib/domain/types';
import { backfillMissingRosterEntries } from '@/lib/scheduling/reconcile';
import { validateRoster } from '@/lib/scheduling/validator';
import { countInclusiveDays, getPreviousMonthYear } from '@/lib/utils';

export function syncBrandResourceTypeInSnapshot(
  db: RosterDatabaseSnapshot,
  brandId: string,
  now = new Date().toISOString()
): void {
  const distinctPrimaryStaff = new Set(
    db.assignments
      .filter(
        (a) =>
          a.brandId === brandId &&
          a.status === 'ACTIVE' &&
          a.allocationType !== 'BACKUP'
      )
      .map((a) => a.employeeId)
  );
  const brandIdx = db.brands.findIndex((b) => b.id === brandId);
  if (brandIdx !== -1) {
    db.brands[brandIdx] = {
      ...db.brands[brandIdx],
      resourceType: distinctPrimaryStaff.size > 1 ? 'MULTI_RESOURCE' : 'SINGLE_RESOURCE',
      updatedAt: now,
    };
  }
}

export function reconcileCompOffBalance(
  db: RosterDatabaseSnapshot,
  prevLeave: LeaveRequest | null,
  nextLeave: LeaveRequest | null
): void {
  const prevDays =
    prevLeave && prevLeave.leaveType === 'COMP_OFF' && prevLeave.status === 'APPROVED'
      ? countInclusiveDays(prevLeave.startDate, prevLeave.endDate)
      : 0;
  const nextDays =
    nextLeave && nextLeave.leaveType === 'COMP_OFF' && nextLeave.status === 'APPROVED'
      ? countInclusiveDays(nextLeave.startDate, nextLeave.endDate)
      : 0;

  if (prevDays === 0 && nextDays === 0) return;

  const now = new Date().toISOString();
  if (prevLeave && nextLeave && prevLeave.employeeId === nextLeave.employeeId) {
    const delta = nextDays - prevDays;
    if (delta === 0) return;
    const empIdx = db.employees.findIndex((e) => e.id === nextLeave.employeeId);
    if (empIdx === -1) return;
    const available = db.employees[empIdx].compOffBalance ?? 0;
    if (delta > 0 && available < delta) {
      throw new Error(
        `COMP_OFF_INSUFFICIENT:Cannot approve comp-off: ${db.employees[empIdx].fullName} has ${available} comp-off day(s) remaining (${delta} additional day(s) required).`
      );
    }
    db.employees[empIdx] = {
      ...db.employees[empIdx],
      compOffBalance: Math.max(0, available - delta),
      updatedAt: now,
    };
    return;
  }

  if (prevDays > 0 && prevLeave) {
    const prevIdx = db.employees.findIndex((e) => e.id === prevLeave.employeeId);
    if (prevIdx !== -1) {
      db.employees[prevIdx] = {
        ...db.employees[prevIdx],
        compOffBalance: (db.employees[prevIdx].compOffBalance ?? 0) + prevDays,
        updatedAt: now,
      };
    }
  }

  if (nextDays > 0 && nextLeave) {
    const nextIdx = db.employees.findIndex((e) => e.id === nextLeave.employeeId);
    if (nextIdx === -1) {
      throw new Error('COMP_OFF_INSUFFICIENT:Target employee not found.');
    }
    const available = db.employees[nextIdx].compOffBalance ?? 0;
    if (available < nextDays) {
      throw new Error(
        `COMP_OFF_INSUFFICIENT:Cannot approve comp-off: ${db.employees[nextIdx].fullName} has ${available} comp-off day(s) remaining (${nextDays} day(s) requested).`
      );
    }
    db.employees[nextIdx] = {
      ...db.employees[nextIdx],
      compOffBalance: available - nextDays,
      updatedAt: now,
    };
  }
}

export function getPreviousMonthEntriesForRoster(
  rosters: Roster[],
  rosterEntries: RosterEntry[],
  month: number,
  year: number
): RosterEntry[] {
  const prev = getPreviousMonthYear(month, year);
  const candidates = rosters
    .filter((r) => r.month === prev.month && r.year === prev.year)
    .sort((a, b) => {
      if (a.status === 'PUBLISHED' && b.status !== 'PUBLISHED') return -1;
      if (b.status === 'PUBLISHED' && a.status !== 'PUBLISHED') return 1;
      return (b.generatedAt || '').localeCompare(a.generatedAt || '');
    });
  const prevRoster = candidates[0];
  if (!prevRoster) return [];
  return rosterEntries.filter((e) => e.rosterId === prevRoster.id);
}

export function revalidateAllRostersInSnapshot(
  db: RosterDatabaseSnapshot,
  actor = 'System Auto-Revalidation'
): void {
  const now = new Date().toISOString();

  db.rosters = db.rosters.map((roster) => {
    const isPublishedLike =
      roster.status === 'PUBLISHED' || roster.status === 'NEEDS_REVISION';

    const existingEntries = db.rosterEntries.filter((e) => e.rosterId === roster.id);
    let entries = existingEntries;
    let addedCount = 0;

    // Never backfill or mutate entries on a published roster; only revalidate existing entries for newly created gaps
    if (!isPublishedLike) {
      const backfilled = backfillMissingRosterEntries({
        roster,
        existingEntries,
        employees: db.employees,
        brands: db.brands,
        processes: db.processes,
        workingRules: db.workingRules,
        assignments: db.assignments,
        publicHolidays: db.publicHolidays,
        leaveRequests: db.leaveRequests,
      });
      entries = backfilled.entries;
      addedCount = backfilled.addedCount;

      if (addedCount > 0) {
        db.rosterEntries = [
          ...db.rosterEntries.filter((e) => e.rosterId !== roster.id),
          ...entries,
        ];
      }
    }

    const previousMonthEntries = getPreviousMonthEntriesForRoster(
      db.rosters,
      db.rosterEntries,
      roster.month,
      roster.year
    );

    const validation = validateRoster({
      rosterId: roster.id,
      month: roster.month,
      year: roster.year,
      entries,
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

    // Only WARNING acknowledgments persist across revalidation; CRITICAL conflicts stay OPEN until the underlying issue is fixed
    const existingAcknowledgedWarnings = db.conflicts.filter(
      (c) => c.rosterId === roster.id && c.severity === 'WARNING' && c.status === 'RESOLVED'
    );
    const acknowledgedKeys = new Set(
      existingAcknowledgedWarnings.map(
        (c) => `${c.type}:${c.date}:${c.brandId ?? ''}:${c.processId ?? ''}:${c.employeeId ?? ''}`
      )
    );

    const mergedConflicts = validation.conflicts.map((c) => {
      if (c.severity === 'CRITICAL') {
        return { ...c, status: 'OPEN' as const };
      }
      const key = `${c.type}:${c.date}:${c.brandId ?? ''}:${c.processId ?? ''}:${c.employeeId ?? ''}`;
      if (acknowledgedKeys.has(key)) {
        const prev = existingAcknowledgedWarnings.find(
          (r) =>
            `${r.type}:${r.date}:${r.brandId ?? ''}:${r.processId ?? ''}:${r.employeeId ?? ''}` ===
            key
        );
        return {
          ...c,
          status: 'RESOLVED' as const,
          resolvedAt: prev?.resolvedAt ?? now,
          resolvedBy: prev?.resolvedBy ?? actor,
          resolutionNote: prev?.resolutionNote,
        };
      }
      return c;
    });

    db.conflicts = [
      ...db.conflicts.filter((c) => c.rosterId !== roster.id),
      ...mergedConflicts,
    ];

    const detectedCritical = mergedConflicts.filter((c) => c.severity === 'CRITICAL').length;
    const openWarning = mergedConflicts.filter(
      (c) => c.status === 'OPEN' && c.severity === 'WARNING'
    ).length;

    if (isPublishedLike) {
      const nextPubStatus = detectedCritical > 0 ? 'NEEDS_REVISION' : 'PUBLISHED';
      const statusChanged = nextPubStatus !== roster.status;
      return {
        ...roster,
        status: nextPubStatus,
        summary: {
          ...validation.summary,
          criticalConflicts: detectedCritical,
          warningConflicts: openWarning,
        },
        auditLog: statusChanged
          ? [
              ...roster.auditLog.slice(-19),
              {
                timestamp: now,
                action: nextPubStatus === 'NEEDS_REVISION' ? 'NEEDS_REVISION' : 'REVALIDATED',
                actor,
                details:
                  nextPubStatus === 'NEEDS_REVISION'
                    ? `Published roster flagged as Needs Revision: ${detectedCritical} critical conflict(s) detected after data change.`
                    : 'All post-publish critical gaps cleared.',
              },
            ]
          : roster.auditLog,
        updatedAt: statusChanged ? now : roster.updatedAt,
      };
    }

    const nextStatus = detectedCritical > 0 ? 'CONFLICTED' : 'VALIDATED';
    const backfillNote = addedCount > 0 ? ` Backfilled ${addedCount} unassigned/constraint entries.` : '';

    return {
      ...roster,
      status: nextStatus,
      summary: {
        ...validation.summary,
        criticalConflicts: detectedCritical,
        warningConflicts: openWarning,
      },
      auditLog: [
        ...roster.auditLog.slice(-19),
        {
          timestamp: now,
          action: 'REVALIDATED',
          actor,
          details: `Revalidated constraints: ${detectedCritical} critical, ${openWarning} warnings, ${validation.summary.coveragePercentage}% coverage.${backfillNote}`,
        },
      ],
      updatedAt: now,
    };
  });
}
