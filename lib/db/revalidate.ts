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
    // Preserve published roster history completely untouched
    if (roster.status === 'PUBLISHED') {
      return roster;
    }

    const existingEntries = db.rosterEntries.filter((e) => e.rosterId === roster.id);
    const { entries, addedCount } = backfillMissingRosterEntries({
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

    if (addedCount > 0) {
      db.rosterEntries = [
        ...db.rosterEntries.filter((e) => e.rosterId !== roster.id),
        ...entries,
      ];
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

    // Preserve any manually resolved conflicts that still match the same type+date+brand+process+employee key
    const existingResolved = db.conflicts.filter(
      (c) => c.rosterId === roster.id && c.status === 'RESOLVED'
    );
    const resolvedKeys = new Set(
      existingResolved.map(
        (c) => `${c.type}:${c.date}:${c.brandId ?? ''}:${c.processId ?? ''}:${c.employeeId ?? ''}`
      )
    );

    const mergedConflicts = validation.conflicts.map((c) => {
      const key = `${c.type}:${c.date}:${c.brandId ?? ''}:${c.processId ?? ''}:${c.employeeId ?? ''}`;
      if (resolvedKeys.has(key)) {
        const prev = existingResolved.find(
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

    const openCritical = mergedConflicts.filter(
      (c) => c.status === 'OPEN' && c.severity === 'CRITICAL'
    ).length;
    const openWarning = mergedConflicts.filter(
      (c) => c.status === 'OPEN' && c.severity === 'WARNING'
    ).length;

    const nextStatus = openCritical > 0 ? 'CONFLICTED' : 'VALIDATED';
    const backfillNote = addedCount > 0 ? ` Backfilled ${addedCount} unassigned/constraint entries.` : '';

    return {
      ...roster,
      status: nextStatus,
      summary: {
        ...validation.summary,
        criticalConflicts: openCritical,
        warningConflicts: openWarning,
      },
      auditLog: [
        ...roster.auditLog.slice(-19),
        {
          timestamp: now,
          action: 'REVALIDATED',
          actor,
          details: `Revalidated constraints: ${openCritical} critical, ${openWarning} warnings, ${validation.summary.coveragePercentage}% coverage.${backfillNote}`,
        },
      ],
      updatedAt: now,
    };
  });
}
