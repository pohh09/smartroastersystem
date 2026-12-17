import { NextRequest } from 'next/server';
import { getFullSnapshot, saveGeneratedRoster } from '@/lib/db/repository';
import { getPreviousMonthEntriesForRoster } from '@/lib/db/revalidate';
import { GenerateRosterInputSchema } from '@/lib/domain/schemas';
import { generateMonthlyRoster } from '@/lib/scheduling/engine';
import { handleApiError, jsonOk } from '@/lib/api/http';
import { requireManagerAuth } from '@/lib/api/managerAuth';
import { createId, MONTH_NAMES } from '@/lib/utils';

export async function POST(req: NextRequest) {
  try {
    const authError = requireManagerAuth(req);
    if (authError) return authError;

    const body = await req.json();
    const parsed = GenerateRosterInputSchema.parse(body);
    const { data } = await getFullSnapshot();

    const sameMonthRosters = data.rosters.filter(
      (r) => r.month === parsed.month && r.year === parsed.year
    );
    const existingDraft = sameMonthRosters.find(
      (r) => r.status !== 'PUBLISHED' && r.status !== 'NEEDS_REVISION'
    );
    const publishedSource = sameMonthRosters
      .filter((r) => r.status === 'PUBLISHED' || r.status === 'NEEDS_REVISION')
      .sort((a, b) => (b.version ?? 1) - (a.version ?? 1))[0];

    const maxVersion = Math.max(0, ...sameMonthRosters.map((r) => r.version ?? 1));
    const version = existingDraft
      ? existingDraft.version ?? Math.max(1, maxVersion)
      : maxVersion + 1;
    const rosterId = existingDraft?.id ?? createId('ROST');
    const sourceRoster = existingDraft ?? publishedSource;
    const existingEntries = sourceRoster
      ? data.rosterEntries.filter((e) => e.rosterId === sourceRoster.id)
      : [];
    const defaultTitle =
      publishedSource && !existingDraft
        ? `${MONTH_NAMES[parsed.month - 1]} ${parsed.year} Master Roster (Draft v${version})`
        : parsed.title;

    const previousMonthEntries = getPreviousMonthEntriesForRoster(
      data.rosters,
      data.rosterEntries,
      parsed.month,
      parsed.year
    );

    const generated = generateMonthlyRoster({
      month: parsed.month,
      year: parsed.year,
      version,
      title: parsed.title ?? defaultTitle,
      rosterId,
      employees: data.employees,
      brands: data.brands,
      processes: data.processes,
      workingRules: data.workingRules,
      assignments: data.assignments,
      publicHolidays: data.publicHolidays,
      leaveRequests: data.leaveRequests,
      settings: data.settings,
      existingEntries,
      preserveManualEdits: parsed.preserveManualEdits,
      previousMonthEntries,
    });

    await saveGeneratedRoster(generated.roster, generated.entries, generated.conflicts);

    return jsonOk(
      {
        roster: generated.roster,
        entriesCount: generated.entries.length,
        conflictsCount: generated.conflicts.length,
        isValid: generated.roster.summary.criticalConflicts === 0,
      },
      201
    );
  } catch (err) {
    return handleApiError(err);
  }
}
