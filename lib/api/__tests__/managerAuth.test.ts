import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { NextRequest } from 'next/server';
import type { RosterDatabaseSnapshot } from '@/lib/domain/types';
import { buildInitialSeedData } from '@/lib/db/seedData';
import { createManagerSessionToken, MANAGER_SESSION_COOKIE } from '@/lib/api/managerAuth';

let memDb: RosterDatabaseSnapshot;

vi.mock('@/lib/db/repository', () => ({
  getFullSnapshot: vi.fn(async () => ({ mode: 'local' as const, data: memDb })),
  mutateSnapshot: vi.fn(async (mutator: (db: RosterDatabaseSnapshot) => unknown) => {
    const clone = structuredClone(memDb);
    const res = await mutator(clone);
    memDb = clone;
    return res;
  }),
  saveGeneratedRoster: vi.fn(async () => {}),
}));

import { POST as loginHandler } from '@/app/api/auth/login/route';
import { POST as logoutHandler } from '@/app/api/auth/logout/route';
import { GET as sessionHandler } from '@/app/api/auth/session/route';
import { POST as createEmployee } from '@/app/api/employees/route';
import { PATCH as patchEmployee } from '@/app/api/employees/[id]/route';
import { POST as createBrand } from '@/app/api/brands/route';
import { POST as createProcess } from '@/app/api/processes/route';
import { POST as createPod } from '@/app/api/pods/route';
import { POST as createAssignment } from '@/app/api/assignments/route';
import { POST as createHoliday } from '@/app/api/holidays/route';
import { POST as createLeave } from '@/app/api/leaves/route';
import { POST as generateRoster } from '@/app/api/rosters/generate/route';
import { PATCH as patchEntry } from '@/app/api/rosters/[id]/entries/route';
import { POST as validateRosterApi } from '@/app/api/rosters/[id]/validate/route';
import { POST as repairRoster } from '@/app/api/rosters/[id]/repair/route';
import { POST as publishRoster } from '@/app/api/rosters/[id]/publish/route';
import { POST as assignBackup } from '@/app/api/rosters/[id]/backup/route';
import { PATCH as patchConflict } from '@/app/api/conflicts/[id]/route';
import { POST as runScenarioApi } from '@/app/api/scenarios/change-management/route';
import { PATCH as patchSettings } from '@/app/api/settings/route';

