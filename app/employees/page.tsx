'use client';

import * as React from 'react';
import Link from 'next/link';
import { CalendarDays, Pencil, Plus, Search, UserX, Wrench } from 'lucide-react';
import { PageHeader } from '@/components/layout/PageHeader';
import { RepairDialog } from '@/components/roster/RepairDialog';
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
import { Input, NativeSelect } from '@/components/ui/input';
import { InfoTip } from '@/components/ui/help';
import { EmptyState, ErrorState, LoadingState, StatusNotice } from '@/components/ui/states';
import {
  Table,
  TableBody,
  TableCell,
  TableHead,
  TableHeader,
  TableRow,
} from '@/components/ui/table';
import type { Employee, EmployeeRole, EmploymentStatus, ShiftType, Weekday } from '@/lib/domain/types';
import { useRosterSnapshot } from '@/lib/hooks/useRosterSnapshot';
import type { RepairChange, RepairUnfilledGap } from '@/lib/scheduling/repair';
import { addDaysISO, WEEKDAY_SHORT } from '@/lib/utils';

const ALL_SKILLS = ['CS', 'ACC', 'RETENTION', 'NDR'];
const ALL_WEEKDAYS: Weekday[] = [0, 1, 2, 3, 4, 5, 6];

export default function EmployeesPage() {
  const { snapshot, loading, error, refresh } = useRosterSnapshot();
  const [search, setSearch] = React.useState('');
  const [podFilter, setPodFilter] = React.useState('ALL');
  const [roleFilter, setRoleFilter] = React.useState('ALL');
  const [statusFilter, setStatusFilter] = React.useState('ALL');

  const [notice, setNotice] = React.useState<{ kind: 'success' | 'error'; message: string } | null>(null);
  const [dialogOpen, setDialogOpen] = React.useState(false);
  const [editing, setEditing] = React.useState<Employee | null>(null);
  const [deactivateTarget, setDeactivateTarget] = React.useState<Employee | null>(null);
  const [saving, setSaving] = React.useState(false);

  const [employeeCode, setEmployeeCode] = React.useState('');
  const [fullName, setFullName] = React.useState('');
  const [email, setEmail] = React.useState('');
  const [phone, setPhone] = React.useState('');
  const [podId, setPodId] = React.useState('');
  const [role, setRole] = React.useState<EmployeeRole>('AGENT');
  const [skills, setSkills] = React.useState<string[]>(['CS']);
  const [employmentStatus, setEmploymentStatus] = React.useState<EmploymentStatus>('ACTIVE');
  const [joiningDate, setJoiningDate] = React.useState('2026-01-01');
  const [weeklyOffPreferences, setWeeklyOffPreferences] = React.useState<Weekday[]>([0]);
  const [isAvailable, setIsAvailable] = React.useState(true);
  const [unavailableFrom, setUnavailableFrom] = React.useState('');
  const [unavailableTo, setUnavailableTo] = React.useState('');
  const [unavailableReason, setUnavailableReason] = React.useState('');

  const [repairPrompt, setRepairPrompt] = React.useState<{
    rosterId: string;
    rosterTitle: string;
    dates: string[];
  } | null>(null);
  const [repairOpen, setRepairOpen] = React.useState(false);
  const [repairLoading, setRepairLoading] = React.useState(false);
  const [repairChanges, setRepairChanges] = React.useState<RepairChange[]>([]);
  const [repairUnfilled, setRepairUnfilled] = React.useState<RepairUnfilledGap[]>([]);
  const [preferredShift, setPreferredShift] = React.useState<ShiftType>('GENERAL');
  const [maxDailyBrands, setMaxDailyBrands] = React.useState(2);

  if (loading) return <LoadingState message="Loading employee directory..." />;
  if (error || !snapshot) return <ErrorState message={error ?? 'Failed to load'} onRetry={refresh} />;

  const podMap = new Map(snapshot.pods.map((p) => [p.id, p]));
  const brandMap = new Map(snapshot.brands.map((b) => [b.id, b]));
  const processMap = new Map(snapshot.processes.map((p) => [p.id, p]));

  const filtered = snapshot.employees.filter((e) => {
    const q = search.toLowerCase();
    const matchesSearch =
      !q ||
      e.fullName.toLowerCase().includes(q) ||
      e.employeeCode.toLowerCase().includes(q) ||
      e.email.toLowerCase().includes(q);
    const matchesPod = podFilter === 'ALL' || e.podId === podFilter;
    const matchesRole = roleFilter === 'ALL' || e.role === roleFilter;
    const matchesStatus = statusFilter === 'ALL' || e.employmentStatus === statusFilter;
    return matchesSearch && matchesPod && matchesRole && matchesStatus;
  });

  const openCreate = () => {
    const nextNum = snapshot.employees.length + 1;
    setEditing(null);
    setEmployeeCode(`EMP-${String(nextNum).padStart(3, '0')}`);
    setFullName('');
    setEmail('');
    setPhone('');
    setPodId(snapshot.pods[0]?.id ?? '');
    setRole('AGENT');
    setSkills(['CS']);
    setEmploymentStatus('ACTIVE');
    setJoiningDate('2026-01-15');
    setWeeklyOffPreferences([0]);
    setIsAvailable(true);
    setUnavailableFrom('');
    setUnavailableTo('');
    setUnavailableReason('');
    setPreferredShift('GENERAL');
    setMaxDailyBrands(2);
    setDialogOpen(true);
  };

  const openEdit = (emp: Employee) => {
    setEditing(emp);
    setEmployeeCode(emp.employeeCode);
    setFullName(emp.fullName);
    setEmail(emp.email);
    setPhone(emp.phone ?? '');
    setPodId(emp.podId);
    setRole(emp.role);
    setSkills(emp.skills);
    setEmploymentStatus(emp.employmentStatus);
    setJoiningDate(emp.joiningDate);
    setWeeklyOffPreferences(emp.weeklyOffPreferences);
    setIsAvailable(emp.availability.isAvailable);
    setUnavailableFrom(emp.availability.unavailableFrom ?? '');
    setUnavailableTo(emp.availability.unavailableTo ?? '');
    setUnavailableReason(emp.availability.reason ?? '');
    setPreferredShift(emp.availability.preferredShift);
    setMaxDailyBrands(emp.maxDailyBrands);
    setDialogOpen(true);
  };

  const toggleSkill = (sk: string) => {
    setSkills((prev) => (prev.includes(sk) ? prev.filter((x) => x !== sk) : [...prev, sk]));
  };

  const toggleOffDay = (day: Weekday) => {
    setWeeklyOffPreferences((prev) =>
      prev.includes(day) ? prev.filter((d) => d !== day) : [...prev, day]
    );
  };

  const handleSave = async (e: React.FormEvent) => {
    e.preventDefault();
    if (unavailableFrom && unavailableTo && unavailableTo < unavailableFrom) {
      setNotice({
        kind: 'error',
        message: 'Unavailable To date cannot be earlier than Unavailable From date.',
      });
      return;
    }
    if (skills.length === 0) {
      setNotice({
        kind: 'error',
        message: 'Select at least one operational skill (CS, ACC, Retention, or NDR).',
      });
      return;
    }
    setSaving(true);
    try {
      const payload = {
        employeeCode,
        fullName,
        email,
        phone,
        podId,
        role,
        skills,
        employmentStatus,
        joiningDate,
        weeklyOffPreferences,
        availability: {
          isAvailable,
          unavailableFrom: unavailableFrom || undefined,
          unavailableTo: unavailableTo || undefined,
          reason: unavailableReason || undefined,
          preferredShift,
        },
        maxDailyBrands: Number(maxDailyBrands),
      };

      const res = await fetch(editing ? `/api/employees/${editing.id}` : '/api/employees', {
        method: editing ? 'PATCH' : 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(payload),
      });
      const json = await res.json();
      if (!res.ok) throw new Error(json.error || 'Failed to save employee');

      setDialogOpen(false);
      if (editing && (!isAvailable || Boolean(unavailableFrom))) {
        const affectedDates: string[] = [];
        if (unavailableFrom) {
          const stop = unavailableTo && unavailableTo >= unavailableFrom ? unavailableTo : unavailableFrom;
          let cur = unavailableFrom;
          while (cur <= stop && affectedDates.length < 31) {
            affectedDates.push(cur);
            cur = addDaysISO(cur, 1);
          }
        }
        const draftRoster = snapshot.rosters.find(
          (r) =>
            r.status !== 'PUBLISHED' &&
            r.status !== 'NEEDS_REVISION' &&
            (affectedDates.length === 0 ||
              affectedDates.some(
                (d) => Number(d.slice(0, 4)) === r.year && Number(d.slice(5, 7)) === r.month
              ))
        );
        if (draftRoster && affectedDates.length > 0) {
          setRepairPrompt({
            rosterId: draftRoster.id,
            rosterTitle: draftRoster.title,
            dates: affectedDates,
          });
        }
      }
      setNotice({
        kind: 'success',
        message: editing
          ? `Updated ${fullName} and revalidated active rosters.`
          : `Added ${fullName} to workforce directory.`,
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
      const res = await fetch(`/api/employees/${deactivateTarget.id}`, {
        method: 'DELETE',
      });
      if (!res.ok) throw new Error('Failed to deactivate employee');
      setNotice({
        kind: 'success',
        message: `${deactivateTarget.fullName} marked Inactive and rosters revalidated.`,
      });
      setDeactivateTarget(null);
      await refresh();
    } catch (err) {
      setNotice({
        kind: 'error',
        message: err instanceof Error ? err.message : 'Deactivation failed',
      });
    } finally {
      setSaving(false);
    }
  };

  return (
    <div className="space-y-6">
      <PageHeader
        title="Employees"
        description="Manage employees, skills, preferred weekly offs, and availability."
        actions={
          <Button onClick={openCreate}>
            <Plus className="h-4 w-4" />
            Add Employee
          </Button>
        }
      />

      {notice && (
        <StatusNotice
          kind={notice.kind}
          message={notice.message}
          onDismiss={() => setNotice(null)}
        />
      )}

      {repairPrompt && (
        <div className="flex flex-wrap items-center justify-between gap-3 rounded-lg border border-indigo-200 bg-indigo-50 px-4 py-2.5 text-xs text-indigo-900">
          <span>
            Availability updated for <strong>{repairPrompt.dates.join(', ')}</strong>. Preview
            targeted coverage repair for <strong>{repairPrompt.rosterTitle}</strong> without
            rebuilding the month.
          </span>
          <Button
            size="sm"
            onClick={async () => {
              setRepairOpen(true);
              setRepairLoading(true);
              try {
                const res = await fetch(`/api/rosters/${repairPrompt.rosterId}/repair`, {
                  method: 'POST',
                  headers: { 'Content-Type': 'application/json' },
                  body: JSON.stringify({ dates: repairPrompt.dates, preview: true }),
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
            <Wrench className="h-3.5 w-3.5" />
            Repair affected days
          </Button>
        </div>
      )}

      <Card>
        <CardContent className="grid grid-cols-1 gap-3 p-4 md:grid-cols-4">
          <div className="relative">
            <Search className="absolute left-3 top-2.5 h-4 w-4 text-slate-400" />
            <Input
              placeholder="Search name, ID, or email..."
              value={search}
              onChange={(e) => setSearch(e.target.value)}
              className="pl-9"
            />
          </div>
          <NativeSelect value={podFilter} onChange={(e) => setPodFilter(e.target.value)}>
            <option value="ALL">All Pods</option>
            {snapshot.pods.map((p) => (
              <option key={p.id} value={p.id}>
                {p.name}
              </option>
            ))}
          </NativeSelect>
          <NativeSelect value={roleFilter} onChange={(e) => setRoleFilter(e.target.value)}>
            <option value="ALL">All Roles</option>
            <option value="AGENT">Agent</option>
            <option value="SENIOR_AGENT">Senior Agent</option>
            <option value="POD_LEAD">Pod Lead</option>
            <option value="SPECIALIST">Specialist</option>
          </NativeSelect>
          <NativeSelect value={statusFilter} onChange={(e) => setStatusFilter(e.target.value)}>
            <option value="ALL">All Statuses</option>
            <option value="ACTIVE">Active</option>
            <option value="ON_NOTICE">On Notice</option>
            <option value="INACTIVE">Inactive</option>
          </NativeSelect>
        </CardContent>
      </Card>

      <Card>
        <CardContent className="p-0">
          {filtered.length === 0 ? (
            <div className="p-6">
              <EmptyState
                title="No employees match filters"
                description="Try clearing search keywords or pod/role filters to view all workforce members."
                action={
                  <Button
                    size="sm"
                    variant="outline"
                    onClick={() => {
                      setSearch('');
                      setPodFilter('ALL');
                      setRoleFilter('ALL');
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
                  <TableHead>Pod & Role</TableHead>
                  <TableHead>Assigned Brands & Processes</TableHead>
                  <TableHead>
                    <span className="inline-flex items-center gap-1">
                      Weekly Off Pref
                      <InfoTip text="Preferred rest day. Used when brand staffing coverage allows." />
                    </span>
                  </TableHead>
                  <TableHead>Availability</TableHead>
                  <TableHead>Status</TableHead>
                  <TableHead className="text-right">Actions</TableHead>
                </TableRow>
              </TableHeader>
              <TableBody>
                {filtered.map((emp) => {
                  const empAssignments = snapshot.assignments.filter(
                    (a) => a.employeeId === emp.id && a.status === 'ACTIVE'
                  );
                  const tierRank = { PRIMARY: 0, SECONDARY: 1, BACKUP: 2 } as const;
                  const brandTiers = new Map<string, 'PRIMARY' | 'SECONDARY' | 'BACKUP'>();
                  for (const a of empAssignments) {
                    const prev = brandTiers.get(a.brandId);
                    if (!prev || tierRank[a.allocationType] < tierRank[prev]) {
                      brandTiers.set(a.brandId, a.allocationType);
                    }
                  }
                  const assignedBrandBadges = Array.from(brandTiers.entries())
                    .map(([bid, tier]) => ({
                      id: bid,
                      name: brandMap.get(bid)?.name,
                      tier,
                    }))
                    .filter((b) => Boolean(b.name))
                    .sort((a, b) => tierRank[a.tier] - tierRank[b.tier]);
                  const procCodes = Array.from(
                    new Set(
                      empAssignments
                        .map((a) => processMap.get(a.processId)?.shortCode)
                        .filter(Boolean)
                    )
                  );
                  const pod = podMap.get(emp.podId);
                  const hasUnavailWindow =
                    !emp.availability.isAvailable || Boolean(emp.availability.unavailableFrom);

                  return (
                    <TableRow key={emp.id}>
                      <TableCell>
                        <div className="font-semibold text-slate-900">{emp.fullName}</div>
                        <div className="text-xs text-slate-500">
                          {emp.employeeCode} · {emp.email}
                        </div>
                      </TableCell>
                      <TableCell>
                        <div className="text-xs font-medium text-slate-800">
                          {pod?.name ?? pod?.podCode ?? emp.podId}
                        </div>
                        <Badge variant={emp.role === 'POD_LEAD' ? 'purple' : 'secondary'} className="mt-1">
                          {emp.role.replace('_', ' ')}
                        </Badge>
                      </TableCell>
                      <TableCell>
                        <div className="flex flex-wrap gap-1 max-w-xs">
                          {assignedBrandBadges.length === 0 ? (
                            <span className="text-xs text-slate-400">Reserve / Unassigned</span>
                          ) : (
                            assignedBrandBadges.map((b) => (
                              <Badge
                                key={b.id}
                                variant={
                                  b.tier === 'PRIMARY'
                                    ? 'default'
                                    : b.tier === 'SECONDARY'
                                      ? 'purple'
                                      : 'outline'
                                }
                              >
                                {b.name}
                                {b.tier !== 'PRIMARY' ? ` (${b.tier === 'SECONDARY' ? 'Secondary' : 'Backup'})` : ''}
                              </Badge>
                            ))
                          )}
                        </div>
                        {procCodes.length > 0 && (
                          <div className="mt-1 text-[11px] text-slate-500">
                            Processes: {procCodes.join(', ')}
                          </div>
                        )}
                      </TableCell>
                      <TableCell>
                        <div className="flex flex-wrap gap-1">
                          {emp.weeklyOffPreferences.map((d) => (
                            <Badge key={d} variant="outline">
                              {WEEKDAY_SHORT[d]}
                            </Badge>
                          ))}
                        </div>
                      </TableCell>
                      <TableCell>
                        {hasUnavailWindow ? (
                          <div>
                            <Badge variant="danger">Unavailable</Badge>
                            {emp.availability.unavailableFrom && (
                              <p className="mt-1 text-[11px] text-rose-600">
                                {emp.availability.unavailableFrom}
                                {emp.availability.unavailableTo
                                  ? ` → ${emp.availability.unavailableTo}`
                                  : ''}
                              </p>
                            )}
                          </div>
                        ) : (
                          <Badge variant="success">Available ({emp.availability.preferredShift})</Badge>
                        )}
                      </TableCell>
                      <TableCell>
                        <Badge
                          variant={
                            emp.employmentStatus === 'ACTIVE'
                              ? 'success'
                              : emp.employmentStatus === 'ON_NOTICE'
                                ? 'warning'
                                : 'secondary'
                          }
                        >
                          {emp.employmentStatus}
                        </Badge>
                      </TableCell>
                      <TableCell className="text-right">
                        <div className="inline-flex items-center gap-1">
                          <Button
                            size="sm"
                            variant="ghost"
                            aria-label={`View ${emp.fullName} schedule`}
                            title={`View ${emp.fullName} in Monthly Roster`}
                            asChild
                          >
                            <Link href={`/roster?view=employee&employeeId=${emp.id}`}>
                              <CalendarDays className="h-3.5 w-3.5" />
                            </Link>
                          </Button>
                          <Button
                            size="sm"
                            variant="ghost"
                            aria-label={`Edit ${emp.fullName}`}
                            title={`Edit ${emp.fullName}`}
                            onClick={() => openEdit(emp)}
                          >
                            <Pencil className="h-3.5 w-3.5" />
                            Edit
                          </Button>
                          {emp.employmentStatus !== 'INACTIVE' && (
                            <Button
                              size="sm"
                              variant="ghost"
                              aria-label={`Deactivate ${emp.fullName}`}
                              title={`Deactivate ${emp.fullName}`}
                              onClick={() => setDeactivateTarget(emp)}
                              className="text-rose-600 hover:text-rose-700"
                            >
                              <UserX className="h-3.5 w-3.5" />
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
        <DialogContent className="max-w-2xl">
          <DialogHeader>
            <DialogTitle>{editing ? `Edit ${editing.fullName}` : 'Add New Employee'}</DialogTitle>
            <DialogDescription>
              Update team details, skills, preferred weekly offs, and availability.
            </DialogDescription>
          </DialogHeader>

          <form onSubmit={handleSave} className="space-y-4">
            <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
              <div>
                <label className="mb-1 block text-xs font-medium text-slate-700">Employee ID</label>
                <Input
                  required
                  value={employeeCode}
                  onChange={(e) => setEmployeeCode(e.target.value)}
                  disabled={Boolean(editing)}
                />
              </div>
              <div>
                <label className="mb-1 block text-xs font-medium text-slate-700">Full Name</label>
                <Input
                  required
                  placeholder="e.g. Priya Sharma"
                  value={fullName}
                  onChange={(e) => setFullName(e.target.value)}
                />
              </div>
              <div>
                <label className="mb-1 block text-xs font-medium text-slate-700">Email</label>
                <Input
                  type="email"
                  required
                  placeholder="e.g. priya.sharma@ops.co"
                  value={email}
                  onChange={(e) => setEmail(e.target.value)}
                />
              </div>
              <div>
                <label className="mb-1 block text-xs font-medium text-slate-700">Phone (optional)</label>
                <Input
                  placeholder="e.g. +91 98200 11223"
                  value={phone}
                  onChange={(e) => setPhone(e.target.value)}
                />
              </div>
              <div>
                <label className="mb-1 block text-xs font-medium text-slate-700">Pod</label>
                <NativeSelect value={podId} onChange={(e) => setPodId(e.target.value)}>
                  {snapshot.pods.map((p) => (
                    <option key={p.id} value={p.id}>
                      {p.name}
                    </option>
                  ))}
                </NativeSelect>
              </div>
              <div>
                <label className="mb-1 block text-xs font-medium text-slate-700">Role</label>
                <NativeSelect
                  value={role}
                  onChange={(e) => setRole(e.target.value as EmployeeRole)}
                >
                  <option value="AGENT">Agent</option>
                  <option value="SENIOR_AGENT">Senior Agent</option>
                  <option value="POD_LEAD">Pod Lead</option>
                  <option value="SPECIALIST">Specialist</option>
                </NativeSelect>
              </div>
              <div>
                <label className="mb-1 block text-xs font-medium text-slate-700">
                  Employment Status
                </label>
                <NativeSelect
                  value={employmentStatus}
                  onChange={(e) => setEmploymentStatus(e.target.value as EmploymentStatus)}
                >
                  <option value="ACTIVE">Active</option>
                  <option value="ON_NOTICE">On Notice</option>
                  <option value="INACTIVE">Inactive</option>
                </NativeSelect>
              </div>
              <div>
                <label className="mb-1 block text-xs font-medium text-slate-700">Joining Date</label>
                <Input
                  type="date"
                  required
                  value={joiningDate}
                  onChange={(e) => setJoiningDate(e.target.value)}
                />
              </div>
              <div>
                <label className="mb-1 block text-xs font-medium text-slate-700">
                  Max Daily Brands
                </label>
                <Input
                  type="number"
                  min={1}
                  max={6}
                  value={maxDailyBrands}
                  onChange={(e) => setMaxDailyBrands(Number(e.target.value))}
                />
              </div>
              <div>
                <label className="mb-1 block text-xs font-medium text-slate-700">Preferred Shift</label>
                <NativeSelect
                  value={preferredShift}
                  onChange={(e) => setPreferredShift(e.target.value as ShiftType)}
                >
                  <option value="GENERAL">General</option>
                  <option value="MORNING">Morning</option>
                  <option value="EVENING">Evening</option>
                </NativeSelect>
              </div>
            </div>

            <div>
              <label className="mb-1.5 block text-xs font-medium text-slate-700">Process Skills</label>
              <div className="flex flex-wrap gap-2">
                {ALL_SKILLS.map((sk) => (
                  <button
                    key={sk}
                    type="button"
                    onClick={() => toggleSkill(sk)}
                    className={`rounded-md border px-2.5 py-1 text-xs font-medium cursor-pointer ${
                      skills.includes(sk)
                        ? 'border-indigo-300 bg-indigo-50 text-indigo-700'
                        : 'border-slate-200 bg-white text-slate-600'
                    }`}
                  >
                    {sk}
                  </button>
                ))}
              </div>
            </div>

            <div>
              <label className="mb-1.5 block text-xs font-medium text-slate-700">
                Weekly-Off Preferences (Soft Constraint)
              </label>
              <div className="flex flex-wrap gap-2">
                {ALL_WEEKDAYS.map((d) => (
                  <button
                    key={d}
                    type="button"
                    onClick={() => toggleOffDay(d)}
                    className={`rounded-md border px-2.5 py-1 text-xs font-medium cursor-pointer ${
                      weeklyOffPreferences.includes(d)
                        ? 'border-indigo-300 bg-indigo-50 text-indigo-700'
                        : 'border-slate-200 bg-white text-slate-600'
                    }`}
                  >
                    {WEEKDAY_SHORT[d]}
                  </button>
                ))}
              </div>
            </div>

            <div className="rounded-lg border border-slate-200 bg-slate-50 p-3 space-y-3">
              <div className="flex items-center justify-between">
                <span className="text-xs font-semibold text-slate-800">
                  Availability & Temporary Unavailability Window
                </span>
                <label className="flex items-center gap-2 text-xs font-medium text-slate-700 cursor-pointer">
                  <input
                    type="checkbox"
                    checked={isAvailable}
                    onChange={(e) => setIsAvailable(e.target.checked)}
                  />
                  Currently Available
                </label>
              </div>
              <div className="grid grid-cols-1 gap-2 sm:grid-cols-3">
                <div>
                  <label className="mb-1 block text-[11px] text-slate-500">Unavailable From</label>
                  <Input
                    type="date"
                    value={unavailableFrom}
                    onChange={(e) => setUnavailableFrom(e.target.value)}
                  />
                </div>
                <div>
                  <label className="mb-1 block text-[11px] text-slate-500">Unavailable To</label>
                  <Input
                    type="date"
                    value={unavailableTo}
                    onChange={(e) => setUnavailableTo(e.target.value)}
                  />
                </div>
                <div>
                  <label className="mb-1 block text-[11px] text-slate-500">Reason</label>
                  <Input
                    placeholder="Medical, training..."
                    value={unavailableReason}
                    onChange={(e) => setUnavailableReason(e.target.value)}
                  />
                </div>
              </div>
            </div>

            <DialogFooter>
              <Button type="button" variant="outline" onClick={() => setDialogOpen(false)}>
                Cancel
              </Button>
              <Button type="submit" disabled={saving}>
                {saving ? 'Saving...' : editing ? 'Save Changes' : 'Create Employee'}
              </Button>
            </DialogFooter>
          </form>
        </DialogContent>
      </Dialog>

      <ConfirmDialog
        open={Boolean(deactivateTarget)}
        onOpenChange={(o) => !o && setDeactivateTarget(null)}
        title={`Deactivate ${deactivateTarget?.fullName}?`}
        description="This marks the employee as Inactive and immediately revalidates any generated rosters to flag resulting coverage gaps."
        confirmLabel="Deactivate Employee"
        destructive
        loading={saving}
        onConfirm={handleDeactivate}
      />

      {repairPrompt && (
        <RepairDialog
          open={repairOpen}
          onOpenChange={setRepairOpen}
          rosterTitle={repairPrompt.rosterTitle}
          dates={repairPrompt.dates}
          loading={repairLoading}
          applying={saving}
          changes={repairChanges}
          unfilled={repairUnfilled}
          onApply={async () => {
            setSaving(true);
            try {
              const res = await fetch(`/api/rosters/${repairPrompt.rosterId}/repair`, {
                method: 'POST',
                headers: { 'Content-Type': 'application/json' },
                body: JSON.stringify({ dates: repairPrompt.dates, preview: false }),
              });
              const json = await res.json();
              if (!res.ok) throw new Error(json.error || 'Repair failed');
              setRepairOpen(false);
              setRepairPrompt(null);
              setNotice({
                kind: 'success',
                message: `Applied ${json.changes?.length ?? 0} targeted repair(s) and revalidated.`,
              });
              await refresh();
            } catch (err) {
              setNotice({
                kind: 'error',
                message: err instanceof Error ? err.message : 'Repair failed',
              });
            } finally {
              setSaving(false);
            }
          }}
        />
      )}
    </div>
  );
}
