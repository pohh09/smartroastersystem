'use client';

import * as React from 'react';
import Link from 'next/link';
import {
  AlertTriangle,
  ArrowRight,
  CheckCircle2,
  FlaskConical,
  RefreshCw,
  RotateCcw,
  Search,
  ShieldAlert,
  UserPlus,
  Wrench,
} from 'lucide-react';
import { PageHeader } from '@/components/layout/PageHeader';
import { RepairDialog } from '@/components/roster/RepairDialog';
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
import { Input, NativeSelect } from '@/components/ui/input';
import { EmptyState, ErrorState, LoadingState, StatusNotice } from '@/components/ui/states';
import type { Conflict } from '@/lib/domain/types';
import { useRosterSnapshot } from '@/lib/hooks/useRosterSnapshot';
import type { BackupCandidate } from '@/lib/scheduling/backup';
import type { RepairChange, RepairUnfilledGap } from '@/lib/scheduling/repair';

export default function ConflictCenterPage() {
  const { snapshot, loading, error, refresh } = useRosterSnapshot();
  const [selectedRosterId, setSelectedRosterId] = React.useState('');
  const [filterTab, setFilterTab] = React.useState<'ALL_OPEN' | 'CRITICAL' | 'WARNING' | 'RESOLVED'>('ALL_OPEN');
  const [search, setSearch] = React.useState('');
  const [busy, setBusy] = React.useState(false);
  const [notice, setNotice] = React.useState<{ kind: 'success' | 'error'; message: string } | null>(null);

  const [backupTarget, setBackupTarget] = React.useState<Conflict | null>(null);
  const [candidates, setCandidates] = React.useState<BackupCandidate[]>([]);
  const [loadingCandidates, setLoadingCandidates] = React.useState(false);
  const [backupError, setBackupError] = React.useState<string | null>(null);

  const [repairOpen, setRepairOpen] = React.useState(false);
  const [repairLoading, setRepairLoading] = React.useState(false);
  const [repairDates, setRepairDates] = React.useState<string[]>([]);
  const [repairChanges, setRepairChanges] = React.useState<RepairChange[]>([]);
  const [repairUnfilled, setRepairUnfilled] = React.useState<RepairUnfilledGap[]>([]);

  if (loading) return <LoadingState message="Analyzing scheduling conflicts and coverage gaps..." />;
  if (error || !snapshot) return <ErrorState message={error ?? 'Failed to load'} onRetry={refresh} />;

  const sortedRosters = [...snapshot.rosters].sort((a, b) => {
    if (b.year !== a.year) return b.year - a.year;
    if (b.month !== a.month) return b.month - a.month;
    return (b.version ?? 1) - (a.version ?? 1);
  });
  const activeRoster =
    sortedRosters.find((r) => r.id === selectedRosterId) ?? sortedRosters[0] ?? null;
  const isLockedPublished =
    activeRoster?.status === 'PUBLISHED' || activeRoster?.status === 'NEEDS_REVISION';
  const conflicts = activeRoster
    ? snapshot.conflicts.filter((c) => c.rosterId === activeRoster.id)
    : [];

  const empMap = new Map(snapshot.employees.map((e) => [e.id, e]));
  const brandMap = new Map(snapshot.brands.map((b) => [b.id, b]));
  const procMap = new Map(snapshot.processes.map((p) => [p.id, p]));

  const openCritical = conflicts.filter((c) => c.status === 'OPEN' && c.severity === 'CRITICAL');
  const openWarning = conflicts.filter((c) => c.status === 'OPEN' && c.severity === 'WARNING');
  const resolvedList = conflicts.filter((c) => c.status === 'RESOLVED');

  const filtered = conflicts
    .filter((c) => {
      if (filterTab === 'ALL_OPEN' && c.status !== 'OPEN') return false;
      if (filterTab === 'CRITICAL' && (c.status !== 'OPEN' || c.severity !== 'CRITICAL'))
        return false;
      if (filterTab === 'WARNING' && (c.status !== 'OPEN' || c.severity !== 'WARNING'))
        return false;
      if (filterTab === 'RESOLVED' && c.status !== 'RESOLVED') return false;

      const q = search.toLowerCase();
      if (!q) return true;
      const brandName = c.brandId ? brandMap.get(c.brandId)?.name.toLowerCase() ?? '' : '';
      const empName = c.employeeId ? empMap.get(c.employeeId)?.fullName.toLowerCase() ?? '' : '';
      return (
        c.title.toLowerCase().includes(q) ||
        c.description.toLowerCase().includes(q) ||
        c.date.includes(q) ||
        brandName.includes(q) ||
        empName.includes(q)
      );
    })
    .sort((a, b) => {
      if (a.severity !== b.severity) {
        return a.severity === 'CRITICAL' ? -1 : 1;
      }
      if (a.date !== b.date) {
        return a.date.localeCompare(b.date);
      }
      return a.title.localeCompare(b.title);
    });

  const handleRevalidate = async () => {
    if (!activeRoster) return;
    setBusy(true);
    try {
      const res = await fetch(`/api/rosters/${activeRoster.id}/validate`, { method: 'POST' });
      if (!res.ok) throw new Error('Revalidation failed');
      setNotice({
        kind: 'success',
        message: 'Full roster revalidation completed across all brands and processes.',
      });
      await refresh();
    } catch (err) {
      setNotice({ kind: 'error', message: err instanceof Error ? err.message : 'Error' });
    } finally {
      setBusy(false);
    }
  };

  const handleUpdateConflictStatus = async (conflict: Conflict, status: 'OPEN' | 'RESOLVED') => {
    setBusy(true);
    try {
      const res = await fetch(`/api/conflicts/${conflict.id}`, {
        method: 'PATCH',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          status,
          resolutionNote:
            status === 'RESOLVED' ? 'Warning acknowledged by Operations Manager' : undefined,
        }),
      });
      const json = await res.json();
      if (!res.ok) throw new Error(json.error || 'Failed to update conflict');
      setNotice({
        kind: 'success',
        message:
          status === 'RESOLVED'
            ? `Warning acknowledged (${conflict.date}).`
            : `Warning reopened (${conflict.date}).`,
      });
      await refresh();
    } catch (err) {
      setNotice({ kind: 'error', message: err instanceof Error ? err.message : 'Error' });
    } finally {
      setBusy(false);
    }
  };

  const openBackupFinder = async (conflict: Conflict) => {
    if (!activeRoster || !conflict.brandId || !conflict.processId) return;
    setBackupTarget(conflict);
    setBackupError(null);
    setLoadingCandidates(true);
    setCandidates([]);
    try {
      const params = new URLSearchParams({
        date: conflict.date,
        brandId: conflict.brandId,
        processId: conflict.processId,
      });
      const res = await fetch(`/api/rosters/${activeRoster.id}/backup?${params.toString()}`);
      const json = await res.json();
      if (!res.ok) throw new Error(json.error || 'Failed to find backups');
      setCandidates(json.candidates ?? []);
    } catch (err) {
      setBackupError(err instanceof Error ? err.message : 'Lookup failed');
    } finally {
      setLoadingCandidates(false);
    }
  };

  const handleAssignBackup = async (employeeId: string) => {
    if (!activeRoster || !backupTarget || !backupTarget.brandId || !backupTarget.processId) return;
    setBusy(true);
    setBackupError(null);
    try {
      const res = await fetch(`/api/rosters/${activeRoster.id}/backup`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          date: backupTarget.date,
          brandId: backupTarget.brandId,
          processId: backupTarget.processId,
          employeeId,
          conflictId: backupTarget.id,
        }),
      });
      const json = await res.json();
      if (!res.ok) throw new Error(json.error || 'Backup assignment failed');
      const empName = empMap.get(employeeId)?.fullName ?? employeeId;
      setBackupTarget(null);
      setBackupError(null);
      setNotice({
        kind: 'success',
        message: `Assigned ${empName} as backup coverage on ${backupTarget.date} and revalidated all brands.`,
      });
      await refresh();
    } catch (err) {
      const msg = err instanceof Error ? err.message : 'Assignment failed';
      setBackupError(msg);
      setNotice({ kind: 'error', message: msg });
    } finally {
      setBusy(false);
    }
  };

  const runScenario = async (
    scenario: 'SINGLE_RESOURCE_UNAVAILABLE' | 'MULTI_RESOURCE_UNAVAILABLE' | 'RESTORE_SCENARIO_EMPLOYEES'
  ) => {
    setBusy(true);
    setNotice(null);
    try {
      const res = await fetch('/api/scenarios/change-management', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ scenario, date: '2026-12-17' }),
      });
      const json = await res.json();
      if (!res.ok) throw new Error(json.error || 'Scenario failed');
      setNotice({
        kind: json.conflictsTriggered > 0 ? 'error' : 'success',
        message: json.message,
      });
      await refresh();
    } catch (err) {
      setNotice({ kind: 'error', message: err instanceof Error ? err.message : 'Error' });
    } finally {
      setBusy(false);
    }
  };

  return (
    <div className="space-y-6">
      <PageHeader
        title="Conflict Center"
        description="Review scheduling conflicts, see what caused them, and assign backup employees."
        actions={
          <div className="flex flex-wrap items-center gap-2">
            {sortedRosters.length > 1 && activeRoster && (
              <NativeSelect
                aria-label="Select roster"
                value={activeRoster.id}
                onChange={(e) => setSelectedRosterId(e.target.value)}
                className="w-56"
              >
                {sortedRosters.map((r) => (
                  <option key={r.id} value={r.id}>
                    {r.title}
                  </option>
                ))}
              </NativeSelect>
            )}
            {!isLockedPublished && openCritical.length > 0 && (
              <Button
                variant="outline"
                disabled={busy || !activeRoster}
                onClick={async () => {
                  if (!activeRoster) return;
                  const targetDates = Array.from(new Set(openCritical.map((c) => c.date))).sort();
                  setRepairDates(targetDates);
                  setRepairOpen(true);
                  setRepairLoading(true);
                  try {
                    const res = await fetch(`/api/rosters/${activeRoster.id}/repair`, {
                      method: 'POST',
                      headers: { 'Content-Type': 'application/json' },
                      body: JSON.stringify({ dates: targetDates, preview: true }),
                    });
                    const json = await res.json();
                    if (!res.ok) throw new Error(json.error || 'Preview failed');
                    setRepairChanges(json.changes ?? []);
                    setRepairUnfilled(json.unfilled ?? []);
                  } catch (err) {
                    setRepairOpen(false);
                    setNotice({
                      kind: 'error',
                      message: err instanceof Error ? err.message : 'Preview failed',
                    });
                  } finally {
                    setRepairLoading(false);
                  }
                }}
              >
                <Wrench className="h-4 w-4" />
                Repair affected days
              </Button>
            )}
            <Button variant="outline" onClick={handleRevalidate} disabled={busy || !activeRoster}>
              <RefreshCw className="h-4 w-4" />
              Check Conflicts
            </Button>
          </div>
        }
      />

      {notice && (
        <StatusNotice
          kind={notice.kind}
          message={notice.message}
          onDismiss={() => setNotice(null)}
        />
      )}

      <Card className="border-slate-200 bg-white">
        <CardHeader className="pb-3">
          <div className="flex items-center gap-2">
            <FlaskConical className="h-4 w-4 text-indigo-600" />
            <CardTitle>Test Unavailability Scenarios (Dec 17)</CardTitle>
          </div>
          <CardDescription>
            Compare how sudden employee unavailability affects a single-employee brand (Aurelia Skincare) vs. a multi-employee brand (Veloce Athletics).
          </CardDescription>
        </CardHeader>
        <CardContent className="flex flex-wrap items-center gap-2.5">
          <Button
            size="sm"
            variant="destructive"
            disabled={busy}
            onClick={() => runScenario('SINGLE_RESOURCE_UNAVAILABLE')}
          >
            1. Single-Employee Brand (Aurelia Skincare)
          </Button>
          <Button
            size="sm"
            variant="outline"
            disabled={busy}
            onClick={() => runScenario('MULTI_RESOURCE_UNAVAILABLE')}
          >
            2. Multi-Employee Brand (Veloce Athletics)
          </Button>
          <Button
            size="sm"
            variant="ghost"
            disabled={busy}
            onClick={() => runScenario('RESTORE_SCENARIO_EMPLOYEES')}
          >
            <RotateCcw className="h-3.5 w-3.5" />
            Reset Test
          </Button>
        </CardContent>
      </Card>

      <div className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
        <div className="flex flex-wrap gap-2">
          <Button
            size="sm"
            variant={filterTab === 'ALL_OPEN' ? 'default' : 'outline'}
            onClick={() => setFilterTab('ALL_OPEN')}
          >
            All Open ({openCritical.length + openWarning.length})
          </Button>
          <Button
            size="sm"
            variant={filterTab === 'CRITICAL' ? 'destructive' : 'outline'}
            onClick={() => setFilterTab('CRITICAL')}
          >
            Critical ({openCritical.length})
          </Button>
          <Button
            size="sm"
            variant={filterTab === 'WARNING' ? 'default' : 'outline'}
            onClick={() => setFilterTab('WARNING')}
          >
            Warnings ({openWarning.length})
          </Button>
          <Button
            size="sm"
            variant={filterTab === 'RESOLVED' ? 'default' : 'outline'}
            onClick={() => setFilterTab('RESOLVED')}
          >
            Acknowledged ({resolvedList.length})
          </Button>
        </div>

        <div className="relative w-full sm:w-72">
          <Search className="absolute left-3 top-2.5 h-4 w-4 text-slate-400" />
          <Input
            placeholder="Filter by brand, employee, date..."
            value={search}
            onChange={(e) => setSearch(e.target.value)}
            className="pl-9"
          />
        </div>
      </div>

      {filtered.length === 0 ? (
        <EmptyState
          title="No conflicts in this view"
          description="No scheduling conflicts match the current severity or status filter."
        />
      ) : (
        <div className="space-y-3">
          {filtered.map((c) => {
            const emp = c.employeeId ? empMap.get(c.employeeId) : undefined;
            const brand = c.brandId ? brandMap.get(c.brandId) : undefined;
            const proc = c.processId ? procMap.get(c.processId) : undefined;
            const canFindBackup = Boolean(
              c.brandId && c.processId && c.status === 'OPEN' && !isLockedPublished
            );

            return (
              <Card
                key={c.id}
                className={
                  c.status === 'RESOLVED'
                    ? 'border-slate-200 bg-slate-50/70'
                    : c.severity === 'CRITICAL'
                      ? 'border-rose-200'
                      : 'border-amber-200'
                }
              >
                <CardContent className="p-4">
                  <div className="flex flex-col gap-3 lg:flex-row lg:items-start lg:justify-between">
                    <div className="space-y-2">
                      <div className="flex flex-wrap items-center gap-2">
                        <Badge
                          variant={
                            c.status === 'RESOLVED'
                              ? 'success'
                              : c.severity === 'CRITICAL'
                                ? 'danger'
                                : 'warning'
                          }
                        >
                          {c.severity === 'CRITICAL' ? (
                            <ShieldAlert className="h-3 w-3" />
                          ) : (
                            <AlertTriangle className="h-3 w-3" />
                          )}
                          {c.severity}
                        </Badge>
                        <Badge variant="outline">{c.date}</Badge>
                        <Badge variant="secondary">{c.type.replace(/_/g, ' ')}</Badge>
                        {c.status === 'RESOLVED' && <Badge variant="success">ACKNOWLEDGED</Badge>}
                      </div>

                      <h3 className="text-sm font-bold text-slate-900">{c.title}</h3>
                      <p className="text-xs text-slate-700">
                        <strong className="text-slate-800">Issue:</strong> {c.description}
                      </p>

                      <div className="flex flex-wrap gap-3 text-xs text-slate-600">
                        {brand && (
                          <span>
                            <strong>Brand:</strong> {brand.name}
                          </span>
                        )}
                        {proc && (
                          <span>
                            <strong>Process:</strong> {proc.name}
                          </span>
                        )}
                        {emp && (
                          <span>
                            <strong>Employee:</strong> {emp.fullName}
                          </span>
                        )}
                      </div>

                      <div className="rounded-md border border-slate-200 bg-slate-50 p-2.5 text-xs space-y-1">
                        <p>
                          <strong className="text-slate-700">Reason:</strong>{' '}
                          <span className="text-slate-600">{c.reason}</span>
                        </p>
                        <p>
                          <strong className="text-indigo-700">Next step:</strong>{' '}
                          <span className="text-slate-700">{c.suggestedResolution}</span>
                        </p>
                      </div>

                      <div className="flex flex-wrap items-center gap-3 pt-1 text-xs">
                        {c.brandId && (
                          <Link
                            href={`/roster?view=brand&brandId=${c.brandId}`}
                            className="inline-flex items-center gap-1 font-medium text-indigo-600 hover:text-indigo-700"
                          >
                            View Brand in Roster <ArrowRight className="h-3 w-3" />
                          </Link>
                        )}
                        {c.employeeId && (
                          <Link
                            href={`/roster?view=employee&employeeId=${c.employeeId}`}
                            className="inline-flex items-center gap-1 font-medium text-indigo-600 hover:text-indigo-700"
                          >
                            View Employee Schedule <ArrowRight className="h-3 w-3" />
                          </Link>
                        )}
                        {c.type === 'LEAVE_CONFLICT' && (
                          <Link
                            href="/leaves"
                            className="inline-flex items-center gap-1 font-medium text-indigo-600 hover:text-indigo-700"
                          >
                            Open Leaves &amp; Holidays <ArrowRight className="h-3 w-3" />
                          </Link>
                        )}
                      </div>
                    </div>

                    <div className="flex shrink-0 flex-wrap items-center gap-2">
                      {canFindBackup && (
                        <Button
                          size="sm"
                          onClick={() => openBackupFinder(c)}
                          disabled={busy || isLockedPublished}
                          title={
                            isLockedPublished
                              ? 'Published roster is locked. Generate a new draft version in Monthly Roster to assign backups.'
                              : 'Find eligible backup candidates for this date'
                          }
                        >
                          <UserPlus className="h-3.5 w-3.5" />
                          Find Backup Resource
                        </Button>
                      )}
                      {c.severity === 'WARNING' &&
                        (c.status === 'OPEN' ? (
                          <Button
                            size="sm"
                            variant="outline"
                            disabled={busy}
                            onClick={() => handleUpdateConflictStatus(c, 'RESOLVED')}
                          >
                            <CheckCircle2 className="h-3.5 w-3.5 text-emerald-600" />
                            Acknowledge
                          </Button>
                        ) : (
                          <Button
                            size="sm"
                            variant="ghost"
                            disabled={busy}
                            onClick={() => handleUpdateConflictStatus(c, 'OPEN')}
                          >
                            Reopen
                          </Button>
                        ))}
                    </div>
                  </div>
                </CardContent>
              </Card>
            );
          })}
        </div>
      )}

      <Dialog
        open={Boolean(backupTarget)}
        onOpenChange={(o) => {
          if (!o) {
            setBackupTarget(null);
            setBackupError(null);
          }
        }}
      >
        <DialogContent className="max-w-2xl">
          <DialogHeader>
            <DialogTitle>Assign Backup Employee</DialogTitle>
            <DialogDescription>
              {backupTarget &&
                `Eligible employees for ${
                  brandMap.get(backupTarget.brandId ?? '')?.name ?? ''
                } (${procMap.get(backupTarget.processId ?? '')?.shortCode ?? ''}) on ${
                  backupTarget.date
                }.`}
            </DialogDescription>
          </DialogHeader>

          {backupError && (
            <StatusNotice
              kind="error"
              message={backupError}
              onDismiss={() => setBackupError(null)}
            />
          )}

          {loadingCandidates ? (
            <LoadingState message="Finding eligible backup employees..." />
          ) : candidates.length === 0 ? (
            <EmptyState
              title="No eligible backup resources found"
              description="All active employees are either on leave, unavailable, or at maximum shift capacity on this date."
            />
          ) : (
            <div className="space-y-2.5 max-h-[55vh] overflow-y-auto pr-1">
              {candidates.slice(0, 10).map((cand) => (
                <div
                  key={cand.employee.id}
                  className="flex flex-col gap-2 rounded-lg border border-slate-200 p-3 sm:flex-row sm:items-center sm:justify-between"
                >
                  <div>
                    <div className="flex items-center gap-2">
                      <span className="text-sm font-semibold text-slate-900">
                        {cand.employee.fullName}
                      </span>
                      <Badge variant="outline">{cand.employee.employeeCode}</Badge>
                      {cand.isSamePod && <Badge variant="default">Same Pod</Badge>}
                      {cand.hasSkillMatch && <Badge variant="success">Skill Match</Badge>}
                    </div>
                    <p className="mt-1 text-xs text-slate-500">
                      Status on date: <strong>{cand.currentDayStatus}</strong> · Monthly shifts:{' '}
                      {cand.monthlyWorkingDays}
                    </p>
                    <p className="mt-0.5 text-[11px] text-slate-600">{cand.reasons.join(' · ')}</p>
                  </div>
                  <Button
                    size="sm"
                    disabled={busy}
                    onClick={() => handleAssignBackup(cand.employee.id)}
                  >
                    Assign Coverage
                  </Button>
                </div>
              ))}
            </div>
          )}

          <DialogFooter>
            <Button variant="outline" onClick={() => setBackupTarget(null)}>
              Close
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>

      {activeRoster && (
        <RepairDialog
          open={repairOpen}
          onOpenChange={setRepairOpen}
          rosterTitle={activeRoster.title}
          dates={repairDates}
          loading={repairLoading}
          applying={busy}
          changes={repairChanges}
          unfilled={repairUnfilled}
          onApply={async () => {
            setBusy(true);
            try {
              const res = await fetch(`/api/rosters/${activeRoster.id}/repair`, {
                method: 'POST',
                headers: { 'Content-Type': 'application/json' },
                body: JSON.stringify({ dates: repairDates, preview: false }),
              });
              const json = await res.json();
              if (!res.ok) throw new Error(json.error || 'Repair failed');
              setRepairOpen(false);
              setNotice({
                kind: 'success',
                message: `Applied ${json.changes?.length ?? 0} targeted repair(s) and revalidated ${activeRoster.title}.`,
              });
              await refresh();
            } catch (err) {
              setNotice({
                kind: 'error',
                message: err instanceof Error ? err.message : 'Repair failed',
              });
            } finally {
              setBusy(false);
            }
          }}
        />
      )}
    </div>
  );
}
