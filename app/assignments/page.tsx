'use client';

import * as React from 'react';
import { Pencil, Plus, Search, Trash2 } from 'lucide-react';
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
import { Input, NativeSelect } from '@/components/ui/input';
import { EmptyState, ErrorState, LoadingState, StatusNotice } from '@/components/ui/states';
import {
  Table,
  TableBody,
  TableCell,
  TableHead,
  TableHeader,
  TableRow,
} from '@/components/ui/table';
import type { AllocationType, Assignment, ShiftType } from '@/lib/domain/types';
import { useRosterSnapshot } from '@/lib/hooks/useRosterSnapshot';

export default function AssignmentsPage() {
  const { snapshot, loading, error, refresh } = useRosterSnapshot();
  const [search, setSearch] = React.useState('');
  const [brandFilter, setBrandFilter] = React.useState('ALL');
  const [tierFilter, setTierFilter] = React.useState('ALL');
  const [statusFilter, setStatusFilter] = React.useState('ALL');
  const [notice, setNotice] = React.useState<{ kind: 'success' | 'error'; message: string } | null>(null);

  const [dialogOpen, setDialogOpen] = React.useState(false);
  const [editing, setEditing] = React.useState<Assignment | null>(null);
  const [deleteTarget, setDeleteTarget] = React.useState<Assignment | null>(null);
  const [saving, setSaving] = React.useState(false);

  const [employeeId, setEmployeeId] = React.useState('');
  const [brandId, setBrandId] = React.useState('');
  const [processId, setProcessId] = React.useState('');
  const [allocationType, setAllocationType] = React.useState<AllocationType>('PRIMARY');
  const [shiftType, setShiftType] = React.useState<ShiftType>('GENERAL');
  const [effectiveFrom, setEffectiveFrom] = React.useState('2026-12-01');
  const [effectiveTo, setEffectiveTo] = React.useState('');
  const [status, setStatus] = React.useState<'ACTIVE' | 'INACTIVE'>('ACTIVE');

  if (loading) return <LoadingState message="Loading employee-brand-process assignments..." />;
  if (error || !snapshot) return <ErrorState message={error ?? 'Failed to load'} onRetry={refresh} />;

  const empMap = new Map(snapshot.employees.map((e) => [e.id, e]));
  const brandMap = new Map(snapshot.brands.map((b) => [b.id, b]));
  const procMap = new Map(snapshot.processes.map((p) => [p.id, p]));

  const filtered = snapshot.assignments.filter((a) => {
    const emp = empMap.get(a.employeeId);
    const brand = brandMap.get(a.brandId);
    const proc = procMap.get(a.processId);
    const q = search.toLowerCase();
    const matchesSearch =
      !q ||
      (emp?.fullName.toLowerCase().includes(q) ?? false) ||
      (brand?.name.toLowerCase().includes(q) ?? false) ||
      (proc?.name.toLowerCase().includes(q) ?? false);
    const matchesBrand = brandFilter === 'ALL' || a.brandId === brandFilter;
    const matchesTier = tierFilter === 'ALL' || a.allocationType === tierFilter;
    const matchesStatus = statusFilter === 'ALL' || a.status === statusFilter;
    return matchesSearch && matchesBrand && matchesTier && matchesStatus;
  });

  const openCreate = () => {
    const defaultBrand = snapshot.brands[0];
    const defaultProc = snapshot.processes.find((p) => p.brandId === defaultBrand?.id);
    setEditing(null);
    setEmployeeId(snapshot.employees[0]?.id ?? '');
    setBrandId(defaultBrand?.id ?? '');
    setProcessId(defaultProc?.id ?? '');
    setAllocationType('PRIMARY');
    setShiftType('GENERAL');
    setEffectiveFrom('2026-12-01');
    setEffectiveTo('');
    setStatus('ACTIVE');
    setDialogOpen(true);
  };

  const openEdit = (assignment: Assignment) => {
    setEditing(assignment);
    setEmployeeId(assignment.employeeId);
    setBrandId(assignment.brandId);
    setProcessId(assignment.processId);
    setAllocationType(assignment.allocationType);
    setShiftType(assignment.shiftType);
    setEffectiveFrom(assignment.effectiveFrom);
    setEffectiveTo(assignment.effectiveTo ?? '');
    setStatus(assignment.status);
    setDialogOpen(true);
  };

  const brandProcesses = snapshot.processes.filter(
    (p) => p.brandId === brandId && p.status === 'ACTIVE'
  );

  const handleSave = async (e: React.FormEvent) => {
    e.preventDefault();
    if (effectiveTo && effectiveTo < effectiveFrom) {
      setNotice({
        kind: 'error',
        message: 'Effective To date cannot be earlier than Effective From date.',
      });
      return;
    }

    setSaving(true);
    try {
      const payload = {
        employeeId,
        brandId,
        processId,
        allocationType,
        shiftType,
        effectiveFrom,
        effectiveTo: effectiveTo || '',
        status,
      };
      const res = await fetch(
        editing ? `/api/assignments/${editing.id}` : '/api/assignments',
        {
          method: editing ? 'PATCH' : 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify(payload),
        }
      );
      const json = await res.json();
      if (!res.ok) throw new Error(json.error || 'Failed to save assignment');
      setDialogOpen(false);
      setNotice({
        kind: 'success',
        message: editing
          ? 'Assignment updated and affected rosters revalidated.'
          : 'Resource allocation added and rosters revalidated.',
      });
      await refresh();
    } catch (err) {
      setNotice({ kind: 'error', message: err instanceof Error ? err.message : 'Save failed' });
    } finally {
      setSaving(false);
    }
  };

  const handleDelete = async () => {
    if (!deleteTarget) return;
    setSaving(true);
    try {
      const res = await fetch(`/api/assignments/${deleteTarget.id}`, { method: 'DELETE' });
      if (!res.ok) throw new Error('Failed to remove assignment');
      setDeleteTarget(null);
      setNotice({ kind: 'success', message: 'Assignment removed and rosters revalidated.' });
      await refresh();
    } catch (err) {
      setNotice({ kind: 'error', message: err instanceof Error ? err.message : 'Delete failed' });
    } finally {
      setSaving(false);
    }
  };

  return (
    <div className="space-y-6">
      <PageHeader
        title="Assignments"
        description="Map employees to client brand processes across Primary, Secondary, and Backup responsibility tiers."
        actions={
          <Button onClick={openCreate}>
            <Plus className="h-4 w-4" />
            Add Assignment
          </Button>
        }
      />

      <ContextBanner
        title="Understanding Assignments & Resource Tiers"
        description="An Assignment connects an employee to a brand's operational process during an effective date range. Primary operators anchor regular brand staffing; Secondary operators share multi-resource coverage; Backup operators act as relief/fallback resources and are excluded from primary operator counts."
      />

      {notice && (
        <StatusNotice
          kind={notice.kind}
          message={notice.message}
          onDismiss={() => setNotice(null)}
        />
      )}

      <Card>
        <CardContent className="grid grid-cols-1 gap-3 p-4 md:grid-cols-4">
          <div className="relative">
            <Search className="absolute left-3 top-2.5 h-4 w-4 text-slate-400" />
            <Input
              placeholder="Search employee, brand, or process..."
              value={search}
              onChange={(e) => setSearch(e.target.value)}
              className="pl-9"
            />
          </div>
          <NativeSelect value={brandFilter} onChange={(e) => setBrandFilter(e.target.value)}>
            <option value="ALL">All Brands</option>
            {snapshot.brands.map((b) => (
              <option key={b.id} value={b.id}>
                {b.name}
              </option>
            ))}
          </NativeSelect>
          <NativeSelect value={tierFilter} onChange={(e) => setTierFilter(e.target.value)}>
            <option value="ALL">All Tiers</option>
            <option value="PRIMARY">Primary</option>
            <option value="SECONDARY">Secondary</option>
            <option value="BACKUP">Backup</option>
          </NativeSelect>
          <NativeSelect value={statusFilter} onChange={(e) => setStatusFilter(e.target.value)}>
            <option value="ALL">All Statuses</option>
            <option value="ACTIVE">Active</option>
            <option value="INACTIVE">Inactive</option>
          </NativeSelect>
        </CardContent>
      </Card>

      <Card>
        <CardContent className="p-0">
          {filtered.length === 0 ? (
            <div className="p-6">
              <EmptyState
                title="No assignments match filters"
                description="Clear filters or create a new employee-to-process assignment."
                action={
                  <Button
                    size="sm"
                    variant="outline"
                    onClick={() => {
                      setSearch('');
                      setBrandFilter('ALL');
                      setTierFilter('ALL');
                      setStatusFilter('ALL');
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
                  <TableHead>Employee</TableHead>
                  <TableHead>Brand</TableHead>
                  <TableHead>Process</TableHead>
                  <TableHead>
                    <span className="inline-flex items-center gap-1">
                      Tier
                      <InfoTip text="Primary = main operator; Secondary = shared co-operator; Backup = relief candidate only." />
                    </span>
                  </TableHead>
                  <TableHead>Shift</TableHead>
                  <TableHead>Effective</TableHead>
                  <TableHead>Status</TableHead>
                  <TableHead className="text-right">Actions</TableHead>
                </TableRow>
              </TableHeader>
              <TableBody>
                {filtered.map((a) => {
                  const emp = empMap.get(a.employeeId);
                  const brand = brandMap.get(a.brandId);
                  const proc = procMap.get(a.processId);

                  return (
                    <TableRow key={a.id}>
                      <TableCell>
                        <div className="font-semibold text-slate-900">
                          {emp?.fullName ?? a.employeeId}
                        </div>
                        <div className="text-xs text-slate-500">{emp?.employeeCode}</div>
                      </TableCell>
                      <TableCell>
                        <span className="font-medium text-slate-800">{brand?.name ?? a.brandId}</span>
                      </TableCell>
                      <TableCell>
                        <Badge variant="default">{proc?.shortCode ?? a.processId}</Badge>
                        <span className="ml-2 text-xs text-slate-600">{proc?.name}</span>
                      </TableCell>
                      <TableCell>
                        <Badge
                          variant={
                            a.allocationType === 'PRIMARY'
                              ? 'success'
                              : a.allocationType === 'SECONDARY'
                                ? 'purple'
                                : 'warning'
                          }
                        >
                          {a.allocationType}
                        </Badge>
                      </TableCell>
                      <TableCell className="text-xs text-slate-600">{a.shiftType}</TableCell>
                      <TableCell className="text-xs text-slate-500">
                        {a.effectiveFrom}
                        {a.effectiveTo ? ` → ${a.effectiveTo}` : ''}
                      </TableCell>
                      <TableCell>
                        <Badge variant={a.status === 'ACTIVE' ? 'success' : 'secondary'}>
                          {a.status}
                        </Badge>
                      </TableCell>
                      <TableCell className="text-right">
                        <div className="inline-flex items-center gap-1">
                          <Button
                            size="sm"
                            variant="ghost"
                            aria-label={`Edit assignment ${a.id}`}
                            title="Edit assignment"
                            onClick={() => openEdit(a)}
                          >
                            <Pencil className="h-3.5 w-3.5" />
                            Edit
                          </Button>
                          <Button
                            size="sm"
                            variant="ghost"
                            aria-label={`Remove assignment ${a.id}`}
                            title="Remove assignment"
                            className="text-rose-600"
                            onClick={() => setDeleteTarget(a)}
                          >
                            <Trash2 className="h-3.5 w-3.5" />
                          </Button>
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
            <DialogTitle>
              {editing ? 'Edit Assignment' : 'Assign Employee to Brand Process'}
            </DialogTitle>
            <DialogDescription>
              Allocations determine eligible candidates during deterministic roster generation and validation.
            </DialogDescription>
          </DialogHeader>
          <form onSubmit={handleSave} className="space-y-4">
            <div>
              <label className="mb-1 block text-xs font-medium text-slate-700">Employee</label>
              <NativeSelect value={employeeId} onChange={(e) => setEmployeeId(e.target.value)}>
                {snapshot.employees
                  .filter((e) => e.employmentStatus !== 'INACTIVE' || e.id === employeeId)
                  .map((e) => (
                    <option key={e.id} value={e.id}>
                      {e.fullName} ({e.employeeCode})
                    </option>
                  ))}
              </NativeSelect>
            </div>
            <div>
              <label className="mb-1 block text-xs font-medium text-slate-700">Brand</label>
              <NativeSelect
                value={brandId}
                onChange={(e) => {
                  const nextBrandId = e.target.value;
                  setBrandId(nextBrandId);
                  const firstProc = snapshot.processes.find(
                    (p) => p.brandId === nextBrandId && p.status === 'ACTIVE'
                  );
                  setProcessId(firstProc?.id ?? '');
                }}
              >
                {snapshot.brands.map((b) => (
                  <option key={b.id} value={b.id}>
                    {b.name} ({b.brandCode})
                  </option>
                ))}
              </NativeSelect>
            </div>
            <div>
              <label className="mb-1 block text-xs font-medium text-slate-700">Process</label>
              <NativeSelect value={processId} onChange={(e) => setProcessId(e.target.value)}>
                {brandProcesses.map((p) => (
                  <option key={p.id} value={p.id}>
                    {p.name} ({p.shortCode})
                  </option>
                ))}
              </NativeSelect>
            </div>
            <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
              <div>
                <label className="mb-1 block text-xs font-medium text-slate-700">Tier</label>
                <NativeSelect
                  value={allocationType}
                  onChange={(e) => setAllocationType(e.target.value as AllocationType)}
                >
                  <option value="PRIMARY">Primary</option>
                  <option value="SECONDARY">Secondary</option>
                  <option value="BACKUP">Backup</option>
                </NativeSelect>
              </div>
              <div>
                <label className="mb-1 block text-xs font-medium text-slate-700">Shift</label>
                <NativeSelect
                  value={shiftType}
                  onChange={(e) => setShiftType(e.target.value as ShiftType)}
                >
                  <option value="GENERAL">General</option>
                  <option value="MORNING">Morning</option>
                  <option value="EVENING">Evening</option>
                </NativeSelect>
              </div>
              <div>
                <label className="mb-1 block text-xs font-medium text-slate-700">
                  Effective From
                </label>
                <Input
                  type="date"
                  required
                  value={effectiveFrom}
                  onChange={(e) => setEffectiveFrom(e.target.value)}
                />
              </div>
              <div>
                <label className="mb-1 block text-xs font-medium text-slate-700">
                  Effective To (optional)
                </label>
                <Input
                  type="date"
                  value={effectiveTo}
                  onChange={(e) => setEffectiveTo(e.target.value)}
                />
              </div>
            </div>
            {editing && (
              <div>
                <label className="mb-1 block text-xs font-medium text-slate-700">Status</label>
                <NativeSelect
                  value={status}
                  onChange={(e) => setStatus(e.target.value as 'ACTIVE' | 'INACTIVE')}
                >
                  <option value="ACTIVE">Active</option>
                  <option value="INACTIVE">Inactive</option>
                </NativeSelect>
              </div>
            )}
            <DialogFooter>
              <Button type="button" variant="outline" onClick={() => setDialogOpen(false)}>
                Cancel
              </Button>
              <Button type="submit" disabled={saving || !processId}>
                {saving ? 'Saving...' : editing ? 'Save Assignment' : 'Create Assignment'}
              </Button>
            </DialogFooter>
          </form>
        </DialogContent>
      </Dialog>

      <ConfirmDialog
        open={Boolean(deleteTarget)}
        onOpenChange={(o) => !o && setDeleteTarget(null)}
        title="Remove Assignment?"
        description="Removing this assignment updates brand resource capacity and revalidates active rosters."
        confirmLabel="Remove"
        destructive
        loading={saving}
        onConfirm={handleDelete}
      />
    </div>
  );
}
