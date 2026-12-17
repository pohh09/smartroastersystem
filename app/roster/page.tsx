'use client';

import * as React from 'react';
import Link from 'next/link';
import { useSearchParams } from 'next/navigation';
import {
  AlertTriangle,
  Calendar as CalendarIcon,
  CheckCircle2,
  Download,
  Pencil,
  Play,
  RefreshCw,
  Send,
  ShieldCheck,
  Table as TableIcon,
} from 'lucide-react';
import { PageHeader } from '@/components/layout/PageHeader';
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
import { InfoTip } from '@/components/ui/help';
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
import { Tabs, TabsContent, TabsList, TabsTrigger } from '@/components/ui/tabs';
import type {
  RosterAllocation,
  RosterDayStatus,
  RosterEntry,
  ShiftType,
} from '@/lib/domain/types';
import { useRosterSnapshot } from '@/lib/hooks/useRosterSnapshot';
import { getRequiredStaffingForDate, isOperatingDay } from '@/lib/scheduling/calendar';
import {
  getMonthDates,
  getWeekdayFromISO,
  MONTH_NAMES,
  OPERATING_PATTERN_LABELS,
  WEEKDAY_SHORT,
} from '@/lib/utils';

const STATUS_STYLE: Record<RosterDayStatus, { short: string; cls: string; label: string }> = {
  WORKING: {
    short: 'W',
    cls: 'bg-indigo-50 text-indigo-800 border-indigo-200 hover:bg-indigo-100',
    label: 'Working',
  },
  WEEKLY_OFF: {
    short: 'WO',
    cls: 'bg-slate-100 text-slate-600 border-slate-200 hover:bg-slate-200',
    label: 'Weekly Off',
  },
  PUBLIC_HOLIDAY: {
    short: 'PH',
    cls: 'bg-amber-50 text-amber-800 border-amber-200 hover:bg-amber-100',
    label: 'Public Holiday',
  },
  LEAVE: {
    short: 'LV',
    cls: 'bg-rose-50 text-rose-700 border-rose-200 hover:bg-rose-100',
    label: 'Approved Leave',
  },
  COMP_OFF: {
    short: 'CO',
    cls: 'bg-violet-50 text-violet-700 border-violet-200 hover:bg-violet-100',
    label: 'Comp-Off',
  },
  UNAVAILABLE: {
    short: 'UA',
    cls: 'bg-rose-100 text-rose-900 border-rose-300 hover:bg-rose-200',
    label: 'Unavailable',
  },
  UNASSIGNED: {
    short: 'AV',
    cls: 'bg-teal-50 text-teal-700 border-teal-200 hover:bg-teal-100',
    label: 'Available / Unassigned',
  },
};

const VALID_VIEWS = new Set(['company', 'pod', 'brand', 'process', 'employee']);

export default function MonthlyRosterPage() {
  return (
    <React.Suspense fallback={<LoadingState message="Loading roster workspace..." />}>
      <MonthlyRosterContent />
    </React.Suspense>
  );
}

