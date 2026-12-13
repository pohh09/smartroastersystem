'use client';

import * as React from 'react';
import Link from 'next/link';
import { CalendarDays, Pencil, Plus, Search, Trash2 } from 'lucide-react';
import { PageHeader } from '@/components/layout/PageHeader';
import { Badge } from '@/components/ui/badge';
import { Button } from '@/components/ui/button';
import { Card, CardContent } from '@/components/ui/card';
import {
  ConfirmDialog,
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from '@/components/ui/dialog';
import { ContextBanner, InfoTip } from '@/components/ui/help';
import { Input, NativeSelect, Textarea } from '@/components/ui/input';
import { EmptyState, ErrorState, LoadingState, StatusNotice } from '@/components/ui/states';
import {
  Table,
  TableBody,
  TableCell,
  TableHead,
  TableHeader,
  TableRow,
} from '@/components/ui/table';
import type { Brand, BrandResourceType, BrandStatus, OperatingPattern } from '@/lib/domain/types';
import { useRosterSnapshot } from '@/lib/hooks/useRosterSnapshot';
import { OPERATING_PATTERN_LABELS } from '@/lib/utils';

export default function BrandsPage() {
  const { snapshot, loading, error, refresh } = useRosterSnapshot();
  const [search, setSearch] = React.useState('');
  const [typeFilter, setTypeFilter] = React.useState('ALL');
  const [podFilter, setPodFilter] = React.useState('ALL');
  const [notice, setNotice] = React.useState<{ kind: 'success' | 'error'; message: string } | null>(null);

  const [dialogOpen, setDialogOpen] = React.useState(false);
  const [editing, setEditing] = React.useState<Brand | null>(null);
  const [deactivateTarget, setDeactivateTarget] = React.useState<Brand | null>(null);
  const [saving, setSaving] = React.useState(false);

  const [brandCode, setBrandCode] = React.useState('');
  const [name, setName] = React.useState('');
  const [description, setDescription] = React.useState('');
  const [podId, setPodId] = React.useState('');
  const [resourceType, setResourceType] = React.useState<BrandResourceType>('SINGLE_RESOURCE');
  const [defaultOperatingPattern, setDefaultOperatingPattern] =
    React.useState<OperatingPattern>('PUBLIC_HOLIDAYS_OFF');
  const [status, setStatus] = React.useState<BrandStatus>('ACTIVE');

  if (loading) return <LoadingState message="Loading client brands..." />;
  if (error || !snapshot) return <ErrorState message={error ?? 'Failed to load'} onRetry={refresh} />;

  const podMap = new Map(snapshot.pods.map((p) => [p.id, p]));
  const empMap = new Map(snapshot.employees.map((e) => [e.id, e]));

  const filtered = snapshot.brands.filter((b) => {
    const q = search.toLowerCase();
    const matchesSearch =
      !q || b.name.toLowerCase().includes(q) || b.brandCode.toLowerCase().includes(q);
    const matchesType = typeFilter === 'ALL' || b.resourceType === typeFilter;
    const matchesPod = podFilter === 'ALL' || b.podId === podFilter;
    return matchesSearch && matchesType && matchesPod;
  });

  const singleCount = snapshot.brands.filter((b) => b.resourceType === 'SINGLE_RESOURCE').length;
  const multiCount = snapshot.brands.length - singleCount;

  const openCreate = () => {
    setEditing(null);
    setBrandCode(`BRD-${String(snapshot.brands.length + 1).padStart(3, '0')}`);
    setName('');
    setDescription('');
    setPodId(snapshot.pods[0]?.id ?? '');
    setResourceType('SINGLE_RESOURCE');
    setDefaultOperatingPattern('PUBLIC_HOLIDAYS_OFF');
    setStatus('ACTIVE');
    setDialogOpen(true);
  };

  const openEdit = (brand: Brand) => {
    setEditing(brand);
    setBrandCode(brand.brandCode);
    setName(brand.name);
    setDescription(brand.description);
    setPodId(brand.podId);
    setResourceType(brand.resourceType);
    setDefaultOperatingPattern(brand.defaultOperatingPattern);
    setStatus(brand.status);
    setDialogOpen(true);
  };

  const handleSave = async (e: React.FormEvent) => {
    e.preventDefault();
    setSaving(true);
    try {
      const res = await fetch(editing ? `/api/brands/${editing.id}` : '/api/brands', {
        method: editing ? 'PATCH' : 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          brandCode,
          name,
          description,
          podId,
          resourceType,
          defaultOperatingPattern,
          status,
        }),
      });
      const json = await res.json();
      if (!res.ok) throw new Error(json.error || 'Failed to save brand');
      setDialogOpen(false);
      setNotice({
        kind: 'success',
        message: editing
          ? `Updated ${name} successfully.`
          : `Created ${name} with default Customer Support process.`,
      });
      await refresh();
    } catch (err) {
      setNotice({
        kind: 'error',
        message: err instanceof Error ? err.message : 'Save failed',
      });
    } finally {
      setSaving(false);
    }
  };

  const handleDeactivate = async () => {
    if (!deactivateTarget) return;
    setSaving(true);
    try {
      const res = await fetch(`/api/brands/${deactivateTarget.id}`, { method: 'DELETE' });
      if (!res.ok) throw new Error('Failed to deactivate brand');
      setNotice({ kind: 'success', message: `${deactivateTarget.name} marked Inactive.` });
      setDeactivateTarget(null);
      await refresh();
    } catch (err) {
      setNotice({
        kind: 'error',
        message: err instanceof Error ? err.message : 'Failed to deactivate',
      });
    } finally {
      setSaving(false);
    }
  };

  return (
    <div className="space-y-6">
      <PageHeader
        title="D2C Brands"
        description={`Managing ${snapshot.brands.length} client brands (${singleCount} single-resource, ${multiCount} multi-resource).`}
        actions={
          <Button onClick={openCreate}>
            <Plus className="h-4 w-4" />
            Add Brand
          </Button>
        }
      />

      <ContextBanner
        title="Single-Resource vs. Multi-Resource Staffing Models"
        description="Single-Resource brands (~80% of accounts) have 1 dedicated Primary operator handling all brand processes — if that operator is away, a Critical coverage gap is raised until a backup is assigned. Multi-Resource brands (~20%) have 2–3+ operators sharing coverage."
      />

      {notice && (
        <StatusNotice
          kind={notice.kind}
          message={notice.message}
          onDismiss={() => setNotice(null)}
        />
      )}

      <Card>
        <CardContent className="grid grid-cols-1 gap-3 p-4 md:grid-cols-3">
          <div className="relative">
            <Search className="absolute left-3 top-2.5 h-4 w-4 text-slate-400" />
            <Input
              placeholder="Search brand name or ID..."
              value={search}
              onChange={(e) => setSearch(e.target.value)}
              className="pl-9"
            />
          </div>
          <NativeSelect value={typeFilter} onChange={(e) => setTypeFilter(e.target.value)}>
            <option value="ALL">All Staffing Models</option>
            <option value="SINGLE_RESOURCE">Single-Resource (1 Dedicated)</option>
            <option value="MULTI_RESOURCE">Multi-Resource (2–3+ Staff)</option>
          </NativeSelect>
          <NativeSelect value={podFilter} onChange={(e) => setPodFilter(e.target.value)}>
            <option value="ALL">All Pods</option>
            {snapshot.pods.map((p) => (
              <option key={p.id} value={p.id}>
                {p.podCode} — {p.name}
              </option>
            ))}
          </NativeSelect>
        </CardContent>
      </Card>

      <Card>
        <CardContent className="p-0">
          {filtered.length === 0 ? (
            <div className="p-6">
              <EmptyState
                title="No brands match filters"
                description="Clear filters or add a new D2C client brand."
                action={
                  <Button
                    size="sm"
                    variant="outline"
                    onClick={() => {
                      setSearch('');
                      setTypeFilter('ALL');
                      setPodFilter('ALL');
                    }}
                  >
                    Clear Filters
                  </Button>
                }
              />
            </div>
          ) : (
            <Table>
              <TableHeader>
                <TableRow>
                  <TableHead>Brand</TableHead>
                  <TableHead>Pod</TableHead>
                  <TableHead>
                    <span className="inline-flex items-center gap-1">
                      Staffing Model
                      <InfoTip text="Backup assignments are displayed for visibility but are not counted as Primary dedicated operators." />
                    </span>
                  </TableHead>
                  <TableHead>Assigned Employees</TableHead>
                  <TableHead>Processes & Calendars</TableHead>
                  <TableHead>Status</TableHead>
                  <TableHead className="text-right">Actions</TableHead>
                </TableRow>
              </TableHeader>
              <TableBody>
                {filtered.map((brand) => {
                  const brandProcs = snapshot.processes.filter(
                    (p) => p.brandId === brand.id && p.status === 'ACTIVE'
                  );
                  const brandAssignments = snapshot.assignments.filter(
                    (a) => a.brandId === brand.id && a.status === 'ACTIVE'
                  );
                  const tierRank = { PRIMARY: 0, SECONDARY: 1, BACKUP: 2 } as const;
                  const empTiers = new Map<string, 'PRIMARY' | 'SECONDARY' | 'BACKUP'>();
                  for (const a of brandAssignments) {
                    const prev = empTiers.get(a.employeeId);
                    if (!prev || tierRank[a.allocationType] < tierRank[prev]) {
                      empTiers.set(a.employeeId, a.allocationType);
                    }
                  }
                  const assignedEmployees = Array.from(empTiers.entries())
                    .map(([eid, tier]) => ({
                      emp: empMap.get(eid),
                      tier,
                    }))
                    .filter((item): item is { emp: NonNullable<typeof item.emp>; tier: typeof item.tier } =>
                      Boolean(item.emp)
                    )
                    .sort((a, b) => tierRank[a.tier] - tierRank[b.tier]);

                  const primaryOperatorCount = assignedEmployees.filter(
                    (item) => item.tier === 'PRIMARY'
                  ).length;

                  return (
                    <TableRow key={brand.id}>
                      <TableCell>
                        <div className="font-semibold text-slate-900">{brand.name}</div>
                        <div className="text-xs text-slate-500">
                          {brand.brandCode} · {brand.description}
                        </div>
                      </TableCell>
                      <TableCell>
                        <span className="text-xs font-medium text-slate-700">
                          {podMap.get(brand.podId)?.podCode ?? brand.podId}
                        </span>
                      </TableCell>
                      <TableCell>
                        <Badge
                          variant={
                            brand.resourceType === 'SINGLE_RESOURCE' ? 'warning' : 'purple'
                          }
                        >
                          {brand.resourceType === 'SINGLE_RESOURCE'
                            ? 'Single-Resource'
                            : 'Multi-Resource'}
                        </Badge>
                        <div className="mt-1 text-[11px] text-slate-500">
                          {primaryOperatorCount} primary{' '}
                          {primaryOperatorCount === 1 ? 'operator' : 'operators'}
                        </div>
                      </TableCell>
                      <TableCell>
                        <div className="flex flex-wrap gap-1 max-w-[260px]">
                          {assignedEmployees.length === 0 ? (
                            <span className="text-xs text-rose-600">Unassigned</span>
                          ) : (
                            assignedEmployees.map(({ emp, tier }) => (
                              <Badge
                                key={emp.id}
                                variant={
                                  tier === 'PRIMARY'
                                    ? 'default'
                                    : tier === 'SECONDARY'
                                      ? 'purple'
                                      : 'outline'
                                }
                              >
                                {emp.fullName}
                                {tier !== 'PRIMARY'
                                  ? ` (${tier === 'SECONDARY' ? 'Secondary' : 'Backup'})`
                                  : ''}
                              </Badge>
                            ))
                          )}
                        </div>
                      </TableCell>
                      <TableCell>
                        <div className="space-y-1">
                          {brandProcs.map((proc) => {
                            const rule = snapshot.workingRules.find(
                              (r) => r.processId === proc.id
                            );
                            return (
                              <div key={proc.id} className="text-xs text-slate-600">
                                <span className="font-semibold text-slate-800">
                                  {proc.shortCode}
                                </span>
                                : {rule ? OPERATING_PATTERN_LABELS[rule.operatingPattern] : 'Default'}{' '}
                                (min {rule?.minDailyStaffing ?? 1})
                              </div>
                            );
                          })}
                        </div>
                      </TableCell>
                      <TableCell>
                        <Badge variant={brand.status === 'ACTIVE' ? 'success' : 'secondary'}>
                          {brand.status}
                        </Badge>
                      </TableCell>
                      <TableCell className="text-right">
                        <div className="inline-flex items-center gap-1">
                          <Button
                            size="sm"
                            variant="ghost"
                            aria-label={`View ${brand.name} coverage`}
                            title={`Inspect ${brand.name} monthly coverage`}
                            asChild
                          >
                            <Link href={`/roster?view=brand&brandId=${brand.id}`}>
                              <CalendarDays className="h-3.5 w-3.5" />
                            </Link>
                          </Button>
                          <Button
                            size="sm"
                            variant="ghost"
                            aria-label={`Edit ${brand.name}`}
                            title={`Edit ${brand.name}`}
                            onClick={() => openEdit(brand)}
                          >
                            <Pencil className="h-3.5 w-3.5" />
                            Edit
                          </Button>
                          {brand.status === 'ACTIVE' && (
                            <Button
                              size="sm"
                              variant="ghost"
                              aria-label={`Deactivate ${brand.name}`}
                              title={`Deactivate ${brand.name}`}
                              onClick={() => setDeactivateTarget(brand)}
                              className="text-rose-600"
                            >
                              <Trash2 className="h-3.5 w-3.5" />
                            </Button>
                          )}
                        </div>
                      </TableCell>
                    </TableRow>
                  );
                })}
              </TableBody>
            </Table>
          )}
        </CardContent>
      </Card>

      <Dialog open={dialogOpen} onOpenChange={setDialogOpen}>
        <DialogContent>
          <DialogHeader>
            <DialogTitle>{editing ? `Edit ${editing.name}` : 'Add D2C Brand'}</DialogTitle>
            <DialogDescription>
              Configure client brand metadata, pod ownership, and default operating calendar.
            </DialogDescription>
          </DialogHeader>
          <form onSubmit={handleSave} className="space-y-4">
            <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
              <div>
                <label className="mb-1 block text-xs font-medium text-slate-700">Brand ID</label>
                <Input
                  required
                  value={brandCode}
                  onChange={(e) => setBrandCode(e.target.value)}
                  disabled={Boolean(editing)}
                />
              </div>
              <div>
                <label className="mb-1 block text-xs font-medium text-slate-700">Brand Name</label>
                <Input
                  required
                  placeholder="e.g. Aura Botanics"
                  value={name}
                  onChange={(e) => setName(e.target.value)}
                />
              </div>
              <div>
                <label className="mb-1 block text-xs font-medium text-slate-700">Pod</label>
                <NativeSelect value={podId} onChange={(e) => setPodId(e.target.value)}>
                  {snapshot.pods.map((p) => (
                    <option key={p.id} value={p.id}>
                      {p.podCode} — {p.name}
                    </option>
                  ))}
                </NativeSelect>
              </div>
              <div>
                <label className="mb-1 block text-xs font-medium text-slate-700">
                  Staffing Model
                </label>
                <NativeSelect
                  value={resourceType}
                  onChange={(e) => setResourceType(e.target.value as BrandResourceType)}
                >
                  <option value="SINGLE_RESOURCE">Single-Resource</option>
                  <option value="MULTI_RESOURCE">Multi-Resource</option>
                </NativeSelect>
              </div>
              <div>
                <label className="mb-1 block text-xs font-medium text-slate-700">
                  Default Working Calendar
                </label>
                <NativeSelect
                  value={defaultOperatingPattern}
                  onChange={(e) =>
                    setDefaultOperatingPattern(e.target.value as OperatingPattern)
                  }
                >
                  <option value="365_DAYS">365 Days (All days)</option>
                  <option value="PUBLIC_HOLIDAYS_OFF">Daily (Public Holidays Off)</option>
                  <option value="SUNDAYS_AND_HOLIDAYS_OFF">Sundays & Holidays Off</option>
                </NativeSelect>
              </div>
              <div>
                <label className="mb-1 block text-xs font-medium text-slate-700">Status</label>
                <NativeSelect
                  value={status}
                  onChange={(e) => setStatus(e.target.value as BrandStatus)}
                >
                  <option value="ACTIVE">Active</option>
                  <option value="INACTIVE">Inactive</option>
                </NativeSelect>
              </div>
            </div>
            <div>
              <label className="mb-1 block text-xs font-medium text-slate-700">Description</label>
              <Textarea
                value={description}
                onChange={(e) => setDescription(e.target.value)}
              />
            </div>
            <DialogFooter>
              <Button type="button" variant="outline" onClick={() => setDialogOpen(false)}>
                Cancel
              </Button>
              <Button type="submit" disabled={saving}>
                {saving ? 'Saving...' : editing ? 'Save Changes' : 'Create Brand'}
              </Button>
            </DialogFooter>
          </form>
        </DialogContent>
      </Dialog>

      <ConfirmDialog
        open={Boolean(deactivateTarget)}
        onOpenChange={(o) => !o && setDeactivateTarget(null)}
        title={`Deactivate ${deactivateTarget?.name}?`}
        description="Inactive brands are excluded from future staffing requirements and active rosters are revalidated."
        confirmLabel="Deactivate"
        destructive
        loading={saving}
        onConfirm={handleDeactivate}
      />
    </div>
  );
}
