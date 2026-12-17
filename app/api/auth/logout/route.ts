import { NextResponse } from 'next/server';
import { MANAGER_SESSION_COOKIE } from '@/lib/api/managerAuth';

export async function POST() {
  const res = NextResponse.json({ authenticated: false });
  res.cookies.set(MANAGER_SESSION_COOKIE, '', {
    httpOnly: true,
    sameSite: 'lax',
    secure: process.env.NODE_ENV === 'production',
    path: '/',
    maxAge: 0,
  });
  return res;
}
