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
import { requireManagerAuth } from '@/lib/api/managerAuth';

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
    const authError = requireManagerAuth(req);
    if (authError) return authError;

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

      const restorePoint = db.settings.scenarioRestorePoint ?? {
        employeeAvailability: {},
        originalEntries: [],
        addedEntryIds: [],
      };

      const recordAvailabilityBaseline = (empId: string) => {
        const idx = db.employees.findIndex((e) => e.id === empId);
        if (idx === -1) return -1;
        if (!restorePoint.employeeAvailability[empId]) {
          restorePoint.employeeAvailability[empId] = structuredClone(
            db.employees[idx].availability
          );
        }
        return idx;
      };

      const applyRepairForDate = () => {
        if (!targetRoster) {
          db.settings = { ...db.settings, scenarioRestorePoint: restorePoint };
          return { changes: [], unfilled: [], skippedLockedPublished: true };
        }
        const prevMonthEntries = getPreviousMonthEntriesForRoster(
          db.rosters,
          db.rosterEntries,
          targetRoster.month,
          targetRoster.year
        );
        const rosterEntries = db.rosterEntries.filter((e) => e.rosterId === targetRoster.id);
        const beforeById = new Map(rosterEntries.map((e) => [e.id, structuredClone(e)]));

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
          resetNonManualOnDates: false,
        });

        for (const afterEntry of repaired.updatedEntries) {
          const beforeEntry = beforeById.get(afterEntry.id);
          if (!beforeEntry) {
            if (!restorePoint.addedEntryIds.includes(afterEntry.id)) {
              restorePoint.addedEntryIds.push(afterEntry.id);
            }
          } else if (
            JSON.stringify(beforeEntry) !== JSON.stringify(afterEntry) &&
            !restorePoint.addedEntryIds.includes(beforeEntry.id) &&
            !restorePoint.originalEntries.some((oe) => oe.id === beforeEntry.id)
          ) {
            restorePoint.originalEntries.push(beforeEntry);
          }
        }

        db.settings = { ...db.settings, scenarioRestorePoint: restorePoint };
        db.rosterEntries = [
          ...db.rosterEntries.filter((e) => e.rosterId !== targetRoster.id),
          ...repaired.updatedEntries,
        ];
        return repaired;
      };

      if (scenario === 'SINGLE_RESOURCE_UNAVAILABLE') {
        const empIdx = recordAvailabilityBaseline('emp-002');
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
        const repairSummary = applyRepairForDate();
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
        const empIdx = recordAvailabilityBaseline('emp-014');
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
        const repairSummary = applyRepairForDate();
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

      const saved = db.settings.scenarioRestorePoint;
      let restoredEmployeesCount = 0;
      let restoredEntriesCount = 0;

      if (saved) {
        for (const [empId, originalAvail] of Object.entries(saved.employeeAvailability)) {
          const idx = db.employees.findIndex((e) => e.id === empId);
          if (idx !== -1) {
            db.employees[idx] = {
              ...db.employees[idx],
              availability: structuredClone(originalAvail),
              updatedAt: now,
            };
            restoredEmployeesCount++;
          }
        }

        const addedSet = new Set(saved.addedEntryIds);
        const origById = new Map(saved.originalEntries.map((e) => [e.id, structuredClone(e)]));
        const seenOrigIds = new Set<string>();

        db.rosterEntries = db.rosterEntries
          .filter((entry) => !addedSet.has(entry.id))
          .map((entry) => {
            const orig = origById.get(entry.id);
            if (!orig) return entry;
            seenOrigIds.add(orig.id);
            restoredEntriesCount++;
            return orig;
          });

        for (const orig of origById.values()) {
          if (!seenOrigIds.has(orig.id) && db.rosters.some((r) => r.id === orig.rosterId)) {
            db.rosterEntries.push(orig);
            restoredEntriesCount++;
          }
        }

        const nextSettings = { ...db.settings };
        delete nextSettings.scenarioRestorePoint;
        db.settings = nextSettings;
        revalidateAllRostersInSnapshot(db, 'Scenario Employees Restored');
      }

      return {
        message:
          saved
            ? `Restored exact pre-scenario availability (${restoredEmployeesCount} employee(s)) and ${restoredEntriesCount} roster entry record(s) without affecting unrelated records.`
            : 'No active scenario changes to restore.',
        conflictsTriggered: 0,
      };
    });

    return jsonOk(result);
  } catch (err) {
    return handleApiError(err);
  }
}
