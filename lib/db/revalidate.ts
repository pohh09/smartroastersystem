import type { Roster, RosterDatabaseSnapshot, RosterEntry } from '@/lib/domain/types';
import { backfillMissingRosterEntries } from '@/lib/scheduling/reconcile';
import { validateRoster } from '@/lib/scheduling/validator';
import { getPreviousMonthYear } from '@/lib/utils';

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
