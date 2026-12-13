import { afterEach, describe, expect, it, vi } from 'vitest';
import mongoose from 'mongoose';
import {
  connectToMongo,
  isMongoConfigured,
  resolveMongoDbName,
} from '@/lib/db/mongoose';

describe('MongoDB URI configuration and database isolation', () => {
  const originalUri = process.env.MONGODB_URI;
  const originalDbName = process.env.MONGODB_DB_NAME;
  const originalVercel = process.env.VERCEL;
  const originalVercelEnv = process.env.VERCEL_ENV;

  afterEach(() => {
    vi.restoreAllMocks();
    if (originalUri === undefined) delete process.env.MONGODB_URI;
    else process.env.MONGODB_URI = originalUri;

    if (originalDbName === undefined) delete process.env.MONGODB_DB_NAME;
    else process.env.MONGODB_DB_NAME = originalDbName;

    if (originalVercel === undefined) delete process.env.VERCEL;
    else process.env.VERCEL = originalVercel;

    if (originalVercelEnv === undefined) delete process.env.VERCEL_ENV;
    else process.env.VERCEL_ENV = originalVercelEnv;

    if (globalThis.__mongooseCache) {
      globalThis.__mongooseCache.conn = null;
      globalThis.__mongooseCache.promise = null;
    }
  });

  it('returns false when MONGODB_URI is empty so local JSON fallback stays active', () => {
    process.env.MONGODB_URI = '';
    expect(isMongoConfigured()).toBe(false);

    process.env.MONGODB_URI = '   ';
    expect(isMongoConfigured()).toBe(false);
  });

  it('reads MONGODB_URI and passes it to mongoose.connect when configured locally', async () => {
    delete process.env.MONGODB_DB_NAME;
    delete process.env.VERCEL;
    delete process.env.VERCEL_ENV;

    const sampleUri = 'mongodb+srv://test-cluster.mongodb.net/rosterflow';
    process.env.MONGODB_URI = sampleUri;
    expect(isMongoConfigured()).toBe(true);

    const connectSpy = vi
      .spyOn(mongoose, 'connect')
      .mockResolvedValue(mongoose as unknown as typeof mongoose);

    await connectToMongo();
    expect(connectSpy).toHaveBeenCalledWith(sampleUri, {
      bufferCommands: false,
      maxPoolSize: 10,
    });
  });

  it('isolates Vercel deployments to rosterflow-demo instead of local/test databases', async () => {
    process.env.VERCEL = '1';
    delete process.env.MONGODB_DB_NAME;

    expect(
      resolveMongoDbName('mongodb+srv://cluster.mongodb.net/?retryWrites=true')
    ).toBe('rosterflow-demo');
    expect(
      resolveMongoDbName('mongodb+srv://cluster.mongodb.net/test?retryWrites=true')
    ).toBe('rosterflow-demo');

    // Guard against accidentally targeting 'test' on Vercel
    process.env.MONGODB_DB_NAME = 'test';
    expect(
      resolveMongoDbName('mongodb+srv://cluster.mongodb.net/test')
    ).toBe('rosterflow-demo');

    // Respects explicit MONGODB_DB_NAME=rosterflow-demo and passes dbName to mongoose.connect
    process.env.MONGODB_DB_NAME = 'rosterflow-demo';
    const sampleUri = 'mongodb+srv://cluster.mongodb.net/?retryWrites=true';
    process.env.MONGODB_URI = sampleUri;

    const connectSpy = vi
      .spyOn(mongoose, 'connect')
      .mockResolvedValue(mongoose as unknown as typeof mongoose);

    await connectToMongo();
    expect(connectSpy).toHaveBeenCalledWith(sampleUri, {
      bufferCommands: false,
      maxPoolSize: 10,
      dbName: 'rosterflow-demo',
    });
  });
});
