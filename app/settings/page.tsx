'use client';

import * as React from 'react';
import { Database, Lock, RotateCcw, Save, ShieldAlert } from 'lucide-react';
import { PageHeader } from '@/components/layout/PageHeader';
import { Badge } from '@/components/ui/badge';
import { Button } from '@/components/ui/button';
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from '@/components/ui/card';
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from '@/components/ui/dialog';
import { ContextBanner } from '@/components/ui/help';
import { Input } from '@/components/ui/input';
import { ErrorState, LoadingState, StatusNotice } from '@/components/ui/states';
import { useRosterSnapshot } from '@/lib/hooks/useRosterSnapshot';

export default function SettingsPage() {
  const { snapshot, mode, loading, error, refresh } = useRosterSnapshot();
  const [companyName, setCompanyName] = React.useState('');
  const [defaultHolidayRegion, setDefaultHolidayRegion] = React.useState('IN');
  const [maxConsecutiveWorkingDays, setMaxConsecutiveWorkingDays] = React.useState(6);
  const [preferSoftWeeklyOffs, setPreferSoftWeeklyOffs] = React.useState(true);
  const [autoFlagSingleRisk, setAutoFlagSingleRisk] = React.useState(true);

  const [saving, setSaving] = React.useState(false);
  const [adminSeedEnabled, setAdminSeedEnabled] = React.useState(false);
  const [resetOpen, setResetOpen] = React.useState(false);
  const [adminSecret, setAdminSecret] = React.useState('');
  const [notice, setNotice] = React.useState<{ kind: 'success' | 'error'; message: string } | null>(null);

  React.useEffect(() => {
    let active = true;
    fetch('/api/settings', { cache: 'no-store' })
      .then((res) => (res.ok ? res.json() : null))
      .then((json) => {
        if (active && json && typeof json.adminSeedEnabled === 'boolean') {
          setAdminSeedEnabled(json.adminSeedEnabled);
        }
      })
      .catch(() => {
        if (active) setAdminSeedEnabled(false);
      });
    return () => {
      active = false;
    };
  }, []);

  React.useEffect(() => {
    if (snapshot) {
      setCompanyName(snapshot.settings.companyName);
      setDefaultHolidayRegion(snapshot.settings.defaultHolidayRegion);
      setMaxConsecutiveWorkingDays(snapshot.settings.maxConsecutiveWorkingDays);
      setPreferSoftWeeklyOffs(snapshot.settings.preferSoftWeeklyOffsOverCoverageGap);
      setAutoFlagSingleRisk(snapshot.settings.autoFlagSingleResourceRisk);
    }
  }, [snapshot]);

  if (loading) return <LoadingState message="Loading RosterFlow settings..." />;
  if (error || !snapshot) return <ErrorState message={error ?? 'Failed to load'} onRetry={refresh} />;

  const handleSave = async (e: React.FormEvent) => {
    e.preventDefault();
    setSaving(true);
    try {
      const res = await fetch('/api/settings', {
        method: 'PATCH',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          companyName,
          defaultHolidayRegion,
          maxConsecutiveWorkingDays: Number(maxConsecutiveWorkingDays),
          preferSoftWeeklyOffsOverCoverageGap: preferSoftWeeklyOffs,
          autoFlagSingleResourceRisk: autoFlagSingleRisk,
        }),
      });
      const json = await res.json();
      if (!res.ok) throw new Error(json.error || 'Failed to save settings');
      setNotice({ kind: 'success', message: 'Scheduling engine settings saved and rosters revalidated.' });
      await refresh();
    } catch (err) {
      setNotice({ kind: 'error', message: err instanceof Error ? err.message : 'Save failed' });
    } finally {
      setSaving(false);
    }
  };

  const handleResetSeed = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!adminSeedEnabled || !adminSecret.trim()) return;
    setSaving(true);
    try {
      const res = await fetch('/api/seed', {
        method: 'POST',
        headers: {
          'x-admin-seed-secret': adminSecret.trim(),
        },
      });
      const json = await res.json();
      if (!res.ok) throw new Error(json.error || 'Reset failed');
      setResetOpen(false);
      setAdminSecret('');
      setNotice({ kind: 'success', message: json.message });
      await refresh();
    } catch (err) {
      setNotice({ kind: 'error', message: err instanceof Error ? err.message : 'Reset failed' });
    } finally {
      setAdminSecret('');
      setSaving(false);
    }
  };

  return (
    <div className="space-y-6">
      <PageHeader
        title="Settings & Scheduling Governance"
        description="Configure global constraint priorities, work-rest policies, and database storage controls."
      />

      <ContextBanner
        title="Scheduling Policy & Database Governance"
        description="Changes to Scheduling Engine Policies immediately revalidate active unpublished rosters across all pods and brands. Sample dataset resets stay locked behind server-side admin authorization."
      />

      {notice && (
        <StatusNotice
          kind={notice.kind}
          message={notice.message}
          onDismiss={() => setNotice(null)}
        />
      )}

      <div className="grid grid-cols-1 gap-6 lg:grid-cols-3">
        <Card className="lg:col-span-2">
          <CardHeader>
            <CardTitle>Scheduling Engine Policies</CardTitle>
            <CardDescription>
              Controls how hard constraints vs. soft preferences are evaluated during roster generation and validation.
            </CardDescription>
          </CardHeader>
          <CardContent>
            <form onSubmit={handleSave} className="space-y-4">
              <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
                <div>
                  <label className="mb-1 block text-xs font-medium text-slate-700">
                    Organization Name
                  </label>
                  <Input
                    required
                    value={companyName}
                    onChange={(e) => setCompanyName(e.target.value)}
                  />
                </div>
                <div>
                  <label className="mb-1 block text-xs font-medium text-slate-700">
                    Default Holiday Region
                  </label>
                  <Input
                    required
                    placeholder="e.g. IN or US"
                    value={defaultHolidayRegion}
                    onChange={(e) => setDefaultHolidayRegion(e.target.value)}
                  />
                  <p className="mt-1 text-[11px] text-slate-500">
                    Default region label applied to new public holiday entries.
                  </p>
                </div>
                <div>
                  <label className="mb-1 block text-xs font-medium text-slate-700">
                    Max Consecutive Working Days
                  </label>
                  <Input
                    type="number"
                    min={4}
                    max={14}
                    value={maxConsecutiveWorkingDays}
                    onChange={(e) => setMaxConsecutiveWorkingDays(Number(e.target.value))}
                  />
                  <p className="mt-1 text-[11px] text-slate-500">
                    Allowed range: 4–14 days before a fatigue warning is emitted.
                  </p>
                </div>
              </div>

              <div className="space-y-2.5 pt-2">
                <label className="flex items-start gap-2.5 text-xs text-slate-700 cursor-pointer">
                  <input
                    type="checkbox"
                    checked={preferSoftWeeklyOffs}
                    onChange={(e) => setPreferSoftWeeklyOffs(e.target.checked)}
                    className="mt-0.5"
                  />
                  <span>
                    <strong>Prioritize Mandatory Client Coverage Over Weekly-Off Preferences:</strong>{' '}
                    When a brand requires coverage and no relief is available, schedule the assigned
                    employee and raise a Warning conflict instead of leaving the brand unstaffed.
                  </span>
                </label>
                <label className="flex items-start gap-2.5 text-xs text-slate-700 cursor-pointer">
                  <input
                    type="checkbox"
                    checked={autoFlagSingleRisk}
                    onChange={(e) => setAutoFlagSingleRisk(e.target.checked)}
                    className="mt-0.5"
                  />
                  <span>
                    <strong>Flag Single-Resource Brand Coverage Gaps Immediately:</strong>{' '}
                    Raise Critical alerts whenever a single-resource brand&apos;s sole employee is on leave or unavailable.
                  </span>
                </label>
              </div>

              <Button type="submit" disabled={saving}>
                <Save className="h-4 w-4" />
                {saving ? 'Saving...' : 'Save Engine Settings'}
              </Button>
            </form>
          </CardContent>
        </Card>

        <Card>
          <CardHeader>
            <CardTitle className="flex items-center gap-2">
              <Database className="h-4 w-4 text-indigo-600" />
              Database & Seed Dataset
            </CardTitle>
            <CardDescription>
              Persistence status and one-click sample dataset restoration.
            </CardDescription>
          </CardHeader>
          <CardContent className="space-y-4 text-xs">
            <div className="rounded-lg border border-slate-200 bg-slate-50 p-3 space-y-1.5">
              <div className="flex items-center justify-between">
                <span className="text-slate-500">Active Storage Mode</span>
                <Badge variant={mode === 'mongodb' ? 'success' : 'default'}>
                  {mode === 'mongodb' ? 'MongoDB (Mongoose)' : 'Local Persistent Store'}
                </Badge>
              </div>
              <p className="text-slate-600">
                {mode === 'mongodb'
                  ? 'Connected to MongoDB via MONGODB_URI.'
                  : 'MONGODB_URI not set — running seamlessly with local JSON/memory persistence. Configure MONGODB_URI in .env for MongoDB Atlas.'}
              </p>
            </div>

            <div className="space-y-1 text-slate-600">
              <p>Loaded records:</p>
              <ul className="list-disc pl-4 space-y-0.5">
                <li>{snapshot.employees.length} Employees</li>
                <li>{snapshot.brands.length} D2C Brands</li>
                <li>{snapshot.processes.length} Operational Processes</li>
                <li>{snapshot.pods.length} Operational Pods</li>
              </ul>
            </div>

            {adminSeedEnabled ? (
              <div className="space-y-2 rounded-lg border border-amber-200 bg-amber-50/70 p-3">
                <p className="text-[11px] font-medium text-amber-900">
                  Admin Seed Protection Active
                </p>
                <p className="text-[11px] text-amber-800">
                  Resetting the sample dataset requires the server-configured admin secret and cannot be triggered accidentally by visitors.
                </p>
                <Button
                  variant="outline"
                  className="w-full text-rose-600 border-rose-200 bg-white hover:bg-rose-50"
                  onClick={() => {
                    setAdminSecret('');
                    setResetOpen(true);
                  }}
                >
                  <ShieldAlert className="h-4 w-4" />
                  Protected Reset (Admin Secret)
                </Button>
              </div>
            ) : (
              <div className="space-y-2 rounded-lg border border-slate-200 bg-slate-50 p-3">
                <p className="text-[11px] font-medium text-slate-800">
                  Public Database Reset Disabled
                </p>
                <p className="text-[11px] text-slate-600">
                  Sample dataset restoration is disabled for public visitors to prevent accidental database resets.
                </p>
                <Button
                  variant="outline"
                  disabled
                  className="w-full text-slate-400 border-slate-200 cursor-not-allowed"
                >
                  <Lock className="h-4 w-4" />
                  Sample Reset Disabled (Admin Only)
                </Button>
              </div>
            )}
          </CardContent>
        </Card>
      </div>

      <Dialog
        open={resetOpen}
        onOpenChange={(open) => {
          setResetOpen(open);
          if (!open) setAdminSecret('');
        }}
      >
        <DialogContent>
          <DialogHeader>
            <DialogTitle className="flex items-center gap-2 text-rose-700">
              <RotateCcw className="h-4 w-4" />
              Admin Authorization Required
            </DialogTitle>
            <DialogDescription>
              This destructive action restores the default 32 employees, 15 brands (12 single-resource, 3 multi-resource), 4 pods, sample leaves, public holidays, and a December 2026 roster. Enter the server&apos;s admin seed secret to proceed.
            </DialogDescription>
          </DialogHeader>
          <form onSubmit={handleResetSeed} className="space-y-4">
            <div>
              <label className="mb-1 block text-xs font-medium text-slate-700">
                Admin Seed Secret
              </label>
              <Input
                type="password"
                autoComplete="off"
                required
                placeholder="Enter server admin secret"
                value={adminSecret}
                onChange={(e) => setAdminSecret(e.target.value)}
              />
            </div>
            <DialogFooter>
              <Button
                type="button"
                variant="outline"
                disabled={saving}
                onClick={() => {
                  setResetOpen(false);
                  setAdminSecret('');
                }}
              >
                Cancel
              </Button>
              <Button
                type="submit"
                variant="destructive"
                disabled={saving || !adminSecret.trim()}
              >
                {saving ? 'Verifying & Resetting...' : 'Authorize & Reset Sample Data'}
              </Button>
            </DialogFooter>
          </form>
        </DialogContent>
      </Dialog>
    </div>
  );
}
