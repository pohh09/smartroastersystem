import crypto from 'node:crypto';

export type AdminAuthResult =
  | { authorized: true }
  | { authorized: false; status: 401 | 403; error: string };

function sha256Digest(value: string): Buffer {
  return crypto.createHash('sha256').update(value, 'utf8').digest();
}

/**
 * Returns true only when ADMIN_SEED_SECRET is configured on the server.
 * Never reads or exposes NEXT_PUBLIC_* environment variables.
 */
export function isAdminSeedEnabled(): boolean {
  const secret = process.env.ADMIN_SEED_SECRET;
  return Boolean(secret && secret.trim().length > 0);
}

/**
 * Extracts an admin secret from `x-admin-seed-secret` or `Authorization: Bearer <token>`.
 */
export function extractAdminSecretFromHeaders(
  headers: Pick<Headers, 'get'>
): string | null {
  const direct = headers.get('x-admin-seed-secret')?.trim();
  if (direct) return direct;

  const authHeader = headers.get('authorization')?.trim();
  if (authHeader) {
    const match = authHeader.match(/^Bearer\s+(.+)$/i);
    if (match?.[1]?.trim()) {
      return match[1].trim();
    }
  }

  return null;
}

/**
 * Fail-closed verification for destructive admin seed operations.
 * Returns 403 when ADMIN_SEED_SECRET is unset, 401 on missing/invalid secret.
 */
export function verifyAdminSeedRequest(
  headers: Pick<Headers, 'get'>
): AdminAuthResult {
  const configuredSecret = process.env.ADMIN_SEED_SECRET?.trim();
  if (!configuredSecret) {
    return {
      authorized: false,
      status: 403,
      error:
        'Database reset endpoint is disabled. Configure ADMIN_SEED_SECRET on the server to enable admin-only seeding.',
    };
  }

  const providedSecret = extractAdminSecretFromHeaders(headers);
  if (!providedSecret) {
    return {
      authorized: false,
      status: 401,
      error: 'Unauthorized: valid admin seed secret required.',
    };
  }

  const expectedDigest = sha256Digest(configuredSecret);
  const providedDigest = sha256Digest(providedSecret);

  if (!crypto.timingSafeEqual(expectedDigest, providedDigest)) {
    return {
      authorized: false,
      status: 401,
      error: 'Unauthorized: valid admin seed secret required.',
    };
  }

  return { authorized: true };
}
