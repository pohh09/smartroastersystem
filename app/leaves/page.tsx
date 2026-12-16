'use client';

import * as React from 'react';
import { CalendarPlus, Check, Plus, Search, Trash2, Wrench, X } from 'lucide-react';
import { PageHeader } from '@/components/layout/PageHeader';
import { RepairDialog } from '@/components/roster/RepairDialog';
import { Badge } from '@/components/ui/badge';
import { Button } from '@/components/ui/button';
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from '@/components/ui/card';
import {
  ConfirmDialog,
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from '@/components/ui/dialog';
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
import { Tabs, TabsContent, TabsList, TabsTrigger } from '@/components/ui/tabs';
import type { LeaveStatus, LeaveType } from '@/lib/domain/types';
import { useRosterSnapshot } from '@/lib/hooks/useRosterSnapshot';
import type { RepairChange, RepairUnfilledGap } from '@/lib/scheduling/repair';
import { addDaysISO } from '@/lib/utils';

function expandDatesInRange(start: string, end?: string): string[] {
  const stop = end && end >= start ? end : start;
  const out: string[] = [];
  let cur = start;
  while (cur <= stop && out.length < 31) {
    out.push(cur);
    cur = addDaysISO(cur, 1);
  }
  return out;
}

export default function LeavesAndHolidaysPage() {
  const { snapshot, loading, error, refresh } = useRosterSnapshot();
  const [notice, setNotice] = React.useState<{ kind: 'success' | 'error'; message: string } | null>(null);
  const [statusFilter, setStatusFilter] = React.useState('ALL');
  const [leaveSearch, setLeaveSearch] = React.useState('');
  const [leaveDialog, setLeaveDialog] = React.useState(false);
  const [holidayDialog, setHolidayDialog] = React.useState(false);
  const [deleteHolidayId, setDeleteHolidayId] = React.useState<string | null>(null);
  const [saving, setSaving] = React.useState(false);

  const [employeeId, setEmployeeId] = React.useState('');
  const [leaveType, setLeaveType] = React.useState<LeaveType>('PLANNED');
  const [startDate, setStartDate] = React.useState('2026-12-22');
  const [endDate, setEndDate] = React.useState('2026-12-22');
  const [leaveStatus, setLeaveStatus] = React.useState<LeaveStatus>('APPROVED');
  const [reason, setReason] = React.useState('');

  const [holidayName, setHolidayName] = React.useState('');
  const [holidayDate, setHolidayDate] = React.useState('2026-12-31');
  const [holidayRegion, setHolidayRegion] = React.useState('IN');
  const [holidayDesc, setHolidayDesc] = React.useState('');

  const [repairPrompt, setRepairPrompt] = React.useState<{
    rosterId: string;
    rosterTitle: string;
    dates: string[];
  } | null>(null);
  const [repairOpen, setRepairOpen] = React.useState(false);
  const [repairLoading, setRepairLoading] = React.useState(false);
  const [repairChanges, setRepairChanges] = React.useState<RepairChange[]>([]);
  const [repairUnfilled, setRepairUnfilled] = React.useState<RepairUnfilledGap[]>([]);

  if (loading) return <LoadingState message="Loading leave requests and public holidays..." />;
  if (error || !snapshot) return <ErrorState message={error ?? 'Failed to load'} onRetry={refresh} />;

  const empMap = new Map(snapshot.employees.map((e) => [e.id, e]));

  const filteredLeaves = snapshot.leaveRequests.filter((l) => {
    const matchesStatus = statusFilter === 'ALL' || l.status === statusFilter;
    const empName = empMap.get(l.employeeId)?.fullName.toLowerCase() ?? '';
    const q = leaveSearch.toLowerCase();
    const matchesQuery = !q || empName.includes(q) || l.reason.toLowerCase().includes(q);
    return matchesStatus && matchesQuery;
  });

  const openLeaveModal = () => {
    setEmployeeId(snapshot.employees[0]?.id ?? '');
    setLeaveType('PLANNED');
    setStartDate('2026-12-22');
    setEndDate('2026-12-22');
    setLeaveStatus('APPROVED');
    setReason('');
    setLeaveDialog(true);
  };

  const handleCreateLeave = async (e: React.FormEvent) => {
    e.preventDefault();
    if (endDate < startDate) {
      setNotice({
        kind: 'error',
        message: 'End Date cannot be earlier than Start Date.',
      });
      return;
    }
    setSaving(true);
    try {
      const res = await fetch('/api/leaves', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          employeeId,
          leaveType,
          startDate,
          endDate,
          status: leaveStatus,
          reason,
          approvedBy: leaveStatus === 'APPROVED' ? 'Operations Manager' : undefined,
        }),
      });
      const json = await res.json();
      if (!res.ok) throw new Error(json.error || 'Failed to submit leave');
      setLeaveDialog(false);
      if (leaveStatus === 'APPROVED') {
        const affectedDates = expandDatesInRange(startDate, endDate);
        const matchingDraft = snapshot.rosters.find(
          (r) =>
            r.status !== 'PUBLISHED' &&
            r.status !== 'NEEDS_REVISION' &&
            affectedDates.some(
              (d) => Number(d.slice(0, 4)) === r.year && Number(d.slice(5, 7)) === r.month
            )
        );
        setRepairPrompt(
          matchingDraft
            ? {
                rosterId: matchingDraft.id,
                rosterTitle: matchingDraft.title,
                dates: affectedDates,
              }
            : null
        );
      }
      setNotice({
        kind: 'success',
        message:
          leaveStatus === 'APPROVED'
            ? 'Approved leave recorded and active rosters revalidated for conflicts.'
            : 'Leave request recorded.',
      });
      await refresh();
    } catch (err) {
      setNotice({ kind: 'error', message: err instanceof Error ? err.message : 'Save failed' });
    } finally {
      setSaving(false);
    }
  };

  const handleUpdateLeaveStatus = async (id: string, nextStatus: LeaveStatus) => {
    setSaving(true);
    try {
      const res = await fetch(`/api/leaves/${id}`, {
        method: 'PATCH',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          status: nextStatus,
          approvedBy: 'Operations Manager',
        }),
      });
      const json = await res.json();
      if (!res.ok) throw new Error(json.error || 'Failed to update leave status');
      if (nextStatus === 'APPROVED') {
        const lv = snapshot.leaveRequests.find((l) => l.id === id);
        if (lv) {
          const affectedDates = expandDatesInRange(lv.startDate, lv.endDate);
          const matchingDraft = snapshot.rosters.find(
            (r) =>
              r.status !== 'PUBLISHED' &&
              r.status !== 'NEEDS_REVISION' &&
              affectedDates.some(
                (d) => Number(d.slice(0, 4)) === r.year && Number(d.slice(5, 7)) === r.month
              )
          );
          setRepairPrompt(
            matchingDraft
              ? {
                  rosterId: matchingDraft.id,
                  rosterTitle: matchingDraft.title,
                  dates: affectedDates,
                }
              : null
          );
        }
      }
      setNotice({
        kind: 'success',
        message: `Leave marked ${nextStatus}. Active rosters automatically revalidated.`,
      });
      await refresh();
    } catch (err) {
      setNotice({ kind: 'error', message: err instanceof Error ? err.message : 'Update failed' });
    } finally {
      setSaving(false);
    }
  };

  const handleCreateHoliday = async (e: React.FormEvent) => {
    e.preventDefault();
    setSaving(true);
    try {
      const res = await fetch('/api/holidays', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          name: holidayName,
          date: holidayDate,
          region: holidayRegion,
          description: holidayDesc,
        }),
      });
      const json = await res.json();
      if (!res.ok) throw new Error(json.error || 'Failed to add holiday');
      setHolidayDialog(false);
      setHolidayName('');
      setHolidayDesc('');
      setNotice({
        kind: 'success',
        message: `Added public holiday ${holidayName} (${holidayDate}) and revalidated rosters.`,
      });
      await refresh();
    } catch (err) {
      setNotice({ kind: 'error', message: err instanceof Error ? err.message : 'Save failed' });
    } finally {
      setSaving(false);
    }
  };

  const handleDeleteHoliday = async () => {
    if (!deleteHolidayId) return;
    setSaving(true);
    try {
      const res = await fetch(`/api/holidays/${deleteHolidayId}`, { method: 'DELETE' });
      if (!res.ok) throw new Error('Failed to delete holiday');
      setDeleteHolidayId(null);
      setNotice({ kind: 'success', message: 'Public holiday removed and rosters revalidated.' });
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
        title="Leaves & Holidays"
        description="Approve employee time off, manage comp-offs, and configure public holidays."
        actions={
          <>
            <Button variant="outline" onClick={() => setHolidayDialog(true)}>
              <CalendarPlus className="h-4 w-4" />
              Add Public Holiday
            </Button>
            <Button onClick={openLeaveModal}>
              <Plus className="h-4 w-4" />
              Add Leave / Comp-Off
            </Button>
          </>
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
            Leave updated for <strong>{repairPrompt.dates.join(', ')}</strong>. Preview automated
            coverage repairs for <strong>{repairPrompt.rosterTitle}</strong> without rebuilding the
            full month.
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

      <Tabs defaultValue="leaves">
        <TabsList>
          <TabsTrigger value="leaves">
            Leave & Comp-Off Requests ({snapshot.leaveRequests.length})
          </TabsTrigger>
          <TabsTrigger value="holidays">
            Public Holiday Calendar ({snapshot.publicHolidays.length})
          </TabsTrigger>
        </TabsList>

        <TabsContent value="leaves" className="space-y-4">
          <div className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
            <div className="flex flex-wrap items-center gap-2">
              {(['ALL', 'PENDING', 'APPROVED', 'REJECTED'] as const).map((st) => (
                <Button
                  key={st}
                  size="sm"
                  variant={statusFilter === st ? 'default' : 'outline'}
                  onClick={() => setStatusFilter(st)}
                >
                  {st}
                </Button>
              ))}
            </div>
            <div className="relative w-full sm:w-64">
              <Search className="absolute left-3 top-2.5 h-4 w-4 text-slate-400" />
              <Input
                placeholder="Search employee or reason..."
                value={leaveSearch}
                onChange={(e) => setLeaveSearch(e.target.value)}
                className="pl-9"
              />
            </div>
          </div>

          <Card>
            <CardContent className="p-0">
              {filteredLeaves.length === 0 ? (
                <div className="p-6">
                  <EmptyState
                    title="No leave requests match filters"
                    description="Adjust status filters or record a new leave or comp-off request."
                    action={
                      <Button
                        size="sm"
                        variant="outline"
                        onClick={() => {
                          setStatusFilter('ALL');
                          setLeaveSearch('');
                        }}
                      >
                        Reset Filters
                      </Button>
                    }
                  />
                </div>
              ) : (
                <Table>
                  <TableHeader>
                    <TableRow>
                      <TableHead>Employee</TableHead>
                      <TableHead>Type</TableHead>
                      <TableHead>Dates</TableHead>
                      <TableHead>Reason</TableHead>
                      <TableHead>Status</TableHead>
                      <TableHead className="text-right">Approval</TableHead>
                    </TableRow>
                  </TableHeader>
                  <TableBody>
                    {filteredLeaves.map((leave) => {
                      const emp = empMap.get(leave.employeeId);
                      return (
                        <TableRow key={leave.id}>
                          <TableCell>
                            <div className="font-semibold text-slate-900">
                              {emp?.fullName ?? leave.employeeId}
                            </div>
                            <div className="text-xs text-slate-500">{emp?.employeeCode}</div>
                          </TableCell>
                          <TableCell>
                            <Badge variant={leave.leaveType === 'COMP_OFF' ? 'purple' : 'secondary'}>
                              {leave.leaveType}
                            </Badge>
                          </TableCell>
                          <TableCell className="text-xs font-medium text-slate-700">
                            {leave.startDate} → {leave.endDate}
                          </TableCell>
                          <TableCell className="text-xs text-slate-600 max-w-xs">
                            {leave.reason}
                          </TableCell>
                          <TableCell>
                            <Badge
                              variant={
                                leave.status === 'APPROVED'
                                  ? 'success'
                                  : leave.status === 'PENDING'
                                    ? 'warning'
                                    : 'danger'
                              }
                            >
                              {leave.status}
                            </Badge>
                          </TableCell>
                          <TableCell className="text-right">
                            <div className="inline-flex items-center gap-1">
                              {leave.status !== 'APPROVED' && (
                                <Button
                                  size="sm"
                                  variant="outline"
                                  disabled={saving}
                                  onClick={() => handleUpdateLeaveStatus(leave.id, 'APPROVED')}
                                  className="text-emerald-700 hover:bg-emerald-50"
                                >
                                  <Check className="h-3.5 w-3.5" />
                                  Approve
                                </Button>
                              )}
                              {leave.status !== 'REJECTED' && (
                                <Button
                                  size="sm"
                                  variant="ghost"
                                  disabled={saving}
                                  onClick={() => handleUpdateLeaveStatus(leave.id, 'REJECTED')}
                                  className="text-rose-600"
                                >
                                  <X className="h-3.5 w-3.5" />
                                  Reject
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
        </TabsContent>

        <TabsContent value="holidays">
          <Card>
            <CardHeader>
              <CardTitle>Configured Public Holidays</CardTitle>
              <CardDescription>
                Brands using Public Holidays Off or Sundays & Holidays Off automatically skip staffing on these dates. 365-day brands remain active.
              </CardDescription>
            </CardHeader>
            <CardContent className="p-0">
              <Table>
                <TableHeader>
                  <TableRow>
                    <TableHead>Holiday</TableHead>
                    <TableHead>Date</TableHead>
                    <TableHead>Region</TableHead>
                    <TableHead>Operational Notes</TableHead>
                    <TableHead className="text-right">Remove</TableHead>
                  </TableRow>
                </TableHeader>
                <TableBody>
                  {snapshot.publicHolidays.map((hol) => (
                    <TableRow key={hol.id}>
                      <TableCell className="font-semibold text-slate-900">{hol.name}</TableCell>
                      <TableCell>
                        <Badge variant="default">{hol.date}</Badge>
                      </TableCell>
                      <TableCell className="text-xs text-slate-600">{hol.region}</TableCell>
                      <TableCell className="text-xs text-slate-500">
                        {hol.description || 'Standard public holiday'}
                      </TableCell>
                      <TableCell className="text-right">
                        <Button
                          size="sm"
                          variant="ghost"
                          aria-label={`Remove ${hol.name}`}
                          title={`Remove ${hol.name}`}
                          className="text-rose-600"
                          onClick={() => setDeleteHolidayId(hol.id)}
                        >
                          <Trash2 className="h-3.5 w-3.5" />
                          Remove
                        </Button>
                      </TableCell>
                    </TableRow>
                  ))}
                </TableBody>
              </Table>
            </CardContent>
          </Card>
        </TabsContent>
      </Tabs>

      <Dialog open={leaveDialog} onOpenChange={setLeaveDialog}>
        <DialogContent>
          <DialogHeader>
            <DialogTitle>Record Leave / Comp-Off Request</DialogTitle>
            <DialogDescription>
              Approving leave immediately blocks scheduling and triggers conflict validation across affected brands.
            </DialogDescription>
          </DialogHeader>
          <form onSubmit={handleCreateLeave} className="space-y-4">
            <div>
              <label className="mb-1 block text-xs font-medium text-slate-700">Employee</label>
              <NativeSelect value={employeeId} onChange={(e) => setEmployeeId(e.target.value)}>
                {snapshot.employees.map((e) => (
                  <option key={e.id} value={e.id}>
                    {e.fullName} ({e.employeeCode})
                  </option>
                ))}
              </NativeSelect>
            </div>
            <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
              <div>
                <label className="mb-1 block text-xs font-medium text-slate-700">Leave Type</label>
                <NativeSelect
                  value={leaveType}
                  onChange={(e) => setLeaveType(e.target.value as LeaveType)}
                >
                  <option value="PLANNED">Planned Leave</option>
                  <option value="SICK">Sick Leave</option>
                  <option value="EMERGENCY">Emergency Leave</option>
                  <option value="COMP_OFF">Comp-Off</option>
                </NativeSelect>
              </div>
              <div>
                <label className="mb-1 block text-xs font-medium text-slate-700">Status</label>
                <NativeSelect
                  value={leaveStatus}
                  onChange={(e) => setLeaveStatus(e.target.value as LeaveStatus)}
                >
                  <option value="APPROVED">Approved</option>
                  <option value="PENDING">Pending</option>
                  <option value="REJECTED">Rejected</option>
                </NativeSelect>
              </div>
              <div>
                <label className="mb-1 block text-xs font-medium text-slate-700">Start Date</label>
                <Input
                  type="date"
                  required
                  value={startDate}
                  onChange={(e) => setStartDate(e.target.value)}
                />
              </div>
              <div>
                <label className="mb-1 block text-xs font-medium text-slate-700">End Date</label>
                <Input
                  type="date"
                  required
                  value={endDate}
                  onChange={(e) => setEndDate(e.target.value)}
                />
              </div>
            </div>
            <div>
              <label className="mb-1 block text-xs font-medium text-slate-700">Reason</label>
              <Textarea
                required
                placeholder="Reason for leave or comp-off date worked..."
                value={reason}
                onChange={(e) => setReason(e.target.value)}
              />
              {leaveType === 'COMP_OFF' && (
                <p className="mt-1.5 text-xs text-slate-600">
                  Available comp-off balance for{' '}
                  <strong>{empMap.get(employeeId)?.fullName ?? 'employee'}</strong>:{' '}
                  <strong>{empMap.get(employeeId)?.compOffBalance ?? 0} day(s)</strong>
                  {(empMap.get(employeeId)?.compOffBalance ?? 0) === 0 &&
                    leaveStatus === 'APPROVED' && (
                      <span className="text-rose-600">
                        {' '}
                        — balance is 0, approval will be blocked.
                      </span>
                    )}
                </p>
              )}
            </div>
            <DialogFooter>
              <Button type="button" variant="outline" onClick={() => setLeaveDialog(false)}>
                Cancel
              </Button>
              <Button type="submit" disabled={saving}>
                {saving ? 'Saving...' : 'Submit Leave'}
              </Button>
            </DialogFooter>
          </form>
        </DialogContent>
      </Dialog>

      <Dialog open={holidayDialog} onOpenChange={setHolidayDialog}>
        <DialogContent>
          <DialogHeader>
            <DialogTitle>Add Public Holiday</DialogTitle>
            <DialogDescription>
              Only 365-day processes remain scheduled on configured public holidays.
            </DialogDescription>
          </DialogHeader>
          <form onSubmit={handleCreateHoliday} className="space-y-4">
            <div>
              <label className="mb-1 block text-xs font-medium text-slate-700">Holiday Name</label>
              <Input
                required
                placeholder="e.g. Year-End Bank Holiday"
                value={holidayName}
                onChange={(e) => setHolidayName(e.target.value)}
              />
            </div>
            <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
              <div>
                <label className="mb-1 block text-xs font-medium text-slate-700">Date</label>
                <Input
                  type="date"
                  required
                  value={holidayDate}
                  onChange={(e) => setHolidayDate(e.target.value)}
                />
              </div>
              <div>
                <label className="mb-1 block text-xs font-medium text-slate-700">Region</label>
                <Input
                  required
                  placeholder="e.g. IN or US"
                  value={holidayRegion}
                  onChange={(e) => setHolidayRegion(e.target.value)}
                />
              </div>
            </div>
            <div>
              <label className="mb-1 block text-xs font-medium text-slate-700">Description</label>
              <Textarea value={holidayDesc} onChange={(e) => setHolidayDesc(e.target.value)} />
            </div>
            <DialogFooter>
              <Button type="button" variant="outline" onClick={() => setHolidayDialog(false)}>
                Cancel
              </Button>
              <Button type="submit" disabled={saving}>
                {saving ? 'Adding...' : 'Add Holiday'}
              </Button>
            </DialogFooter>
          </form>
        </DialogContent>
      </Dialog>

      <ConfirmDialog
        open={Boolean(deleteHolidayId)}
        onOpenChange={(open) => !open && setDeleteHolidayId(null)}
        title="Remove Public Holiday?"
        description="Removing this public holiday immediately revalidates active monthly rosters because holiday-off brands may require staffing on that date."
        confirmLabel="Remove Holiday"
        destructive
        loading={saving}
        onConfirm={handleDeleteHoliday}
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
                message: `Applied ${json.changes?.length ?? 0} targeted repair(s) on ${repairPrompt.dates.join(', ')} and revalidated.`,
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
