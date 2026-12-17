import { NextRequest, NextResponse } from 'next/server';
import { z } from 'zod';
import { jsonError } from '@/lib/api/http';
import {
  createManagerSessionToken,
  isManagerAuthConfigured,
  MANAGER_SESSION_COOKIE,
  verifyManagerAccessKey,
} from '@/lib/api/managerAuth';

const LoginSchema = z.object({
  accessKey: z.string().min(1),
  managerName: z.string().min(1).max(80).optional(),
});

export async function POST(req: NextRequest) {
  try {
    if (!isManagerAuthConfigured()) {
      return jsonError(
        'Manager authentication is not configured. Set MANAGER_ACCESS_KEY on the server.',
        503
      );
    }

    const body = await req.json();
    const parsed = LoginSchema.parse(body);

    if (!verifyManagerAccessKey(parsed.accessKey)) {
      return jsonError('Invalid manager access key.', 401);
    }

    const managerName = parsed.managerName?.trim() || 'Operations Manager';
    const token = createManagerSessionToken(managerName);
    if (!token) {
      return jsonError('Failed to create manager session.', 500);
    }

    const res = NextResponse.json({
      authenticated: true,
      managerName,
    });
    res.cookies.set(MANAGER_SESSION_COOKIE, token, {
      httpOnly: true,
      sameSite: 'lax',
      secure: process.env.NODE_ENV === 'production',
      path: '/',
      maxAge: 60 * 60 * 12,
    });
    return res;
  } catch (err) {
    if (err instanceof z.ZodError) {
      return jsonError('Access key is required.', 400);
    }
    return jsonError('Failed to sign in.', 500);
  }
}
