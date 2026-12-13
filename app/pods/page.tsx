'use client';

import * as React from 'react';
import Link from 'next/link';
import { Crown, Pencil, Plus, Users } from 'lucide-react';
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
import { ContextBanner, InfoTip } from '@/components/ui/help';
import { Input, NativeSelect, Textarea } from '@/components/ui/input';
import { ErrorState, LoadingState, StatusNotice } from '@/components/ui/states';
import type { Pod } from '@/lib/domain/types';
import { useRosterSnapshot } from '@/lib/hooks/useRosterSnapshot';
import { getRequiredStaffingForDate, isOperatingDay } from '@/lib/scheduling/calendar';
import { getMonthDates } from '@/lib/utils';

export default function PodsPage() {
  const { snapshot, loading, error, refresh } = useRosterSnapshot();
  const [notice, setNotice] = React.useState<{ kind: 'success' | 'error'; message: string } | null>(null);
  const [dialogOpen, setDialogOpen] = React.useState(false);
  const [editing, setEditing] = React.useState<Pod | null>(null);
  const [saving, setSaving] = React.useState(false);

  const [podCode, setPodCode] = React.useState('');
  const [name, setName] = React.useState('');
  const [description, setDescription] = React.useState('');
  const [leadEmployeeId, setLeadEmployeeId] = React.useState('');

  if (loading) return <LoadingState message="Loading operational pods..." />;
  if (error || !snapshot) return <ErrorState message={error ?? 'Failed to load'} onRetry={refresh} />;

  const empMap = new Map(snapshot.employees.map((e) => [e.id, e]));
  const latestRoster =
    [...snapshot.rosters].sort((a, b) =>
      b.year !== a.year ? b.year - a.year : b.month - a.month
    )[0] ?? null;
  const monthDates = latestRoster ? getMonthDates(latestRoster.year, latestRoster.month) : [];
  const rulesByProc = new Map(snapshot.workingRules.map((r) => [r.processId, r]));

  const openCreate = () => {
    setEditing(null);
    setPodCode(`POD-${snapshot.pods.length + 1}`);
    setName('');
    setDescription('');
    setLeadEmployeeId(snapshot.employees[0]?.id ?? '');
    setDialogOpen(true);
  };

  const openEdit = (pod: Pod) => {
    setEditing(pod);
    setPodCode(pod.podCode);
    setName(pod.name);
    setDescription(pod.description);
    setLeadEmployeeId(pod.leadEmployeeId ?? '');
    setDialogOpen(true);
  };

  const handleSave = async (e: React.FormEvent) => {
    e.preventDefault();
    setSaving(true);
    try {
      const res = await fetch(editing ? `/api/pods/${editing.id}` : '/api/pods', {
        method: editing ? 'PATCH' : 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          podCode,
          name,
          description,
          leadEmployeeId: leadEmployeeId || null,
        }),
      });
      const json = await res.json();
      if (!res.ok) throw new Error(json.error || 'Failed to save pod');
      setDialogOpen(false);
      setNotice({ kind: 'success', message: `${name} saved successfully.` });
      await refresh();
    } catch (err) {
      setNotice({ kind: 'error', message: err instanceof Error ? err.message : 'Save failed' });
    } finally {
      setSaving(false);
    }
  };

  return (
    <div className="space-y-6">
      <PageHeader
        title="Pods & Team Leads"
        description="Operational teams grouping client brands, pod leads, and specialists with pod-wise coverage tracking."
        actions={
          <Button onClick={openCreate}>
            <Plus className="h-4 w-4" />
            Add Pod
          </Button>
        }
      />

      <ContextBanner
        title="What Is a Pod?"
        description="A Pod is an operational team with one designated Pod Lead overseeing a portfolio of D2C brands and assigned agents. Pod Coverage % tracks how many required brand-process slots in that pod are staffed across the active monthly roster."
      />

      {notice && (
        <StatusNotice
          kind={notice.kind}
          message={notice.message}
          onDismiss={() => setNotice(null)}
        />
      )}

      <div className="grid grid-cols-1 gap-6 lg:grid-cols-2">
        {snapshot.pods.map((pod) => {
          const members = snapshot.employees.filter(
            (e) => e.podId === pod.id && e.employmentStatus !== 'INACTIVE'
          );
          const podBrands = snapshot.brands.filter(
            (b) => b.podId === pod.id && b.status === 'ACTIVE'
          );
          const lead = pod.leadEmployeeId ? empMap.get(pod.leadEmployeeId) : undefined;

          // Compute pod coverage %
          let reqSlots = 0;
          let filledSlots = 0;
          if (latestRoster) {
            const rosterEntries = snapshot.rosterEntries.filter(
              (e) => e.rosterId === latestRoster.id && e.status === 'WORKING'
            );
            const podProcs = snapshot.processes.filter(
              (p) => podBrands.some((b) => b.id === p.brandId) && p.status === 'ACTIVE'
            );
            for (const d of monthDates) {
              const dayWorking = rosterEntries.filter((e) => e.date === d);
              for (const proc of podProcs) {
                const rule = rulesByProc.get(proc.id);
                if (!rule || !isOperatingDay(d, rule.operatingPattern, snapshot.publicHolidays)) {
                  continue;
                }
                const req = getRequiredStaffingForDate(d, rule, snapshot.publicHolidays);
                reqSlots += req;
                const cnt = dayWorking.filter((e) =>
                  e.allocations.some((a) => a.processId === proc.id)
                ).length;
                filledSlots += Math.min(cnt, req);
              }
            }
          }
          const coveragePct =
            reqSlots === 0 ? 100 : Math.round((filledSlots / reqSlots) * 1000) / 10;

          return (
            <Card key={pod.id}>
              <CardHeader className="flex flex-row items-start justify-between space-y-0">
                <div>
                  <div className="flex items-center gap-2">
                    <Badge variant="default">{pod.podCode}</Badge>
                    <CardTitle>{pod.name}</CardTitle>
                  </div>
                  <CardDescription className="mt-1.5">{pod.description}</CardDescription>
                </div>
                <Button
                  size="sm"
                  variant="ghost"
                  aria-label={`Edit ${pod.name}`}
                  title={`Edit ${pod.name}`}
                  onClick={() => openEdit(pod)}
                >
                  <Pencil className="h-3.5 w-3.5" />
                  Edit
                </Button>
              </CardHeader>
              <CardContent className="space-y-4">
                <div className="grid grid-cols-3 gap-3 rounded-lg border border-slate-200 bg-slate-50 p-3 text-xs">
                  <div>
                    <span className="text-slate-500">Pod Lead</span>
                    <p className="mt-0.5 font-semibold text-slate-900 flex items-center gap-1">
                      <Crown className="h-3.5 w-3.5 text-amber-500" />
                      {lead?.fullName ?? 'Unassigned'}
                    </p>
                  </div>
                  <div>
                    <span className="text-slate-500">Team Size</span>
                    <p className="mt-0.5 font-semibold text-slate-900 flex items-center gap-1">
                      <Users className="h-3.5 w-3.5 text-indigo-600" />
                      {members.length} members
                    </p>
                  </div>
                  <div>
                    <span className="flex items-center gap-1 text-slate-500">
                      Pod Coverage
                      <InfoTip text="Share of required brand-process slots within this pod covered in the latest monthly roster." />
                    </span>
                    <p
                      className={`mt-0.5 font-bold ${
                        coveragePct < 100 ? 'text-rose-600' : 'text-emerald-600'
                      }`}
                    >
                      {coveragePct}%
                    </p>
                  </div>
                </div>

                <div>
                  <h4 className="mb-2 text-xs font-semibold uppercase tracking-wider text-slate-500">
                    Managed Brands ({podBrands.length})
                  </h4>
                  <div className="flex flex-wrap gap-1.5">
                    {podBrands.length === 0 ? (
                      <span className="text-xs text-slate-400">No brands assigned to this pod yet.</span>
                    ) : (
                      podBrands.map((b) => (
                        <Badge
                          key={b.id}
                          variant={b.resourceType === 'SINGLE_RESOURCE' ? 'outline' : 'purple'}
                        >
                          {b.name}
                        </Badge>
                      ))
                    )}
                  </div>
                </div>

                <div>
                  <h4 className="mb-2 text-xs font-semibold uppercase tracking-wider text-slate-500">
                    Pod Members ({members.length})
                  </h4>
                  <div className="flex flex-wrap gap-1.5">
                    {members.length === 0 ? (
                      <span className="text-xs text-slate-400">No active members in this pod yet.</span>
                    ) : (
                      members.map((m) => (
                        <Badge
                          key={m.id}
                          variant={m.id === pod.leadEmployeeId ? 'default' : 'secondary'}
                        >
                          {m.fullName}
                          {m.id === pod.leadEmployeeId ? ' (Lead)' : ''}
                        </Badge>
                      ))
                    )}
                  </div>
                </div>

                <div className="pt-1">
                  <Button variant="outline" size="sm" asChild>
                    <Link href={`/roster?view=pod&podId=${pod.id}`}>
                      View Pod Roster Schedule
                    </Link>
                  </Button>
                </div>
              </CardContent>
            </Card>
          );
        })}
      </div>

      <Dialog open={dialogOpen} onOpenChange={setDialogOpen}>
        <DialogContent>
          <DialogHeader>
            <DialogTitle>{editing ? `Edit ${editing.name}` : 'Create Operational Pod'}</DialogTitle>
            <DialogDescription>Assign a pod lead and configure pod metadata.</DialogDescription>
          </DialogHeader>
          <form onSubmit={handleSave} className="space-y-4">
            <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
              <div>
                <label className="mb-1 block text-xs font-medium text-slate-700">Pod Code</label>
                <Input
                  required
                  value={podCode}
                  onChange={(e) => setPodCode(e.target.value)}
                  disabled={Boolean(editing)}
                />
              </div>
              <div>
                <label className="mb-1 block text-xs font-medium text-slate-700">Pod Name</label>
                <Input required value={name} onChange={(e) => setName(e.target.value)} />
              </div>
            </div>
            <div>
              <label className="mb-1 block text-xs font-medium text-slate-700">Pod Lead</label>
              <NativeSelect
                value={leadEmployeeId}
                onChange={(e) => setLeadEmployeeId(e.target.value)}
              >
                <option value="">Unassigned</option>
                {snapshot.employees.map((emp) => (
                  <option key={emp.id} value={emp.id}>
                    {emp.fullName} ({emp.employeeCode} · {emp.role})
                  </option>
                ))}
              </NativeSelect>
            </div>
            <div>
              <label className="mb-1 block text-xs font-medium text-slate-700">Description</label>
              <Textarea value={description} onChange={(e) => setDescription(e.target.value)} />
            </div>
            <DialogFooter>
              <Button type="button" variant="outline" onClick={() => setDialogOpen(false)}>
                Cancel
              </Button>
              <Button type="submit" disabled={saving}>
                {saving ? 'Saving...' : 'Save Pod'}
              </Button>
            </DialogFooter>
          </form>
        </DialogContent>
      </Dialog>
    </div>
  );
}
