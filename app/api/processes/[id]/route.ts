import { NextRequest } from 'next/server';
import { mutateSnapshot } from '@/lib/db/repository';
import { revalidateAllRostersInSnapshot } from '@/lib/db/revalidate';
import { ProcessInputSchema, WorkingRuleInputSchema } from '@/lib/domain/schemas';
import { handleApiError, jsonError, jsonOk } from '@/lib/api/http';
import { requireManagerAuth } from '@/lib/api/managerAuth';

export async function PATCH(
  req: NextRequest,
  context: { params: Promise<{ id: string }> }
) {
  try {
    const authError = requireManagerAuth(req);
    if (authError) return authError;

    const { id } = await context.params;
    const body = await req.json();
    const parsedProc = ProcessInputSchema.partial().parse(body);
    const parsedRule = WorkingRuleInputSchema.partial().parse(body.workingRule ?? body);
    const now = new Date().toISOString();

    const result = await mutateSnapshot((db) => {
      const idx = db.processes.findIndex((p) => p.id === id);
      if (idx === -1) return null;

      const current = db.processes[idx];
      const nextProc = {
        ...current,
        name: parsedProc.name ?? current.name,
        shortCode: parsedProc.shortCode ? parsedProc.shortCode.toUpperCase() : current.shortCode,
        category: parsedProc.category ?? current.category,
        description: parsedProc.description ?? current.description,
        status: parsedProc.status ?? current.status,
        updatedAt: now,
      };
      db.processes[idx] = nextProc;

      const ruleIdx = db.workingRules.findIndex((r) => r.processId === id);
      if (ruleIdx !== -1) {
        const curRule = db.workingRules[ruleIdx];
        db.workingRules[ruleIdx] = {
          ...curRule,
          operatingPattern: parsedRule.operatingPattern ?? curRule.operatingPattern,
          minDailyStaffing: parsedRule.minDailyStaffing ?? curRule.minDailyStaffing,
          daySpecificStaffing: parsedRule.daySpecificStaffing
            ? (parsedRule.daySpecificStaffing as typeof curRule.daySpecificStaffing)
            : curRule.daySpecificStaffing,
          shiftType: parsedRule.shiftType ?? curRule.shiftType,
          exclusiveShift: parsedRule.exclusiveShift ?? curRule.exclusiveShift,
          notes: parsedRule.notes ?? curRule.notes,
          updatedAt: now,
        };
      }

      revalidateAllRostersInSnapshot(db, `Process Updated (${nextProc.name})`);
      return {
        process: nextProc,
        workingRule: db.workingRules.find((r) => r.processId === id) ?? null,
      };
    });

    if (!result) return jsonError('Process not found', 404);
    return jsonOk(result);
  } catch (err) {
    return handleApiError(err);
  }
}

export async function DELETE(
  req: NextRequest,
  context: { params: Promise<{ id: string }> }
) {
  try {
    const authError = requireManagerAuth(req);
    if (authError) return authError;

    const { id } = await context.params;
    const now = new Date().toISOString();

    const updated = await mutateSnapshot((db) => {
      const idx = db.processes.findIndex((p) => p.id === id);
      if (idx === -1) return null;
      db.processes[idx] = { ...db.processes[idx], status: 'INACTIVE', updatedAt: now };
      revalidateAllRostersInSnapshot(db, `Process Deactivated (${db.processes[idx].name})`);
      return db.processes[idx];
    });

    if (!updated) return jsonError('Process not found', 404);
    return jsonOk({ process: updated });
  } catch (err) {
    return handleApiError(err);
  }
}