function MonthlyRosterContent() {
  const { snapshot, loading, error, refresh } = useRosterSnapshot();
  const searchParams = useSearchParams();

  const [selectedMonth, setSelectedMonth] = React.useState(12);
  const [selectedYear, setSelectedYear] = React.useState(2026);
  const [selectedRosterId, setSelectedRosterId] = React.useState('');
  const [activeView, setActiveView] = React.useState('company');
  const [selectedPodId, setSelectedPodId] = React.useState('ALL');
  const [selectedBrandId, setSelectedBrandId] = React.useState('ALL');
  const [selectedProcessCat, setSelectedProcessCat] = React.useState('ALL');
  const [selectedEmployeeId, setSelectedEmployeeId] = React.useState('');
  const [employeeDisplayMode, setEmployeeDisplayMode] = React.useState<'calendar' | 'table'>('calendar');

  React.useEffect(() => {
    const viewParam = searchParams.get('view');
    const podParam = searchParams.get('podId');
    const brandParam = searchParams.get('brandId');
    const empParam = searchParams.get('employeeId');
    if (viewParam && VALID_VIEWS.has(viewParam)) {
      setActiveView(viewParam);
    }
    if (podParam) {
      setSelectedPodId(podParam);
      if (!viewParam) setActiveView('pod');
    }
    if (brandParam) {
      setSelectedBrandId(brandParam);
      if (!viewParam) setActiveView('brand');
    }
    if (empParam) {
      setSelectedEmployeeId(empParam);
      if (!viewParam) setActiveView('employee');
    }
  }, [searchParams]);

  const [busy, setBusy] = React.useState(false);
  const [regenConfirmOpen, setRegenConfirmOpen] = React.useState(false);
  const [notice, setNotice] = React.useState<{ kind: 'success' | 'error'; message: string } | null>(null);

  const [editEntry, setEditEntry] = React.useState<RosterEntry | null>(null);
  const [editStatus, setEditStatus] = React.useState<RosterDayStatus>('WORKING');
  const [editAllocations, setEditAllocations] = React.useState<RosterAllocation[]>([]);
  const [editNotes, setEditNotes] = React.useState('');
  const [editError, setEditError] = React.useState<string | null>(null);
  const [addBrandId, setAddBrandId] = React.useState('');
  const [addProcessId, setAddProcessId] = React.useState('');
  const [addShiftType, setAddShiftType] = React.useState<ShiftType>('GENERAL');

  React.useEffect(() => {
    if (snapshot && !selectedEmployeeId && snapshot.employees.length > 0) {
      setSelectedEmployeeId(snapshot.employees[0].id);
    }
  }, [snapshot, selectedEmployeeId]);

  if (loading) return <LoadingState message="Loading roster workspace..." />;
  if (error || !snapshot) return <ErrorState message={error ?? 'Failed to load'} onRetry={refresh} />;

  const monthRosters = snapshot.rosters
    .filter((r) => r.month === selectedMonth && r.year === selectedYear)
    .sort((a, b) => (b.version ?? 1) - (a.version ?? 1));
  const activeRoster =
    monthRosters.find((r) => r.id === selectedRosterId) ?? monthRosters[0] ?? null;
  const isLockedPublished =
    activeRoster?.status === 'PUBLISHED' || activeRoster?.status === 'NEEDS_REVISION';
  const monthDates = getMonthDates(selectedYear, selectedMonth);

  const empMap = new Map(snapshot.employees.map((e) => [e.id, e]));
  const podMap = new Map(snapshot.pods.map((p) => [p.id, p]));
  const brandMap = new Map(snapshot.brands.map((b) => [b.id, b]));
  const procMap = new Map(snapshot.processes.map((p) => [p.id, p]));
  const ruleByProc = new Map(snapshot.workingRules.map((r) => [r.processId, r]));

  const rosterEntries = activeRoster
    ? snapshot.rosterEntries.filter((e) => e.rosterId === activeRoster.id)
    : [];
  const rosterConflicts = activeRoster
    ? snapshot.conflicts.filter((c) => c.rosterId === activeRoster.id && c.status === 'OPEN')
    : [];

  const entryLookup = new Map<string, RosterEntry>();
  for (const e of rosterEntries) {
    entryLookup.set(`${e.employeeId}:${e.date}`, e);
  }

  const handleGenerate = async (preserveManualEdits = false) => {
    setBusy(true);
    setNotice(null);
    try {
      const res = await fetch('/api/rosters/generate', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          month: selectedMonth,
          year: selectedYear,
          preserveManualEdits,
        }),
      });
      const json = await res.json();
      if (!res.ok) throw new Error(json.error || 'Failed to generate roster');
      if (json.roster?.id) setSelectedRosterId(json.roster.id);
      setNotice({
        kind: json.isValid ? 'success' : 'error',
        message: json.isValid
          ? `Generated ${MONTH_NAMES[selectedMonth - 1]} ${selectedYear} roster (${json.roster.summary.coveragePercentage}% coverage, 0 critical conflicts${json.roster.summary.warningConflicts > 0 ? `, ${json.roster.summary.warningConflicts} warning(s)` : ''}).`
          : `Generated ${MONTH_NAMES[selectedMonth - 1]} ${selectedYear} roster, but ${json.roster.summary.criticalConflicts} critical constraint conflict(s) require manager resolution.`,
      });
      await refresh();
    } catch (err) {
      setNotice({ kind: 'error', message: err instanceof Error ? err.message : 'Generation failed' });
    } finally {
      setBusy(false);
    }
  };

  const handleValidate = async () => {
    if (!activeRoster) return;
    setBusy(true);
    try {
      const res = await fetch(`/api/rosters/${activeRoster.id}/validate`, { method: 'POST' });
      const json = await res.json();
      if (!res.ok) throw new Error(json.error || 'Validation failed');
      const crit = json.roster.summary.criticalConflicts;
      setNotice({
        kind: crit === 0 ? 'success' : 'error',
        message:
          crit === 0
            ? 'Validation passed: 0 open critical conflicts.'
            : `Validation flagged ${crit} open critical conflict(s). Review Conflict Center.`,
      });
      await refresh();
    } catch (err) {
      setNotice({ kind: 'error', message: err instanceof Error ? err.message : 'Validation failed' });
    } finally {
      setBusy(false);
    }
  };

  const handlePublish = async () => {
    if (!activeRoster) return;
    setBusy(true);
    try {
      const res = await fetch(`/api/rosters/${activeRoster.id}/publish`, { method: 'POST' });
      const json = await res.json();
      if (!res.ok) throw new Error(json.error || 'Publish blocked');
      setNotice({
        kind: 'success',
        message: `${activeRoster.title} published successfully!`,
      });
      await refresh();
    } catch (err) {
      setNotice({ kind: 'error', message: err instanceof Error ? err.message : 'Publish failed' });
    } finally {
      setBusy(false);
    }
  };

  const openCellEditor = (entry: RosterEntry) => {
    setEditEntry(entry);
    setEditStatus(entry.status);
    setEditAllocations([...entry.allocations]);
    setEditNotes(entry.notes ?? '');
    setEditError(null);
    const firstBrand = snapshot.brands[0];
    const firstProc = snapshot.processes.find((p) => p.brandId === firstBrand?.id);
    setAddBrandId(firstBrand?.id ?? '');
    setAddProcessId(firstProc?.id ?? '');
    setAddShiftType('GENERAL');
  };

  const handleSaveEntry = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!activeRoster || !editEntry) return;
    if (editStatus === 'WORKING' && editAllocations.length === 0) {
      setEditError('A WORKING day must include at least one brand/process allocation.');
      return;
    }
    setBusy(true);
    setEditError(null);
    try {
      const res = await fetch(`/api/rosters/${activeRoster.id}/entries`, {
        method: 'PATCH',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          entryId: editEntry.id,
          status: editStatus,
          allocations: editStatus === 'WORKING' ? editAllocations : [],
          notes: editNotes,
        }),
      });
      const json = await res.json();
      if (!res.ok) throw new Error(json.error || 'Update failed');
      setEditEntry(null);
      setEditError(null);
      const crit = json.roster.summary.criticalConflicts;
      setNotice({
        kind: crit === 0 ? 'success' : 'error',
        message:
          crit === 0
            ? 'Schedule cell updated and revalidated — all constraints satisfied.'
            : `Schedule cell updated and revalidated — ${crit} open critical conflict(s) detected.`,
      });
      await refresh();
    } catch (err) {
      const msg = err instanceof Error ? err.message : 'Update failed';
      setEditError(msg);
      setNotice({ kind: 'error', message: msg });
    } finally {
      setBusy(false);
    }
  };

  const activeEmployees = snapshot.employees.filter((e) => e.employmentStatus !== 'INACTIVE');
  const podFilteredEmployees =
    selectedPodId === 'ALL'
      ? activeEmployees
      : activeEmployees.filter((e) => e.podId === selectedPodId);

  const brandList =
    selectedBrandId === 'ALL'
      ? snapshot.brands.filter((b) => b.status === 'ACTIVE')
      : snapshot.brands.filter((b) => b.id === selectedBrandId);

  const selectedEmp = empMap.get(selectedEmployeeId);

  return (
    <div className="space-y-6">
      <PageHeader
        title="Monthly Roster"
        description="Generate, review, edit, validate, and publish monthly employee schedules."
        actions={
          <div className="flex flex-wrap items-center gap-2">
            <NativeSelect
              aria-label="Select month"
              value={selectedMonth}
              onChange={(e) => setSelectedMonth(Number(e.target.value))}
              className="w-36"
            >
              {MONTH_NAMES.map((m, idx) => (
                <option key={m} value={idx + 1}>
                  {m}
                </option>
              ))}
            </NativeSelect>
            <NativeSelect
              aria-label="Select year"
              value={selectedYear}
              onChange={(e) => setSelectedYear(Number(e.target.value))}
              className="w-24"
            >
              {[2026, 2027].map((y) => (
                <option key={y} value={y}>
                  {y}
                </option>
              ))}
            </NativeSelect>
            {monthRosters.length > 1 && activeRoster && (
              <NativeSelect
                aria-label="Select roster version"
                value={activeRoster.id}
                onChange={(e) => setSelectedRosterId(e.target.value)}
                className="w-44"
              >
                {monthRosters.map((r) => (
                  <option key={r.id} value={r.id}>
                    v{r.version ?? 1} · {r.status.replace('_', ' ')}
                  </option>
                ))}
              </NativeSelect>
            )}
            <Button
              onClick={() => (activeRoster ? setRegenConfirmOpen(true) : handleGenerate(false))}
              disabled={busy}
            >
              <Play className="h-4 w-4" />
              {activeRoster ? 'Regenerate Roster' : 'Generate Roster'}
            </Button>
            {activeRoster && (
              <>
                <Button
                  variant="outline"
                  onClick={handleValidate}
                  disabled={busy}
                  title="Run independent constraint validation across all dates and processes"
                >
                  <ShieldCheck className="h-4 w-4" />
                  Validate
                </Button>
                <Button
                  variant={
                    activeRoster.summary.criticalConflicts === 0 && !isLockedPublished
                      ? 'default'
                      : 'outline'
                  }
                  onClick={handlePublish}
                  disabled={busy || activeRoster.status === 'PUBLISHED'}
                  title={
                    activeRoster.status === 'PUBLISHED'
                      ? 'This roster version is already published'
                      : activeRoster.summary.criticalConflicts > 0
                        ? `Blocked: ${activeRoster.summary.criticalConflicts} unresolved critical conflict(s)`
                        : 'Publish validated roster'
                  }
                >
                  <Send className="h-4 w-4" />
                  {activeRoster.status === 'PUBLISHED'
                    ? 'Published'
                    : activeRoster.summary.criticalConflicts > 0
                      ? `Publish (Blocked: ${activeRoster.summary.criticalConflicts})`
                      : 'Publish'}
                </Button>
              </>
            )}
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

      {!activeRoster ? (
        <EmptyState
          title={`No roster for ${MONTH_NAMES[selectedMonth - 1]} ${selectedYear}`}
          description="Click Generate Roster to build the monthly schedule based on brand calendars, weekly offs, holidays, and approved leaves."
          action={
            <Button onClick={() => handleGenerate(false)} disabled={busy}>
              <Play className="h-4 w-4" />
              Generate {MONTH_NAMES[selectedMonth - 1]} {selectedYear} Roster
            </Button>
          }
        />
      ) : (
        <>
          <div className="grid grid-cols-2 gap-3 sm:grid-cols-3 lg:grid-cols-6">
            <Card>
              <CardContent className="p-3.5">
                <span className="text-[11px] font-medium uppercase text-slate-500">Status</span>
                <div className="mt-1">
                  <Badge
                    variant={
                      activeRoster.status === 'PUBLISHED'
                        ? 'success'
                        : activeRoster.status === 'VALIDATED'
                          ? 'default'
                          : 'danger'
                    }
                  >
                    {activeRoster.status.replace('_', ' ')}
                  </Badge>
                </div>
              </CardContent>
            </Card>
            <Card>
              <CardContent className="p-3.5">
                <span className="text-[11px] font-medium uppercase text-slate-500">Coverage</span>
                <p className="mt-1 text-lg font-bold text-slate-900">
                  {activeRoster.summary.coveragePercentage}%
                </p>
              </CardContent>
            </Card>
            <Card>
              <CardContent className="p-3.5">
                <span className="text-[11px] font-medium uppercase text-slate-500">
                  Working Shifts
                </span>
                <p className="mt-1 text-lg font-bold text-indigo-700">
                  {activeRoster.summary.workingAssignments}
                </p>
              </CardContent>
            </Card>
            <Card>
              <CardContent className="p-3.5">
                <span className="text-[11px] font-medium uppercase text-slate-500">
                  Weekly Offs / Holidays
                </span>
                <p className="mt-1 text-lg font-bold text-slate-800">
                  {activeRoster.summary.weeklyOffs} / {activeRoster.summary.holidayOffs}
                </p>
              </CardContent>
            </Card>
            <Card>
              <CardContent className="p-3.5">
                <span className="text-[11px] font-medium uppercase text-slate-500">
                  Approved Leaves
                </span>
                <p className="mt-1 text-lg font-bold text-amber-700">
                  {activeRoster.summary.leaveDays}
                </p>
              </CardContent>
            </Card>
            <Card>
              <CardContent className="p-3.5">
                <span className="flex items-center gap-1 text-[11px] font-medium uppercase text-slate-500">
                  Open Conflicts
                  <InfoTip text="Critical conflicts block publishing until resolved; Warnings indicate soft preferences (like weekly-off day) overridden to protect staffing." />
                </span>
                <div className="mt-1 flex items-center gap-2">
                  <span
                    className={`text-lg font-bold ${
                      activeRoster.summary.criticalConflicts > 0
                        ? 'text-rose-600'
                        : 'text-emerald-600'
                    }`}
                  >
                    {activeRoster.summary.criticalConflicts} Crit
                  </span>
                  <span className="text-xs text-slate-500">
                    · {activeRoster.summary.warningConflicts} Warn
                  </span>
                </div>
              </CardContent>
            </Card>
          </div>

          {isLockedPublished && (
            <div className="flex flex-col gap-2 rounded-xl border border-amber-200 bg-amber-50 px-4 py-3 text-xs text-amber-900 sm:flex-row sm:items-center sm:justify-between">
              <span>
                {activeRoster.status === 'NEEDS_REVISION'
                  ? 'This published roster has new conflicts caused by recent data changes. Published entries stay locked — create a new draft version to revise and republish.'
                  : 'This roster version is published and locked. Regenerating creates a new editable draft version without modifying published history.'}
              </span>
              <Button size="sm" variant="outline" onClick={() => handleGenerate(true)} disabled={busy}>
                <RefreshCw className="h-3.5 w-3.5" />
                Create New Draft Version
              </Button>
            </div>
          )}

          {rosterConflicts.some((c) => c.severity === 'CRITICAL') && (
            <div className="flex flex-col gap-2 rounded-xl border border-rose-200 bg-rose-50 px-4 py-3 text-xs text-rose-800 sm:flex-row sm:items-center sm:justify-between">
              <div className="flex items-center gap-2">
                <AlertTriangle className="h-4 w-4 shrink-0 text-rose-600" />
                <span>
                  This roster has{' '}
                  <strong>
                    {rosterConflicts.filter((c) => c.severity === 'CRITICAL').length} unresolved
                    critical conflict(s)
                  </strong>
                  . Publishing is blocked until resolved.
                </span>
              </div>
              <div className="flex flex-wrap items-center gap-2">
                <Button size="sm" variant="outline" onClick={() => handleGenerate(true)} disabled={busy}>
                  <RefreshCw className="h-3.5 w-3.5" />
                  Regenerate Keeping Manual Edits
                </Button>
                <Button size="sm" variant="destructive" asChild>
                  <Link href="/conflicts">Resolve in Conflict Center</Link>
                </Button>
              </div>
            </div>
          )}

          <div className="rounded-lg border border-slate-200 bg-white px-4 py-3 text-xs space-y-2">
            <div className="flex flex-wrap items-center justify-between gap-3">
              <div className="flex flex-wrap items-center gap-2.5">
                <span className="font-semibold text-slate-700">Legend:</span>
                {Object.entries(STATUS_STYLE).map(([k, v]) => (
                  <span key={k} className="inline-flex items-center gap-1.5">
                    <span className={`rounded border px-1.5 py-0.5 font-mono text-[10px] font-bold ${v.cls}`}>
                      {v.short}
                    </span>
                    <span className="text-slate-600">{v.label}</span>
                  </span>
                ))}
              </div>
              <Button size="sm" variant="outline" asChild>
                <Link href="/reports">
                  <Download className="h-3.5 w-3.5" />
                  Export CSV
                </Link>
              </Button>
            </div>
            <p className="text-[11px] text-slate-500">
              Rows = employees · Columns = calendar dates · Click any cell to edit manually (blue corner dot = manual edit).
            </p>
          </div>

          <Tabs value={activeView} onValueChange={setActiveView}>
            <TabsList className="flex-wrap h-auto">
              <TabsTrigger value="company">Company-Wide View</TabsTrigger>
              <TabsTrigger value="pod">Pod-Wise View</TabsTrigger>
              <TabsTrigger value="brand">Brand-Wise View</TabsTrigger>
              <TabsTrigger value="process">Process-Wise View</TabsTrigger>
              <TabsTrigger value="employee">Employee-Wise View</TabsTrigger>
            </TabsList>

            <TabsContent value="company" className="space-y-4">
              <p className="text-xs text-slate-500">
                All {activeEmployees.length} active employees across all pods for {MONTH_NAMES[selectedMonth - 1]} {selectedYear}.
              </p>
              <MatrixScheduleTable
                employees={activeEmployees}
                monthDates={monthDates}
                entryLookup={entryLookup}
                podMap={podMap}
                brandMap={brandMap}
                onSelectEntry={openCellEditor}
              />
            </TabsContent>

            <TabsContent value="pod" className="space-y-4">
              <div className="flex flex-wrap items-center justify-between gap-3">
                <p className="text-xs text-slate-500">
                  Schedule filtered by operational pod.
                </p>
                <NativeSelect
                  aria-label="Filter by operational pod"
                  value={selectedPodId}
                  onChange={(e) => setSelectedPodId(e.target.value)}
                  className="max-w-xs"
                >
                  <option value="ALL">All Operational Pods</option>
                  {snapshot.pods.map((p) => (
                    <option key={p.id} value={p.id}>
                      {p.name}
                    </option>
                  ))}
                </NativeSelect>
              </div>
              {podFilteredEmployees.length === 0 ? (
                <EmptyState
                  title="No employees in this pod"
                  description="Assign employees to this pod or switch to All Operational Pods."
                />
              ) : (
                <MatrixScheduleTable
                  employees={podFilteredEmployees}
                  monthDates={monthDates}
                  entryLookup={entryLookup}
                  podMap={podMap}
                  brandMap={brandMap}
                  onSelectEntry={openCellEditor}
                />
              )}
            </TabsContent>

            <TabsContent value="brand" className="space-y-4">
              <div className="flex flex-wrap items-center justify-between gap-3">
                <p className="text-xs text-slate-500">
                  Daily staffing filled vs. required per brand process (red = gap, OFF = non-operating day).
                </p>
                <NativeSelect
                  aria-label="Filter by brand"
                  value={selectedBrandId}
                  onChange={(e) => setSelectedBrandId(e.target.value)}
                  className="max-w-xs"
                >
                  <option value="ALL">All Active Brands ({snapshot.brands.length})</option>
                  {snapshot.brands.map((b) => (
                    <option key={b.id} value={b.id}>
                      {b.name} ({b.resourceType === 'SINGLE_RESOURCE' ? 'Single' : 'Multi'})
                    </option>
                  ))}
                </NativeSelect>
              </div>

              <div className="space-y-4">
                {brandList.map((brand) => {
                  const procs = snapshot.processes.filter(
                    (p) => p.brandId === brand.id && p.status === 'ACTIVE'
                  );
                  const assignedIds = Array.from(
                    new Set(
                      snapshot.assignments
                        .filter((a) => a.brandId === brand.id && a.status === 'ACTIVE')
                        .map((a) => a.employeeId)
                    )
                  );
                  return (
                    <Card key={brand.id}>
                      <CardHeader className="pb-3">
                        <div className="flex flex-wrap items-center justify-between gap-2">
                          <div>
                            <div className="flex items-center gap-2">
                              <CardTitle>{brand.name}</CardTitle>
                              <Badge
                                variant={
                                  brand.resourceType === 'SINGLE_RESOURCE' ? 'warning' : 'purple'
                                }
                              >
                                {brand.resourceType === 'SINGLE_RESOURCE'
                                  ? 'Single-Resource'
                                  : 'Multi-Resource'}
                              </Badge>
                            </div>
                            <CardDescription className="mt-1">
                              Assigned team:{' '}
                              {assignedIds
                                .map((id) => empMap.get(id)?.fullName ?? id)
                                .join(', ') || 'None'}
                            </CardDescription>
                          </div>
                        </div>
                      </CardHeader>
                      <CardContent className="p-0">
                        <div className="overflow-x-auto">
                          <table className="w-full text-xs border-t border-slate-200">
                            <thead className="bg-slate-50">
                              <tr>
                                <th className="sticky left-0 z-10 bg-slate-50 px-3 py-2 text-left font-semibold text-slate-600 min-w-[200px] border-r border-slate-200">
                                  Process & Rule
                                </th>
                                {monthDates.map((d) => {
                                  const dayNum = d.slice(8);
                                  const wd = getWeekdayFromISO(d);
                                  return (
                                    <th
                                      key={d}
                                      className={`px-1.5 py-1.5 text-center font-medium min-w-[38px] ${
                                        wd === 0 ? 'bg-amber-50/70 text-amber-800' : 'text-slate-500'
                                      }`}
                                    >
                                      <div>{dayNum}</div>
                                      <div className="text-[10px]">{WEEKDAY_SHORT[wd][0]}</div>
                                    </th>
                                  );
                                })}
                              </tr>
                            </thead>
                            <tbody className="divide-y divide-slate-100">
                              {procs.map((proc) => {
                                const rule = ruleByProc.get(proc.id);
                                return (
                                  <tr key={proc.id}>
                                    <td className="sticky left-0 z-10 bg-white px-3 py-2 border-r border-slate-200">
                                      <div className="font-semibold text-slate-900">
                                        {proc.shortCode} · {proc.name}
                                      </div>
                                      <div className="text-[10px] text-slate-500">
                                        {rule
                                          ? OPERATING_PATTERN_LABELS[rule.operatingPattern]
                                          : 'Default'}
                                      </div>
                                    </td>
                                    {monthDates.map((d) => {
                                      const operates = rule
                                        ? isOperatingDay(
                                            d,
                                            rule.operatingPattern,
                                            snapshot.publicHolidays
                                          )
                                        : true;
                                      const req = rule
                                        ? getRequiredStaffingForDate(
                                            d,
                                            rule,
                                            snapshot.publicHolidays
                                          )
                                        : 1;
                                      const scheduledStaff = rosterEntries.filter(
                                        (e) =>
                                          e.date === d &&
                                          e.status === 'WORKING' &&
                                          e.allocations.some(
                                            (a) =>
                                              a.brandId === brand.id && a.processId === proc.id
                                          )
                                      );
                                      const filled = scheduledStaff.length;
                                      const isGap = operates && req > 0 && filled < req;

                                      return (
                                        <td
                                          key={d}
                                          title={
                                            operates
                                              ? `${d}: ${filled}/${req} (${scheduledStaff
                                                  .map((s) => empMap.get(s.employeeId)?.fullName)
                                                  .join(', ')})`
                                              : `${d}: Non-operating day`
                                          }
                                          className="p-1 text-center"
                                        >
                                          {!operates || req === 0 ? (
                                            <span className="inline-block w-full rounded bg-slate-100 py-1 text-[10px] text-slate-400">
                                              OFF
                                            </span>
                                          ) : (
                                            <span
                                              className={`inline-block w-full rounded border py-1 font-mono text-[10px] font-bold ${
                                                isGap
                                                  ? 'border-rose-300 bg-rose-100 text-rose-800'
                                                  : 'border-emerald-200 bg-emerald-50 text-emerald-700'
                                              }`}
                                            >
                                              {filled}/{req}
                                            </span>
                                          )}
                                        </td>
                                      );
                                    })}
                                  </tr>
                                );
                              })}
                            </tbody>
                          </table>
                        </div>
                      </CardContent>
                    </Card>
                  );
                })}
              </div>
            </TabsContent>

            <TabsContent value="process" className="space-y-4">
              <div className="flex flex-wrap items-center justify-between gap-3">
                <p className="text-xs text-slate-500">
                  Monthly required vs. filled staffing slots by process type.
                </p>
                <div className="flex flex-wrap items-center gap-2">
                  {['ALL', 'CS', 'ACC', 'RETENTION', 'NDR', 'CUSTOM'].map((cat) => (
                    <Button
                      key={cat}
                      size="sm"
                      variant={selectedProcessCat === cat ? 'default' : 'outline'}
                      onClick={() => setSelectedProcessCat(cat)}
                    >
                      {cat === 'ALL' ? 'All Processes' : cat}
                    </Button>
                  ))}
                </div>
              </div>
              <Card>
                <CardContent className="p-0">
                  <Table>
                    <TableHeader>
                      <TableRow>
                        <TableHead>Process</TableHead>
                        <TableHead>Brand</TableHead>
                        <TableHead>Operating Calendar</TableHead>
                        <TableHead>Required Slots / Month</TableHead>
                        <TableHead>Filled Slots</TableHead>
                        <TableHead>Coverage</TableHead>
                      </TableRow>
                    </TableHeader>
                    <TableBody>
                      {snapshot.processes
                        .filter(
                          (p) =>
                            p.status === 'ACTIVE' &&
                            (selectedProcessCat === 'ALL' || p.category === selectedProcessCat)
                        )
                        .map((proc) => {
                          const brand = brandMap.get(proc.brandId);
                          const rule = ruleByProc.get(proc.id);
                          let req = 0;
                          let filled = 0;
                          for (const d of monthDates) {
                            if (
                              !rule ||
                              !isOperatingDay(d, rule.operatingPattern, snapshot.publicHolidays)
                            ) {
                              continue;
                            }
                            const r = getRequiredStaffingForDate(
                              d,
                              rule,
                              snapshot.publicHolidays
                            );
                            req += r;
                            const cnt = rosterEntries.filter(
                              (e) =>
                                e.date === d &&
                                e.status === 'WORKING' &&
                                e.allocations.some((a) => a.processId === proc.id)
                            ).length;
                            filled += Math.min(cnt, r);
                          }
                          const pct = req === 0 ? 100 : Math.round((filled / req) * 1000) / 10;

                          return (
                            <TableRow key={proc.id}>
                              <TableCell>
                                <Badge variant="default">{proc.shortCode}</Badge>
                                <span className="ml-2 font-medium text-slate-900">
                                  {proc.name}
                                </span>
                              </TableCell>
                              <TableCell className="text-xs font-medium text-slate-700">
                                {brand?.name}
                              </TableCell>
                              <TableCell className="text-xs text-slate-600">
                                {rule ? OPERATING_PATTERN_LABELS[rule.operatingPattern] : 'Default'}
                              </TableCell>
                              <TableCell className="font-mono text-xs">{req}</TableCell>
                              <TableCell className="font-mono text-xs">{filled}</TableCell>
                              <TableCell>
                                <Badge variant={pct < 100 ? 'danger' : 'success'}>{pct}%</Badge>
                              </TableCell>
                            </TableRow>
                          );
                        })}
                    </TableBody>
                  </Table>
                </CardContent>
              </Card>
            </TabsContent>

            <TabsContent value="employee" className="space-y-4">
              <p className="text-xs text-slate-500">
                Individual monthly schedule in calendar or table layout. Click any day to edit.
              </p>
              <div className="flex flex-wrap items-center justify-between gap-3">
                <NativeSelect
                  value={selectedEmployeeId}
                  onChange={(e) => setSelectedEmployeeId(e.target.value)}
                  className="max-w-sm"
                >
                  {activeEmployees.map((emp) => (
                    <option key={emp.id} value={emp.id}>
                      {emp.employeeCode} — {emp.fullName} ({podMap.get(emp.podId)?.name ?? podMap.get(emp.podId)?.podCode})
                    </option>
                  ))}
                </NativeSelect>

                <div className="inline-flex rounded-lg border border-slate-200 bg-white p-1">
                  <Button
                    size="sm"
                    variant={employeeDisplayMode === 'calendar' ? 'default' : 'ghost'}
                    onClick={() => setEmployeeDisplayMode('calendar')}
                  >
                    <CalendarIcon className="h-3.5 w-3.5" />
                    Calendar
                  </Button>
                  <Button
                    size="sm"
                    variant={employeeDisplayMode === 'table' ? 'default' : 'ghost'}
                    onClick={() => setEmployeeDisplayMode('table')}
                  >
                    <TableIcon className="h-3.5 w-3.5" />
                    Table
                  </Button>
                </div>
              </div>

              {selectedEmp && (
                <Card>
                  <CardHeader>
                    <div className="flex flex-wrap items-center justify-between gap-2">
                      <div>
                        <CardTitle>{selectedEmp.fullName}</CardTitle>
                        <CardDescription>
                          {selectedEmp.employeeCode} · {podMap.get(selectedEmp.podId)?.name} ·
                          Preferred Off:{' '}
                          {selectedEmp.weeklyOffPreferences
                            .map((d) => WEEKDAY_SHORT[d])
                            .join(', ')}
                        </CardDescription>
                      </div>
                      <div className="flex gap-2">
                        <Badge variant="default">
                          Working:{' '}
                          {
                            rosterEntries.filter(
                              (e) => e.employeeId === selectedEmp.id && e.status === 'WORKING'
                            ).length
                          }{' '}
                          days
                        </Badge>
                        <Badge variant="secondary">
                          Off/Hol:{' '}
                          {
                            rosterEntries.filter(
                              (e) =>
                                e.employeeId === selectedEmp.id &&
                                (e.status === 'WEEKLY_OFF' || e.status === 'PUBLIC_HOLIDAY')
                            ).length
                          }{' '}
                          days
                        </Badge>
                        <Badge variant="outline">
                          Available:{' '}
                          {
                            rosterEntries.filter(
                              (e) => e.employeeId === selectedEmp.id && e.status === 'UNASSIGNED'
                            ).length
                          }{' '}
                          days
                        </Badge>
                      </div>
                    </div>
                  </CardHeader>
                  <CardContent>
                    {employeeDisplayMode === 'calendar' ? (
                      <div className="overflow-x-auto">
                        <div className="grid min-w-[640px] grid-cols-7 gap-2">
                        {(['Sun', 'Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat'] as const).map(
                          (dayName) => (
                            <div
                              key={dayName}
                              className="py-1 text-center text-xs font-semibold uppercase text-slate-500"
                            >
                              {dayName}
                            </div>
                          )
                        )}
                        {Array.from({ length: getWeekdayFromISO(monthDates[0]) }).map((_, idx) => (
                          <div key={`pad-${idx}`} className="min-h-[86px] rounded-lg bg-slate-50/50" />
                        ))}
                        {monthDates.map((d) => {
                          const entry = entryLookup.get(`${selectedEmp.id}:${d}`);
                          if (!entry) {
                            return (
                              <div
                                key={d}
                                className="min-h-[86px] rounded-lg border border-dashed border-slate-200 bg-slate-50 p-2 text-left text-slate-400"
                              >
                                <div className="flex items-center justify-between text-xs font-bold">
                                  <span>{Number(d.slice(8))}</span>
                                  <span>—</span>
                                </div>
                                <p className="mt-1 text-[10px]">Not in roster</p>
                              </div>
                            );
                          }
                          const st = STATUS_STYLE[entry.status];
                          return (
                            <button
                              key={d}
                              type="button"
                              onClick={() => entry && openCellEditor(entry)}
                              className={`min-h-[86px] rounded-lg border p-2 text-left transition-colors cursor-pointer ${st.cls}`}
                            >
                              <div className="flex items-center justify-between text-xs font-bold">
                                <span>{Number(d.slice(8))}</span>
                                <span>{st.short}</span>
                              </div>
                              {entry?.status === 'WORKING' && entry.allocations.length > 0 && (
                                <div className="mt-1 space-y-0.5">
                                  {entry.allocations.slice(0, 2).map((a, idx) => (
                                    <div
                                      key={idx}
                                      className="truncate rounded bg-white/80 px-1 py-0.5 text-[10px] font-medium"
                                    >
                                      {brandMap.get(a.brandId)?.name.split(' ')[0]} ·{' '}
                                      {procMap.get(a.processId)?.shortCode}
                                    </div>
                                  ))}
                                  {entry.allocations.length > 2 && (
                                    <div className="text-[10px] font-semibold">
                                      +{entry.allocations.length - 2} more
                                    </div>
                                  )}
                                </div>
                              )}
                              {entry?.status !== 'WORKING' && entry?.notes && (
                                <p className="mt-1 truncate text-[10px] opacity-80">
                                  {entry.notes}
                                </p>
                              )}
                            </button>
                          );
                        })}
                        </div>
                      </div>
                    ) : (
                      <Table>
                        <TableHeader>
                          <TableRow>
                            <TableHead>Date</TableHead>
                            <TableHead>Day</TableHead>
                            <TableHead>Status</TableHead>
                            <TableHead>Brand & Process Allocations</TableHead>
                            <TableHead>Notes</TableHead>
                            <TableHead className="text-right">Edit</TableHead>
                          </TableRow>
                        </TableHeader>
                        <TableBody>
                          {monthDates.map((d) => {
                            const entry = entryLookup.get(`${selectedEmp.id}:${d}`);
                            const wd = getWeekdayFromISO(d);
                            return (
                              <TableRow key={d}>
                                <TableCell className="font-mono text-xs">{d}</TableCell>
                                <TableCell className="text-xs text-slate-600">
                                  {WEEKDAY_SHORT[wd]}
                                </TableCell>
                                <TableCell>
                                  {entry && (
                                    <span
                                      className={`rounded border px-2 py-0.5 text-xs font-semibold ${
                                        STATUS_STYLE[entry.status].cls
                                      }`}
                                    >
                                      {STATUS_STYLE[entry.status].label}
                                    </span>
                                  )}
                                </TableCell>
                                <TableCell>
                                  <div className="flex flex-wrap gap-1">
                                    {entry?.allocations.map((a, idx) => (
                                      <Badge key={idx} variant="outline">
                                        {brandMap.get(a.brandId)?.name} (
                                        {procMap.get(a.processId)?.shortCode})
                                      </Badge>
                                    ))}
                                  </div>
                                </TableCell>
                                <TableCell className="text-xs text-slate-500">
                                  {entry?.notes || '—'}
                                </TableCell>
                                <TableCell className="text-right">
                                  {entry && (
                                    <Button
                                      size="sm"
                                      variant="ghost"
                                      onClick={() => openCellEditor(entry)}
                                    >
                                      <Pencil className="h-3.5 w-3.5" />
                                      Edit
                                    </Button>
                                  )}
                                </TableCell>
                              </TableRow>
                            );
                          })}
                        </TableBody>
                      </Table>
                    )}
                  </CardContent>
                </Card>
              )}
            </TabsContent>
          </Tabs>
        </>
      )}

      <Dialog
        open={Boolean(editEntry)}
        onOpenChange={(o) => {
          if (!o) {
            setEditEntry(null);
            setEditError(null);
          }
        }}
      >
        <DialogContent className="max-w-lg">
          <DialogHeader>
            <DialogTitle>
              Edit Schedule — {editEntry && empMap.get(editEntry.employeeId)?.fullName}
            </DialogTitle>
            <DialogDescription>
              Date: {editEntry?.date}. Mandatory leave, availability, shift, and 7-day weekly-off constraints are enforced on save.
            </DialogDescription>
          </DialogHeader>

          {editError && (
            <StatusNotice
              kind="error"
              message={editError}
              onDismiss={() => setEditError(null)}
            />
          )}

          <form onSubmit={handleSaveEntry} className="space-y-4">
            <div>
              <label className="mb-1 block text-xs font-medium text-slate-700">Day Status</label>
              <NativeSelect
                value={editStatus}
                onChange={(e) => setEditStatus(e.target.value as RosterDayStatus)}
              >
                <option value="WORKING">Working</option>
                <option value="WEEKLY_OFF">Weekly Off</option>
                <option value="PUBLIC_HOLIDAY">Public Holiday</option>
                <option value="LEAVE">Leave</option>
                <option value="COMP_OFF">Comp-Off</option>
                <option value="UNAVAILABLE">Unavailable</option>
                <option value="UNASSIGNED">Available / Unassigned</option>
              </NativeSelect>
            </div>

            {editStatus === 'WORKING' && (
              <div className="space-y-3 rounded-lg border border-slate-200 bg-slate-50 p-3">
                <div className="text-xs font-semibold text-slate-800">
                  Brand & Process Allocations ({editAllocations.length})
                </div>
                {editAllocations.length === 0 ? (
                  <p className="text-xs text-slate-500">
                    No allocations added yet. Add at least one brand process below.
                  </p>
                ) : (
                  <div className="space-y-1.5">
                    {editAllocations.map((alloc, idx) => (
                      <div
                        key={idx}
                        className="flex items-center justify-between rounded border border-slate-200 bg-white px-2.5 py-1.5 text-xs"
                      >
                        <span>
                          <strong>{brandMap.get(alloc.brandId)?.name}</strong> ·{' '}
                          {procMap.get(alloc.processId)?.name} ({alloc.shiftType})
                        </span>
                        <Button
                          type="button"
                          size="sm"
                          variant="ghost"
                          className="h-6 px-2 text-rose-600"
                          onClick={() =>
                            setEditAllocations((prev) => prev.filter((_, i) => i !== idx))
                          }
                        >
                          Remove
                        </Button>
                      </div>
                    ))}
                  </div>
                )}

                <div className="grid grid-cols-1 gap-2 pt-2 border-t border-slate-200 sm:grid-cols-3">
                  <NativeSelect
                    value={addBrandId}
                    onChange={(e) => {
                      const bid = e.target.value;
                      setAddBrandId(bid);
                      const fp = snapshot.processes.find((p) => p.brandId === bid);
                      setAddProcessId(fp?.id ?? '');
                    }}
                  >
                    {snapshot.brands.map((b) => (
                      <option key={b.id} value={b.id}>
                        {b.name}
                      </option>
                    ))}
                  </NativeSelect>
                  <NativeSelect
                    value={addProcessId}
                    onChange={(e) => setAddProcessId(e.target.value)}
                  >
                    {snapshot.processes
                      .filter((p) => p.brandId === addBrandId)
                      .map((p) => (
                        <option key={p.id} value={p.id}>
                          {p.shortCode}
                        </option>
                      ))}
                  </NativeSelect>
                  <div className="flex gap-1">
                    <NativeSelect
                      value={addShiftType}
                      onChange={(e) => setAddShiftType(e.target.value as ShiftType)}
                    >
                      <option value="GENERAL">General</option>
                      <option value="MORNING">Morning</option>
                      <option value="EVENING">Evening</option>
                    </NativeSelect>
                    <Button
                      type="button"
                      size="sm"
                      variant="outline"
                      onClick={() => {
                        if (!addBrandId || !addProcessId) return;
                        setEditAllocations((prev) => [
                          ...prev,
                          {
                            brandId: addBrandId,
                            processId: addProcessId,
                            shiftType: addShiftType,
                            isManualOverride: true,
                          },
                        ]);
                      }}
                    >
                      Add
                    </Button>
                  </div>
                </div>
              </div>
            )}

            <div>
              <label className="mb-1 block text-xs font-medium text-slate-700">Override Notes</label>
              <Input
                value={editNotes}
                onChange={(e) => setEditNotes(e.target.value)}
                placeholder="Reason for manual schedule adjustment..."
              />
            </div>

            {isLockedPublished && (
              <div className="rounded-md border border-amber-200 bg-amber-50 px-3 py-2 text-xs text-amber-900">
                Published rosters cannot be edited directly. Create a new draft version first.
              </div>
            )}

            <DialogFooter>
              <Button type="button" variant="outline" onClick={() => setEditEntry(null)}>
                Cancel
              </Button>
              <Button
                type="submit"
                disabled={
                  busy ||
                  isLockedPublished ||
                  (editStatus === 'WORKING' && editAllocations.length === 0)
                }
              >
                <CheckCircle2 className="h-4 w-4" />
                {busy ? 'Revalidating...' : 'Save & Revalidate'}
              </Button>
            </DialogFooter>
          </form>
        </DialogContent>
      </Dialog>
      <ConfirmDialog
        open={regenConfirmOpen}
        onOpenChange={setRegenConfirmOpen}
        title={`Regenerate ${MONTH_NAMES[selectedMonth - 1]} ${selectedYear} Roster?`}
        description={
          isLockedPublished
            ? 'The published version will stay locked and unchanged. A new editable draft version will be created for this month.'
            : "Regenerating recomputes the entire month from scratch and replaces manual cell edits. Use 'Regenerate Keeping Manual Edits' in the conflict banner if you want to preserve manual overrides."
        }
        confirmLabel="Regenerate Full Month"
        destructive
        loading={busy}
        onConfirm={async () => {
          setRegenConfirmOpen(false);
          await handleGenerate(false);
        }}
      />
    </div>
  );
}

