import { NextRequest } from 'next/server';
import { getFullSnapshot, saveGeneratedRoster } from '@/lib/db/repository';
import { getPreviousMonthEntriesForRoster } from '@/lib/db/revalidate';
import { GenerateRosterInputSchema } from '@/lib/domain/schemas';
import { generateMonthlyRoster } from '@/lib/scheduling/engine';
import { handleApiError, jsonOk } from '@/lib/api/http';

export async function POST(req: NextRequest) {
  try {
    const body = await req.json();
    const parsed = GenerateRosterInputSchema.parse(body);
    const { data } = await getFullSnapshot();

    const existing = data.rosters.find(
      (r) => r.month === parsed.month && r.year === parsed.year
    );
    const existingEntries = existing
      ? data.rosterEntries.filter((e) => e.rosterId === existing.id)
      : [];
    const previousMonthEntries = getPreviousMonthEntriesForRoster(
      data.rosters,
      data.rosterEntries,
      parsed.month,
      parsed.year
    );

    const generated = generateMonthlyRoster({
      month: parsed.month,
      year: parsed.year,
      title: parsed.title,
      rosterId: existing?.id,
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
