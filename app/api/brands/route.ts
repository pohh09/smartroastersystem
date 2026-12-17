import { NextRequest } from 'next/server';
import { getFullSnapshot, mutateSnapshot } from '@/lib/db/repository';
import { revalidateAllRostersInSnapshot } from '@/lib/db/revalidate';
import { BrandInputSchema } from '@/lib/domain/schemas';
import { handleApiError, jsonError, jsonOk } from '@/lib/api/http';
import { requireManagerAuth } from '@/lib/api/managerAuth';
import { createId } from '@/lib/utils';

export const dynamic = 'force-dynamic';

export async function GET() {
  try {
    const { data } = await getFullSnapshot();
    return jsonOk({ brands: data.brands });
  } catch (err) {
    return handleApiError(err);
  }
}

export async function POST(req: NextRequest) {
  try {
    const authError = requireManagerAuth(req);
    if (authError) return authError;

    const body = await req.json();
    const parsed = BrandInputSchema.parse(body);
    const now = new Date().toISOString();

    const created = await mutateSnapshot((db) => {
      if (db.brands.some((b) => b.brandCode === parsed.brandCode)) {
        throw new Error(`Brand code ${parsed.brandCode} already exists`);
      }
      const brand = {
        id: createId('brd'),
        ...parsed,
        createdAt: now,
        updatedAt: now,
      };
      db.brands.push(brand);

      // Automatically provision a default Customer Support process + working rule so the brand is immediately schedulable
      const procId = createId('proc');
      db.processes.push({
        id: procId,
        processCode: `${brand.brandCode}-CS`,
        brandId: brand.id,
        name: 'Customer Support (CS)',
        shortCode: 'CS',
        category: 'CS',
        description: 'Default Customer Support process',
        status: 'ACTIVE',
        createdAt: now,
        updatedAt: now,
      });
      db.workingRules.push({
        id: `rule-${procId}`,
        brandId: brand.id,
        processId: procId,
        operatingPattern: brand.defaultOperatingPattern,
        minDailyStaffing: 1,
        daySpecificStaffing: {},
        shiftType: 'GENERAL',
        exclusiveShift: false,
        createdAt: now,
        updatedAt: now,
      });

      revalidateAllRostersInSnapshot(db, `Brand Created (${brand.name})`);
      return brand;
    });

    return jsonOk({ brand: created }, 201);
  } catch (err) {
    if (err instanceof Error && err.message.includes('already exists')) {
      return jsonError(err.message, 409);
    }
    return handleApiError(err);
  }
}
