import { NextResponse } from 'next/server';
import { ZodError } from 'zod';

export function jsonOk<T>(data: T, status = 200) {
  return NextResponse.json(data, { status });
}

export function jsonError(message: string, status = 400, details?: unknown) {
  return NextResponse.json(
    {
      error: message,
      details,
    },
    { status }
  );
}

export function handleApiError(err: unknown) {
  if (err instanceof ZodError) {
    return jsonError('Validation failed', 400, err.flatten());
  }
  if (err instanceof Error) {
    return jsonError(err.message, 500);
  }
  return jsonError('Unexpected server error', 500);
}
