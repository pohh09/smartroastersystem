'use client';

import * as React from 'react';
import type { RosterDatabaseSnapshot } from '@/lib/domain/types';

export interface SnapshotResponse {
  mode: 'mongodb' | 'local';
  data: RosterDatabaseSnapshot;
}

export function useRosterSnapshot() {
  const [snapshot, setSnapshot] = React.useState<RosterDatabaseSnapshot | null>(null);
  const [mode, setMode] = React.useState<'mongodb' | 'local'>('local');
  const [loading, setLoading] = React.useState(true);
  const [error, setError] = React.useState<string | null>(null);

  const refresh = React.useCallback(async () => {
    try {
      setError(null);
      const res = await fetch('/api/snapshot', { cache: 'no-store' });
      if (!res.ok) {
        throw new Error(`Failed to load application data (${res.status})`);
      }
      const json = (await res.json()) as SnapshotResponse;
      setSnapshot(json.data);
      setMode(json.mode);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Failed to fetch data');
    } finally {
      setLoading(false);
    }
  }, []);

  React.useEffect(() => {
    refresh();
  }, [refresh]);

  return { snapshot, mode, loading, error, refresh };
}
