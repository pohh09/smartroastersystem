import mongoose, { type ConnectOptions } from 'mongoose';

const DEFAULT_DEMO_DB_NAME = 'rosterflow-demo';

interface MongooseCache {
  conn: typeof mongoose | null;
  promise: Promise<typeof mongoose> | null;
}

declare global {
  var __mongooseCache: MongooseCache | undefined;
}

const cache: MongooseCache = globalThis.__mongooseCache ?? {
  conn: null,
  promise: null,
};

globalThis.__mongooseCache = cache;

export function isMongoConfigured(): boolean {
  return Boolean(process.env.MONGODB_URI && process.env.MONGODB_URI.trim().length > 0);
}

/**
 * Extracts the database name segment from a MongoDB URI without exposing credentials.
 */
function extractUriDbName(uri: string): string | undefined {
  const schemeIdx = uri.indexOf('://');
  if (schemeIdx === -1) return undefined;
  const afterScheme = uri.slice(schemeIdx + 3);
  const slashIdx = afterScheme.indexOf('/');
  if (slashIdx === -1) return undefined;
  const pathAndQuery = afterScheme.slice(slashIdx + 1);
  const queryIdx = pathAndQuery.indexOf('?');
  const dbSegment = (queryIdx === -1 ? pathAndQuery : pathAndQuery.slice(0, queryIdx)).trim();
  return dbSegment.length > 0 ? dbSegment : undefined;
}

/**
 * Resolves the target MongoDB database name:
 * - Honors explicit MONGODB_DB_NAME when configured (except guarding Vercel from targeting 'test').
 * - On Vercel deployments, defaults to `rosterflow-demo` whenever no separate database is set,
 *   isolating deployed demo traffic from local/test databases.
 * - Locally without MONGODB_DB_NAME, leaves `undefined` so the existing URI database is preserved.
 */
export function resolveMongoDbName(uri: string): string | undefined {
  const isVercel = process.env.VERCEL === '1' || Boolean(process.env.VERCEL_ENV);
  const explicitDb = process.env.MONGODB_DB_NAME?.trim();

  if (explicitDb) {
    if (isVercel && explicitDb.toLowerCase() === 'test') {
      return DEFAULT_DEMO_DB_NAME;
    }
    return explicitDb;
  }

  if (isVercel) {
    const uriDb = extractUriDbName(uri);
    if (!uriDb || uriDb.toLowerCase() === 'test') {
      return DEFAULT_DEMO_DB_NAME;
    }
    return uriDb;
  }

  return undefined;
}

/**
 * Safe database name for diagnostic status endpoints (never returns URIs or credentials).
 */
export function getSafeActiveDatabaseName(): string | null {
  if (!isMongoConfigured()) return null;
  if (mongoose.connection?.name) {
    return mongoose.connection.name;
  }
  const uri = process.env.MONGODB_URI ?? '';
  return resolveMongoDbName(uri) ?? extractUriDbName(uri) ?? 'test';
}

export async function connectToMongo(): Promise<typeof mongoose> {
  const uri = process.env.MONGODB_URI;
  if (!uri) {
    throw new Error('MONGODB_URI environment variable is not configured');
  }

  if (cache.conn) {
    return cache.conn;
  }

  if (!cache.promise) {
    const dbName = resolveMongoDbName(uri);
    const options: ConnectOptions = {
      bufferCommands: false,
      maxPoolSize: 10,
      ...(dbName ? { dbName } : {}),
    };

    cache.promise = mongoose.connect(uri, options).then((m) => m);
  }

  try {
    cache.conn = await cache.promise;
  } catch (err) {
    cache.promise = null;
    throw err;
  }

  return cache.conn;
}