function MatrixScheduleTable({
  employees,
  monthDates,
  entryLookup,
  podMap,
  brandMap,
  onSelectEntry,
}: {
  employees: Array<{ id: string; fullName: string; employeeCode: string; podId: string }>;
  monthDates: string[];
  entryLookup: Map<string, RosterEntry>;
  podMap: Map<string, { podCode: string; name?: string }>;
  brandMap: Map<string, { name: string }>;
  onSelectEntry: (entry: RosterEntry) => void;
}) {
  return (
    <Card>
      <CardContent className="p-0">
        <div className="overflow-x-auto">
          <table className="w-full text-xs">
            <thead className="bg-slate-50 border-b border-slate-200">
              <tr>
                <th className="sticky left-0 z-10 bg-slate-50 px-3 py-2.5 text-left font-semibold text-slate-600 min-w-[190px] border-r border-slate-200">
                  Employee
                </th>
                {monthDates.map((d) => {
                  const wd = getWeekdayFromISO(d);
                  return (
                    <th
                      key={d}
                      className={`px-1 py-2 text-center font-medium min-w-[34px] ${
                        wd === 0 ? 'bg-amber-50/70 text-amber-800' : 'text-slate-500'
                      }`}
                    >
                      <div>{d.slice(8)}</div>
                      <div className="text-[10px]">{WEEKDAY_SHORT[wd][0]}</div>
                    </th>
                  );
                })}
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-100">
              {employees.map((emp) => (
                <tr key={emp.id} className="hover:bg-slate-50/70">
                  <td className="sticky left-0 z-10 bg-white px-3 py-2 border-r border-slate-200">
                    <div className="font-semibold text-slate-900 truncate max-w-[170px]">
                      {emp.fullName}
                    </div>
                    <div
                      className="text-[10px] text-slate-500 truncate max-w-[175px]"
                      title={podMap.get(emp.podId)?.name ?? podMap.get(emp.podId)?.podCode}
                    >
                      {emp.employeeCode} · {podMap.get(emp.podId)?.name ?? podMap.get(emp.podId)?.podCode}
                    </div>
                  </td>
                  {monthDates.map((d) => {
                    const entry = entryLookup.get(`${emp.id}:${d}`);
                    if (!entry) {
                      return (
                        <td key={d} className="p-1 text-center text-slate-300">
                          —
                        </td>
                      );
                    }
                    const style = STATUS_STYLE[entry.status];
                    const firstBrand = entry.allocations[0]
                      ? brandMap.get(entry.allocations[0].brandId)?.name
                      : undefined;
                    return (
                      <td key={d} className="p-0.5 text-center">
                        <button
                          type="button"
                          onClick={() => onSelectEntry(entry)}
                          title={`${emp.fullName} (${d}): ${style.label}${
                            firstBrand ? ` — ${firstBrand}` : ''
                          }`}
                          className={`relative w-full rounded border py-1 font-mono text-[10px] font-bold transition-colors cursor-pointer ${style.cls}`}
                        >
                          {style.short}
                          {entry.isManualEdit && (
                            <span
                              className="absolute right-0.5 top-0.5 h-1.5 w-1.5 rounded-full bg-indigo-600"
                              title="Manual override"
                            />
                          )}
                        </button>
                      </td>
                    );
                  })}
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </CardContent>
    </Card>
  );
}
