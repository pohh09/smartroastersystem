import { NextRequest } from 'next/server';
import { z } from 'zod';
import { mutateSnapshot } from '@/lib/db/repository';
import { revalidateAllRostersInSnapshot } from '@/lib/db/revalidate';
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

    const result = await mutateSnapshot((db) => {
      if (scenario === 'SINGLE_RESOURCE_UNAVAILABLE') {
        // Brand A: Aurelia Skincare (brd-001) sole dedicated employee emp-002 (Aarav Nair)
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
        revalidateAllRostersInSnapshot(
          db,
          `Change Scenario: Aarav Nair (Aurelia Skincare) unavailable on ${date}`
        );
        const conflicts = db.conflicts.filter(
          (c) => c.date === date && c.brandId === 'brd-001' && c.status === 'OPEN'
        );
        return {
          message: `Aarav Nair (sole dedicated employee for Aurelia Skincare) marked unavailable on ${date}. Detected ${conflicts.length} critical coverage gap(s) across CS, ACC, and NDR.`,
          conflictsTriggered: conflicts.length,
        };
      }

      if (scenario === 'MULTI_RESOURCE_UNAVAILABLE') {
        // Multi-resource brand: Veloce Athletics (brd-013) -> emp-014 becomes unavailable, emp-013 & emp-015 maintain coverage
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
        // Reallocate remaining eligible team members on brd-013 for that date if needed
        const roster = db.rosters[0];
        if (roster) {
          // Mark emp-014 UNAVAILABLE on that date and ensure remaining Veloce Athletics staff cover
          const e14Idx = db.rosterEntries.findIndex(
            (e) => e.rosterId === roster.id && e.employeeId === 'emp-014' && e.date === date
          );
          if (e14Idx !== -1) {
            db.rosterEntries[e14Idx] = {
              ...db.rosterEntries[e14Idx],
              status: 'UNAVAILABLE',
              allocations: [],
              notes: 'Unplanned unavailability — Multi-Resource Scenario',
              updatedAt: now,
            };
          }
          const e15Idx = db.rosterEntries.findIndex(
            (e) => e.rosterId === roster.id && e.employeeId === 'emp-015' && e.date === date
          );
          if (e15Idx !== -1) {
            const cur = db.rosterEntries[e15Idx];
            const allocs = cur.status === 'WORKING' ? [...cur.allocations] : [];
            if (!allocs.some((a) => a.brandId === 'brd-013' && a.processId === 'proc-013-ndr')) {
              allocs.push({
                brandId: 'brd-013',
                processId: 'proc-013-ndr',
                shiftType: 'GENERAL',
              });
            }
            db.rosterEntries[e15Idx] = {
              ...cur,
              status: 'WORKING',
              allocations: allocs,
              updatedAt: now,
            };
          }
        }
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
          message: `Devansh Mehta marked unavailable on ${date}. Remaining Veloce Athletics team members (Pooja Deshpande & Riya Chatterjee) maintained coverage — ${brdConflicts.length} critical brand gaps.`,
          conflictsTriggered: brdConflicts.length,
        };
      }

      // Restore scenario employees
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
      revalidateAllRostersInSnapshot(db, 'Scenario Employees Restored');
      return {
        message: 'Restored availability for Aarav Nair and Devansh Mehta and revalidated rosters.',
        conflictsTriggered: 0,
      };
    });

    return jsonOk(result);
  } catch (err) {
    return handleApiError(err);
  }
}
