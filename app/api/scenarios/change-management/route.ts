import { NextRequest } from 'next/server';
import { z } from 'zod';
import { mutateSnapshot } from '@/lib/db/repository';
import {
  getPreviousMonthEntriesForRoster,
  revalidateAllRostersInSnapshot,
} from '@/lib/db/revalidate';
import { parseDateISO } from '@/lib/utils';
import { repairAffectedDates } from '@/lib/scheduling/repair';
import { handleApiError, jsonOk } from '@/lib/api/http';

const ScenarioSchema = z.object({
  scenario: z.enum([
    'SINGLE_RESOURCE_UNAVAILABLE',
    'MULTI_RESOURCE_UNAVAILABLE',
    'RESTORE_SCENARIO_EMPLOYEES',
  ]),
  date: z.string().regex(/^\d{4}-\d{2}-\d{2}$/).default('2026-12-17'),
});

export async function POST(req: NextRequest) {
  try {
    const body = await req.json();
    const { scenario, date } = ScenarioSchema.parse(body);
    const now = new Date().toISOString();
    const { month: targetMonth, year: targetYear } = parseDateISO(date);

    const result = await mutateSnapshot((db) => {
      const targetRoster = db.rosters.find(
        (r) =>
          r.month === targetMonth &&
          r.year === targetYear &&
          r.status !== 'PUBLISHED' &&
          r.status !== 'NEEDS_REVISION'
      );

      const applyRepairForDate = (resetNonManualOnDates: boolean) => {
        if (!targetRoster) {
          return { changes: [], unfilled: [], skippedLockedPublished: true };
        }
        const prevMonthEntries = getPreviousMonthEntriesForRoster(
          db.rosters,
          db.rosterEntries,
          targetRoster.month,
          targetRoster.year
        );
        const rosterEntries = db.rosterEntries.filter((e) => e.rosterId === targetRoster.id);
        const repaired = repairAffectedDates({
          roster: targetRoster,
          entries: rosterEntries,
          dates: [date],
          employees: db.employees,
          brands: db.brands,
          processes: db.processes,
          workingRules: db.workingRules,
          assignments: db.assignments,
          publicHolidays: db.publicHolidays,
          leaveRequests: db.leaveRequests,
          settings: db.settings,
          previousMonthEntries: prevMonthEntries,
          resetNonManualOnDates,
        });
        db.rosterEntries = [
          ...db.rosterEntries.filter((e) => e.rosterId !== targetRoster.id),
          ...repaired.updatedEntries,
        ];
        return repaired;
      };

      if (scenario === 'SINGLE_RESOURCE_UNAVAILABLE') {
        const empIdx = db.employees.findIndex((e) => e.id === 'emp-002');
        if (empIdx !== -1) {
          db.employees[empIdx] = {
            ...db.employees[empIdx],
            availability: {
              ...db.employees[empIdx].availability,
              isAvailable: false,
              unavailableFrom: date,
              unavailableTo: date,
              reason: 'Sudden medical emergency (Single-Resource Brand Scenario)',
            },
            updatedAt: now,
          };
        }
        const repairSummary = applyRepairForDate(false);
        revalidateAllRostersInSnapshot(
          db,
          `Change Scenario: Aarav Nair (Aurelia Skincare) unavailable on ${date}`
        );
        const conflicts = db.conflicts.filter(
          (c) =>
            c.date === date &&
            c.brandId === 'brd-001' &&
            c.severity === 'CRITICAL' &&
            c.status === 'OPEN'
        );
        return {
          message: `Aarav Nair (Aurelia Skincare) marked unavailable on ${date}. Engine repair made ${repairSummary.changes.length} change(s); ${conflicts.length} critical gap(s) remain where no eligible relief exists.`,
          conflictsTriggered: conflicts.length,
          repairSummary,
        };
      }

      if (scenario === 'MULTI_RESOURCE_UNAVAILABLE') {
        const empIdx = db.employees.findIndex((e) => e.id === 'emp-014');
        if (empIdx !== -1) {
          db.employees[empIdx] = {
            ...db.employees[empIdx],
            availability: {
              ...db.employees[empIdx].availability,
              isAvailable: false,
              unavailableFrom: date,
              unavailableTo: date,
              reason: 'Unplanned personal emergency (Multi-Resource Brand Scenario)',
            },
            updatedAt: now,
          };
        }
        const repairSummary = applyRepairForDate(false);
        revalidateAllRostersInSnapshot(
          db,
          `Change Scenario: Devansh Mehta (Veloce Athletics) unavailable on ${date}`
        );
        const brdConflicts = db.conflicts.filter(
          (c) =>
            c.date === date &&
            c.brandId === 'brd-013' &&
            c.severity === 'CRITICAL' &&
            c.status === 'OPEN'
        );
        return {
          message:
            brdConflicts.length === 0
              ? `Devansh Mehta marked unavailable on ${date}. Repair updated ${repairSummary.changes.length} entries using engine eligibility rules — 0 critical gaps on Veloce Athletics.`
              : `Devansh Mehta marked unavailable on ${date}. Repair made ${repairSummary.changes.length} change(s), but ${brdConflicts.length} critical gap(s) remain on Veloce Athletics.`,
          conflictsTriggered: brdConflicts.length,
          repairSummary,
        };
      }

      for (const empId of ['emp-002', 'emp-014']) {
        const idx = db.employees.findIndex((e) => e.id === empId);
        if (idx !== -1) {
          db.employees[idx] = {
            ...db.employees[idx],
            availability: {
              ...db.employees[idx].availability,
              isAvailable: true,
              unavailableFrom: '',
              unavailableTo: '',
              reason: '',
            },
            updatedAt: now,
          };
        }
      }
      const repairSummary = applyRepairForDate(true);
      revalidateAllRostersInSnapshot(db, 'Scenario Employees Restored');
      return {
        message: `Restored availability and ${date} roster entries for Aarav Nair and Devansh Mehta.`,
        conflictsTriggered: 0,
        repairSummary,
      };
    });

    return jsonOk(result);
  } catch (err) {
    return handleApiError(err);
  }
}
