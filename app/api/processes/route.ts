import { NextRequest } from 'next/server';
import { getFullSnapshot, mutateSnapshot } from '@/lib/db/repository';
import { revalidateAllRostersInSnapshot } from '@/lib/db/revalidate';
import { ProcessInputSchema } from '@/lib/domain/schemas';
import { handleApiError, jsonError, jsonOk } from '@/lib/api/http';
import { requireManagerAuth } from '@/lib/api/managerAuth';
import { createId } from '@/lib/utils';

export const dynamic = 'force-dynamic';

export async function GET() {
  try {
    const { data } = await getFullSnapshot();
    return jsonOk({ processes: data.processes, workingRules: data.workingRules });
  } catch (err) {
    return handleApiError(err);
  }
}

export async function POST(req: NextRequest) {
  try {
    const authError = requireManagerAuth(req);
    if (authError) return authError;

    const body = await req.json();
    const parsed = ProcessInputSchema.parse(body);
    const now = new Date().toISOString();

    const result = await mutateSnapshot((db) => {
      const brand = db.brands.find((b) => b.id === parsed.brandId);
      if (!brand) throw new Error('NOT_FOUND:Target brand not found');

      if (
        db.processes.some(
          (p) => p.brandId === parsed.brandId && p.processCode === parsed.processCode
        )
      ) {
        throw new Error(`Process code ${parsed.processCode} already exists for this brand`);
      }

      const procId = createId('proc');
      const process = {
        id: procId,
        processCode: parsed.processCode,
        brandId: parsed.brandId,
        name: parsed.name,
        shortCode: parsed.shortCode.toUpperCase(),
        category: parsed.category,
        description: parsed.description,
        status: parsed.status,
        createdAt: now,
        updatedAt: now,
      };
      const workingRule = {
        id: `rule-${procId}`,
        brandId: parsed.brandId,
        processId: procId,
        operatingPattern: parsed.operatingPattern ?? brand.defaultOperatingPattern,
        minDailyStaffing: parsed.minDailyStaffing ?? 1,
        daySpecificStaffing: {},
        shiftType: parsed.shiftType ?? ('GENERAL' as const),
        exclusiveShift: parsed.exclusiveShift ?? false,
        createdAt: now,
        updatedAt: now,
      };

      db.processes.push(process);
      db.workingRules.push(workingRule);
      revalidateAllRostersInSnapshot(db, `Process Created (${process.name})`);
      return { process, workingRule };
    });

    return jsonOk(result, 201);
  } catch (err) {
    if (err instanceof Error && err.message.startsWith('NOT_FOUND:')) {
      return jsonError(err.message.slice('NOT_FOUND:'.length), 404);
    }
    if (err instanceof Error && err.message.includes('already exists')) {
      return jsonError(err.message, 409);
    }
    return handleApiError(err);
  }
}
