import crypto from 'node:crypto';
import type { NextRequest } from 'next/server';
import { jsonError } from './http';

export const MANAGER_SESSION_COOKIE = 'rosterflow_manager_session';
const DEFAULT_SESSION_TTL_MS = 1000 * 60 * 60 * 12;

export interface ManagerSessionPayload {
  role: 'OPERATIONS_MANAGER';
  managerName: string;
  exp: number;
}

function sha256Digest(value: string): Buffer {
  return crypto.createHash('sha256').update(value, 'utf8').digest();
}

function constantTimeMatch(a: string, b: string): boolean {
  return crypto.timingSafeEqual(sha256Digest(a), sha256Digest(b));
}

function getConfiguredManagerKey(): string | null {
  const key = process.env.MANAGER_ACCESS_KEY?.trim();
  return key && key.length > 0 ? key : null;
}

export function isManagerAuthConfigured(): boolean {
  return getConfiguredManagerKey() !== null;
}

export function verifyManagerAccessKey(candidate: string): boolean {
  const configured = getConfiguredManagerKey();
  if (!configured || !candidate.trim()) return false;
  return constantTimeMatch(candidate.trim(), configured);
}

function signPayload(encodedPayload: string, secret: string): string {
  return crypto
    .createHmac('sha256', sha256Digest(secret))
    .update(encodedPayload)
    .digest('hex');
}

export function createManagerSessionToken(
  managerName = 'Operations Manager',
  ttlMs = DEFAULT_SESSION_TTL_MS
): string | null {
  const configured = getConfiguredManagerKey();
  if (!configured) return null;

  const payload: ManagerSessionPayload = {
    role: 'OPERATIONS_MANAGER',
    managerName: managerName.trim() || 'Operations Manager',
    exp: Date.now() + ttlMs,
  };
  const encoded = Buffer.from(JSON.stringify(payload), 'utf8').toString('base64url');
  const signature = signPayload(encoded, configured);
  return `${encoded}.${signature}`;
}

export function verifyManagerSessionToken(token: string | undefined | null): ManagerSessionPayload | null {
  const configured = getConfiguredManagerKey();
  if (!configured || !token) return null;

  const dotIdx = token.indexOf('.');
  if (dotIdx <= 0) return null;
  const encoded = token.slice(0, dotIdx);
  const sig = token.slice(dotIdx + 1);
  if (!encoded || !sig) return null;

  const expectedSig = signPayload(encoded, configured);
  if (!constantTimeMatch(sig, expectedSig)) return null;

  try {
    const parsed = JSON.parse(
      Buffer.from(encoded, 'base64url').toString('utf8')
    ) as Partial<ManagerSessionPayload>;
    if (
      parsed.role !== 'OPERATIONS_MANAGER' ||
      typeof parsed.exp !== 'number' ||
      parsed.exp <= Date.now()
    ) {
      return null;
    }
    return {
      role: 'OPERATIONS_MANAGER',
      managerName:
        typeof parsed.managerName === 'string' && parsed.managerName.trim()
          ? parsed.managerName.trim()
          : 'Operations Manager',
      exp: parsed.exp,
    };
  } catch {
    return null;
  }
}

function parseCookieHeader(cookieHeader: string | null, name: string): string | null {
  if (!cookieHeader) return null;
  for (const part of cookieHeader.split(';')) {
    const eq = part.indexOf('=');
    if (eq === -1) continue;
    const key = part.slice(0, eq).trim();
    if (key === name) {
      return decodeURIComponent(part.slice(eq + 1).trim());
    }
  }
  return null;
}

export function getManagerSessionFromRequest(
  req: Pick<NextRequest, 'headers'> & { cookies?: NextRequest['cookies'] }
): { authenticated: true; managerName: string } | { authenticated: false } {
  const cookieToken =
    req.cookies?.get(MANAGER_SESSION_COOKIE)?.value ??
    parseCookieHeader(req.headers.get('cookie'), MANAGER_SESSION_COOKIE);
  const cookieSession = verifyManagerSessionToken(cookieToken);
  if (cookieSession) {
    return { authenticated: true, managerName: cookieSession.managerName };
  }

  const directKey = req.headers.get('x-manager-key')?.trim();
  if (directKey && verifyManagerAccessKey(directKey)) {
    return { authenticated: true, managerName: 'Operations Manager' };
  }

  const authHeader = req.headers.get('authorization')?.trim();
  if (authHeader) {
    const match = authHeader.match(/^Bearer\s+(.+)$/i);
    if (match?.[1]?.trim() && verifyManagerAccessKey(match[1].trim())) {
      return { authenticated: true, managerName: 'Operations Manager' };
    }
  }

  return { authenticated: false };
}

export function requireManagerAuth(
  req: Pick<NextRequest, 'headers'> & { cookies?: NextRequest['cookies'] }
) {
  if (!isManagerAuthConfigured()) {
    return jsonError(
      'Manager authentication is not configured. Set MANAGER_ACCESS_KEY on the server.',
      503
    );
  }
  const session = getManagerSessionFromRequest(req);
  if (!session.authenticated) {
    return jsonError(
      'Unauthorized. Sign in as Operations Manager before modifying roster data.',
      401
    );
  }
  return null;
}