describe('Manager API authentication and write endpoint protection', () => {
  const ORIGINAL_KEY = process.env.MANAGER_ACCESS_KEY;

  beforeEach(() => {
    memDb = buildInitialSeedData();
    process.env.MANAGER_ACCESS_KEY = 'audit-manager-secret-2026';
  });

  afterEach(() => {
    if (ORIGINAL_KEY === undefined) {
      delete process.env.MANAGER_ACCESS_KEY;
    } else {
      process.env.MANAGER_ACCESS_KEY = ORIGINAL_KEY;
    }
  });

  it('fails closed with 503 when MANAGER_ACCESS_KEY is unset on the server', async () => {
    delete process.env.MANAGER_ACCESS_KEY;

    const req = new NextRequest('http://localhost/api/employees', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ fullName: 'Blocked User' }),
    });
    const res = await createEmployee(req);
    expect(res.status).toBe(503);
  });

  it('rejects unauthenticated or forged requests with 401 across all protected write endpoints', async () => {
    const forgedCookie = `fake.tamperedsignature`;
    const makeUnauth = (url: string, method: 'POST' | 'PATCH' | 'DELETE', body = {}) =>
      new NextRequest(url, {
        method,
        headers: {
          'Content-Type': 'application/json',
          cookie: `${MANAGER_SESSION_COOKIE}=${forgedCookie}`,
        },
        body: method === 'DELETE' ? undefined : JSON.stringify(body),
      });

    const responses = await Promise.all([
      createEmployee(makeUnauth('http://localhost/api/employees', 'POST', {})),
      patchEmployee(makeUnauth('http://localhost/api/employees/emp-001', 'PATCH', {}), {
        params: Promise.resolve({ id: 'emp-001' }),
      }),
      createBrand(makeUnauth('http://localhost/api/brands', 'POST', {})),
      createProcess(makeUnauth('http://localhost/api/processes', 'POST', {})),
      createPod(makeUnauth('http://localhost/api/pods', 'POST', {})),
      createAssignment(makeUnauth('http://localhost/api/assignments', 'POST', {})),
      createHoliday(makeUnauth('http://localhost/api/holidays', 'POST', {})),
      createLeave(makeUnauth('http://localhost/api/leaves', 'POST', {})),
      generateRoster(makeUnauth('http://localhost/api/rosters/generate', 'POST', {})),
      patchEntry(makeUnauth('http://localhost/api/rosters/rost-2026-12/entries', 'PATCH', {}), {
        params: Promise.resolve({ id: 'rost-2026-12' }),
      }),
      validateRosterApi(makeUnauth('http://localhost/api/rosters/rost-2026-12/validate', 'POST'), {
        params: Promise.resolve({ id: 'rost-2026-12' }),
      }),
      repairRoster(makeUnauth('http://localhost/api/rosters/rost-2026-12/repair', 'POST', {}), {
        params: Promise.resolve({ id: 'rost-2026-12' }),
      }),
      publishRoster(makeUnauth('http://localhost/api/rosters/rost-2026-12/publish', 'POST'), {
        params: Promise.resolve({ id: 'rost-2026-12' }),
      }),
      assignBackup(makeUnauth('http://localhost/api/rosters/rost-2026-12/backup', 'POST', {}), {
        params: Promise.resolve({ id: 'rost-2026-12' }),
      }),
      patchConflict(makeUnauth('http://localhost/api/conflicts/c1', 'PATCH', {}), {
        params: Promise.resolve({ id: 'c1' }),
      }),
      runScenarioApi(makeUnauth('http://localhost/api/scenarios/change-management', 'POST', {})),
      patchSettings(makeUnauth('http://localhost/api/settings', 'PATCH', {})),
    ]);

    for (const res of responses) {
      expect(res.status).toBe(401);
    }
  });

  it('signs in with MANAGER_ACCESS_KEY cookie, authorizes protected writes, and clears cookie on logout', async () => {
    const badLogin = await loginHandler(
      new NextRequest('http://localhost/api/auth/login', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ accessKey: 'wrong-key' }),
      })
    );
    expect(badLogin.status).toBe(401);

    const goodLogin = await loginHandler(
      new NextRequest('http://localhost/api/auth/login', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ accessKey: 'audit-manager-secret-2026', managerName: 'Ananya Sharma' }),
      })
    );
    expect(goodLogin.status).toBe(200);
    const cookieValue = goodLogin.cookies.get(MANAGER_SESSION_COOKIE)?.value;
    expect(cookieValue).toBeTruthy();

    const sessionRes = await sessionHandler(
      new NextRequest('http://localhost/api/auth/session', {
        headers: { cookie: `${MANAGER_SESSION_COOKIE}=${cookieValue}` },
      })
    );
    const sessionJson = await sessionRes.json();
    expect(sessionJson).toEqual({
      authConfigured: true,
      authenticated: true,
      managerName: 'Ananya Sharma',
    });

    const token = createManagerSessionToken('Ananya Sharma')!;
    const authedSettings = await patchSettings(
      new NextRequest('http://localhost/api/settings', {
        method: 'PATCH',
        headers: {
          'Content-Type': 'application/json',
          cookie: `${MANAGER_SESSION_COOKIE}=${token}`,
        },
        body: JSON.stringify({ companyName: 'RosterFlow Verified Ops' }),
      })
    );
    expect(authedSettings.status).toBe(200);

    const logoutRes = await logoutHandler();
    expect(logoutRes.cookies.get(MANAGER_SESSION_COOKIE)?.value).toBe('');
  });
});
