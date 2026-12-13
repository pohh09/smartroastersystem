import { NextRequest } from 'next/server';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

const { resetToSeedDataMock } = vi.hoisted(() => ({
  resetToSeedDataMock: vi.fn(),
}));

vi.mock('@/lib/db/repository', () => ({
  resetToSeedData: resetToSeedDataMock,
}));

import { isAdminSeedEnabled, verifyAdminSeedRequest } from '@/lib/api/adminAuth';
import { POST as seedPost } from '@/app/api/seed/route';

describe('Admin seed protection and POST /api/seed authorization', () => {
  const originalSecret = process.env.ADMIN_SEED_SECRET;

  beforeEach(() => {
    resetToSeedDataMock.mockReset();
    resetToSeedDataMock.mockResolvedValue({ mode: 'mongodb' });
  });

  afterEach(() => {
    if (originalSecret === undefined) {
      delete process.env.ADMIN_SEED_SECRET;
    } else {
      process.env.ADMIN_SEED_SECRET = originalSecret;
    }
  });

  it('disables POST /api/seed (403) when ADMIN_SEED_SECRET is unset or blank', async () => {
    delete process.env.ADMIN_SEED_SECRET;
    expect(isAdminSeedEnabled()).toBe(false);

    const req = new NextRequest('http://localhost/api/seed', { method: 'POST' });
    const res = await seedPost(req);
    expect(res.status).toBe(403);
    expect(resetToSeedDataMock).not.toHaveBeenCalled();

    process.env.ADMIN_SEED_SECRET = '   ';
    const resBlank = await seedPost(
      new NextRequest('http://localhost/api/seed', {
        method: 'POST',
        headers: { 'x-admin-seed-secret': '   ' },
      })
    );
    expect(resBlank.status).toBe(403);
    expect(resetToSeedDataMock).not.toHaveBeenCalled();
  });

  it('rejects missing or invalid admin secrets with 401 and does not reset DB', async () => {
    process.env.ADMIN_SEED_SECRET = 'super-secret-admin-key-123';
    expect(isAdminSeedEnabled()).toBe(true);

    const noHeaderRes = await seedPost(
      new NextRequest('http://localhost/api/seed', { method: 'POST' })
    );
    expect(noHeaderRes.status).toBe(401);

    const wrongHeaderRes = await seedPost(
      new NextRequest('http://localhost/api/seed', {
        method: 'POST',
        headers: { 'x-admin-seed-secret': 'wrong-key' },
      })
    );
    expect(wrongHeaderRes.status).toBe(401);

    const wrongBearerRes = await seedPost(
      new NextRequest('http://localhost/api/seed', {
        method: 'POST',
        headers: { authorization: 'Bearer wrong-key' },
      })
    );
    expect(wrongBearerRes.status).toBe(401);
    expect(resetToSeedDataMock).not.toHaveBeenCalled();
  });

  it('allows POST /api/seed only when matching x-admin-seed-secret or Bearer token is provided', async () => {
    process.env.ADMIN_SEED_SECRET = 'super-secret-admin-key-123';

    expect(
      verifyAdminSeedRequest(new Headers({ 'x-admin-seed-secret': 'super-secret-admin-key-123' }))
    ).toEqual({ authorized: true });

    const headerRes = await seedPost(
      new NextRequest('http://localhost/api/seed', {
        method: 'POST',
        headers: { 'x-admin-seed-secret': 'super-secret-admin-key-123' },
      })
    );
    expect(headerRes.status).toBe(200);
    expect(resetToSeedDataMock).toHaveBeenCalledTimes(1);

    const bearerRes = await seedPost(
      new NextRequest('http://localhost/api/seed', {
        method: 'POST',
        headers: { authorization: 'Bearer super-secret-admin-key-123' },
      })
    );
    expect(bearerRes.status).toBe(200);
    expect(resetToSeedDataMock).toHaveBeenCalledTimes(2);
  });
});
