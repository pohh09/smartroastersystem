'use client';

import * as React from 'react';
import { Download, FileSpreadsheet } from 'lucide-react';
import { PageHeader } from '@/components/layout/PageHeader';
import { Badge } from '@/components/ui/badge';
import { Button } from '@/components/ui/button';
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from '@/components/ui/card';
import { ContextBanner, InfoTip } from '@/components/ui/help';
import { NativeSelect } from '@/components/ui/input';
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
import { useRosterSnapshot } from '@/lib/hooks/useRosterSnapshot';
import { getRequiredStaffingForDate, isOperatingDay } from '@/lib/scheduling/calendar';
import { getMonthDates, OPERATING_PATTERN_LABELS } from '@/lib/utils';

function downloadCsv(filename: string, headers: string[], rows: Array<Array<string | number>>) {
  const escapeCell = (val: string | number) => {
    const str = String(val ?? '');
    if (/[",\n]/.test(str)) {
      return `"${str.replace(/"/g, '""')}"`;
    }
    return str;
  };
  const csv = [
    headers.map(escapeCell).join(','),
    ...rows.map((row) => row.map(escapeCell).join(',')),
  ].join('\r\n');

  // UTF-8 BOM for seamless Excel compatibility
  const blob = new Blob(['\uFEFF' + csv], { type: 'text/csv;charset=utf-8;' });
  const url = URL.createObjectURL(blob);
  const link = document.createElement('a');
  link.href = url;
  link.download = filename;
  link.click();
  URL.revokeObjectURL(url);
}

export default function ReportsPage() {
  const { snapshot, loading, error, refresh } = useRosterSnapshot();
  const [selectedRosterId, setSelectedRosterId] = React.useState('');
  const [notice, setNotice] = React.useState<{ kind: 'success' | 'error'; message: string } | null>(null);

  if (loading) return <LoadingState message="Compiling roster reports..." />;
  if (error || !snapshot) return <ErrorState message={error ?? 'Failed to load'} onRetry={refresh} />;

  const sortedRosters = [...snapshot.rosters].sort((a, b) =>
    b.year !== a.year ? b.year - a.year : b.month - a.month
  );
  const activeRoster =
    sortedRosters.find((r) => r.id === selectedRosterId) ?? sortedRosters[0] ?? null;
  if (!activeRoster) {
    return (
      <div className="space-y-6">
        <PageHeader
          title="Reports & Exports"
          description="Export monthly rosters, coverage analytics, attendance summaries, and conflict logs."
        />
        <EmptyState
          title="No roster data available to export"
          description="Generate a monthly roster first to inspect and export reports."
        />
      </div>
    );
  }

  const monthDates = getMonthDates(activeRoster.year, activeRoster.month);
  const entries = snapshot.rosterEntries.filter((e) => e.rosterId === activeRoster.id);
  const conflicts = snapshot.conflicts.filter((c) => c.rosterId === activeRoster.id);

  const empMap = new Map(snapshot.employees.map((e) => [e.id, e]));
  const podMap = new Map(snapshot.pods.map((p) => [p.id, p]));
  const brandMap = new Map(snapshot.brands.map((b) => [b.id, b]));
  const procMap = new Map(snapshot.processes.map((p) => [p.id, p]));
  const ruleByProc = new Map(snapshot.workingRules.map((r) => [r.processId, r]));

  // 1. Brand-wise coverage rows
  const brandRows = snapshot.brands
    .filter((b) => b.status === 'ACTIVE')
    .map((brand) => {
      const procs = snapshot.processes.filter(
        (p) => p.brandId === brand.id && p.status === 'ACTIVE'
      );
      let req = 0;
      let filled = 0;
      for (const d of monthDates) {
        const dayWork = entries.filter((e) => e.date === d && e.status === 'WORKING');
        for (const p of procs) {
          const rule = ruleByProc.get(p.id);
          if (!rule || !isOperatingDay(d, rule.operatingPattern, snapshot.publicHolidays)) continue;
          const r = getRequiredStaffingForDate(d, rule, snapshot.publicHolidays);
          req += r;
          const cnt = dayWork.filter((e) =>
            e.allocations.some((a) => a.brandId === brand.id && a.processId === p.id)
          ).length;
          filled += Math.min(cnt, r);
        }
      }
      const pct = req === 0 ? 100 : Math.round((filled / req) * 1000) / 10;
      return {
        brandCode: brand.brandCode,
        brandName: brand.name,
        model: brand.resourceType === 'SINGLE_RESOURCE' ? 'Single-Resource' : 'Multi-Resource',
        pod: podMap.get(brand.podId)?.podCode ?? brand.podId,
        processCount: procs.length,
        requiredSlots: req,
        filledSlots: filled,
        coveragePct: pct,
      };
    });

  // 2. Process-wise staffing rows
  const processRows = snapshot.processes
    .filter((p) => p.status === 'ACTIVE')
    .map((proc) => {
      const brand = brandMap.get(proc.brandId);
      const rule = ruleByProc.get(proc.id);
      let req = 0;
      let filled = 0;
      for (const d of monthDates) {
        if (!rule || !isOperatingDay(d, rule.operatingPattern, snapshot.publicHolidays)) continue;
        const r = getRequiredStaffingForDate(d, rule, snapshot.publicHolidays);
        req += r;
        const cnt = entries.filter(
          (e) =>
            e.date === d &&
            e.status === 'WORKING' &&
            e.allocations.some((a) => a.processId === proc.id)
        ).length;
        filled += Math.min(cnt, r);
      }
      const pct = req === 0 ? 100 : Math.round((filled / req) * 1000) / 10;
      return {
        processCode: proc.processCode,
        processName: proc.name,
        brandName: brand?.name ?? proc.brandId,
        pattern: rule ? OPERATING_PATTERN_LABELS[rule.operatingPattern] : 'Default',
        minDaily: rule?.minDailyStaffing ?? 1,
        requiredSlots: req,
        filledSlots: filled,
        coveragePct: pct,
      };
    });

  // 3. Employee attendance summary rows
  const attendanceRows = snapshot.employees.map((emp) => {
    const empEntries = entries.filter((e) => e.employeeId === emp.id);
    return {
      employeeCode: emp.employeeCode,
      fullName: emp.fullName,
      pod: podMap.get(emp.podId)?.podCode ?? emp.podId,
      role: emp.role,
      workingDays: empEntries.filter((e) => e.status === 'WORKING').length,
      weeklyOffs: empEntries.filter((e) => e.status === 'WEEKLY_OFF').length,
      holidays: empEntries.filter((e) => e.status === 'PUBLIC_HOLIDAY').length,
      leaves: empEntries.filter((e) => e.status === 'LEAVE' || e.status === 'COMP_OFF').length,
      unavailable: empEntries.filter((e) => e.status === 'UNAVAILABLE').length,
      unassigned: empEntries.filter((e) => e.status === 'UNASSIGNED').length,
    };
  });

  const exportMonthlyRosterCsv = () => {
    const headers = [
      'Date',
      'Employee ID',
      'Employee Name',
      'Pod',
      'Status',
      'Assigned Brands & Processes',
      'Manual Edit',
      'Notes',
    ];
    const rows = entries
      .sort((a, b) => a.date.localeCompare(b.date) || a.employeeId.localeCompare(b.employeeId))
      .map((e) => {
        const emp = empMap.get(e.employeeId);
        const allocText = e.allocations
          .map(
            (a) =>
              `${brandMap.get(a.brandId)?.name ?? a.brandId} (${
                procMap.get(a.processId)?.shortCode ?? a.processId
              })`
          )
          .join('; ');
        return [
          e.date,
          emp?.employeeCode ?? e.employeeId,
          emp?.fullName ?? '',
          emp ? podMap.get(emp.podId)?.podCode ?? emp.podId : '',
          e.status,
          allocText,
          e.isManualEdit ? 'Yes' : 'No',
          e.notes ?? '',
        ];
      });
    downloadCsv(`rosterflow-monthly-roster-${activeRoster.year}-${activeRoster.month}.csv`, headers, rows);
    setNotice({
      kind: 'success',
      message: `Exported monthly roster CSV (${rows.length} daily entries).`,
    });
  };

  return (
    <div className="space-y-6">
      <PageHeader
        title="Reports & CSV/Excel Exports"
        description={`Operational analytics and downloadable CSV spreadsheets for ${activeRoster.title}.`}
        actions={
          <div className="flex flex-wrap items-center gap-2">
            {sortedRosters.length > 1 && (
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
            <Button onClick={exportMonthlyRosterCsv}>
              <Download className="h-4 w-4" />
              Export Full Monthly Roster (CSV)
            </Button>
          </div>
        }
      />

      <ContextBanner
        title="How Reports & Attendance Statuses Are Calculated"
        description="Coverage reports compare filled slots against operating-calendar minimums. In Employee Attendance, Working counts assigned shift days, Weekly Off counts scheduled rest days, and Available counts active employees with no scheduled allocation (neither worked nor weekly off)."
      />

      {notice && (
        <StatusNotice
          kind={notice.kind}
          message={notice.message}
          onDismiss={() => setNotice(null)}
        />
      )}

      <Tabs defaultValue="brand">
        <TabsList className="flex-wrap h-auto">
          <TabsTrigger value="brand">Brand Coverage</TabsTrigger>
          <TabsTrigger value="process">Process Staffing</TabsTrigger>
          <TabsTrigger value="attendance">Employee Attendance</TabsTrigger>
          <TabsTrigger value="conflicts">Conflict Report ({conflicts.length})</TabsTrigger>
        </TabsList>

        <TabsContent value="brand">
          <Card>
            <CardHeader className="flex flex-row items-center justify-between space-y-0">
              <div>
                <CardTitle>Brand-Wise Coverage Report</CardTitle>
                <CardDescription>Required vs. filled daily slots across all active brands</CardDescription>
              </div>
              <Button
                size="sm"
                variant="outline"
                onClick={() => {
                  const file = `brand-coverage-${activeRoster.year}-${activeRoster.month}.csv`;
                  downloadCsv(
                    file,
                    ['Brand ID', 'Brand Name', 'Model', 'Pod', 'Processes', 'Required Slots', 'Filled Slots', 'Coverage %'],
                    brandRows.map((r) => [
                      r.brandCode,
                      r.brandName,
                      r.model,
                      r.pod,
                      r.processCount,
                      r.requiredSlots,
                      r.filledSlots,
                      `${r.coveragePct}%`,
                    ])
                  );
                  setNotice({ kind: 'success', message: `Exported ${file}.` });
                }}
              >
                <FileSpreadsheet className="h-3.5 w-3.5" />
                Export CSV
              </Button>
            </CardHeader>
            <CardContent className="p-0">
              <Table>
                <TableHeader>
                  <TableRow>
                    <TableHead>Brand</TableHead>
                    <TableHead>Model</TableHead>
                    <TableHead>Pod</TableHead>
                    <TableHead>Required</TableHead>
                    <TableHead>Filled</TableHead>
                    <TableHead>Coverage</TableHead>
                  </TableRow>
                </TableHeader>
                <TableBody>
                  {brandRows.map((r) => (
                    <TableRow key={r.brandCode}>
                      <TableCell className="font-semibold text-slate-900">
                        {r.brandName} <span className="text-xs text-slate-400">({r.brandCode})</span>
                      </TableCell>
                      <TableCell>
                        <Badge variant={r.model === 'Single-Resource' ? 'warning' : 'purple'}>
                          {r.model}
                        </Badge>
                      </TableCell>
                      <TableCell className="text-xs">{r.pod}</TableCell>
                      <TableCell className="font-mono text-xs">{r.requiredSlots}</TableCell>
                      <TableCell className="font-mono text-xs">{r.filledSlots}</TableCell>
                      <TableCell>
                        <Badge variant={r.coveragePct < 100 ? 'danger' : 'success'}>
                          {r.coveragePct}%
                        </Badge>
                      </TableCell>
                    </TableRow>
                  ))}
                </TableBody>
              </Table>
            </CardContent>
          </Card>
        </TabsContent>

        <TabsContent value="process">
          <Card>
            <CardHeader className="flex flex-row items-center justify-between space-y-0">
              <div>
                <CardTitle>Process-Wise Staffing Report</CardTitle>
                <CardDescription>Staffing fulfillment by operational process and calendar rule</CardDescription>
              </div>
              <Button
                size="sm"
                variant="outline"
                onClick={() => {
                  const file = `process-staffing-${activeRoster.year}-${activeRoster.month}.csv`;
                  downloadCsv(
                    file,
                    ['Process Code', 'Process', 'Brand', 'Calendar', 'Min Daily', 'Required', 'Filled', 'Coverage %'],
                    processRows.map((r) => [
                      r.processCode,
                      r.processName,
                      r.brandName,
                      r.pattern,
                      r.minDaily,
                      r.requiredSlots,
                      r.filledSlots,
                      `${r.coveragePct}%`,
                    ])
                  );
                  setNotice({ kind: 'success', message: `Exported ${file}.` });
                }}
              >
                <FileSpreadsheet className="h-3.5 w-3.5" />
                Export CSV
              </Button>
            </CardHeader>
            <CardContent className="p-0">
              <Table>
                <TableHeader>
                  <TableRow>
                    <TableHead>Process</TableHead>
                    <TableHead>Brand</TableHead>
                    <TableHead>Operating Calendar</TableHead>
                    <TableHead>Min/Day</TableHead>
                    <TableHead>Required/Filled</TableHead>
                    <TableHead>Coverage</TableHead>
                  </TableRow>
                </TableHeader>
                <TableBody>
                  {processRows.map((r) => (
                    <TableRow key={r.processCode}>
                      <TableCell className="font-semibold text-slate-900">{r.processName}</TableCell>
                      <TableCell className="text-xs">{r.brandName}</TableCell>
                      <TableCell className="text-xs text-slate-600">{r.pattern}</TableCell>
                      <TableCell className="font-mono text-xs">{r.minDaily}</TableCell>
                      <TableCell className="font-mono text-xs">
                        {r.filledSlots}/{r.requiredSlots}
                      </TableCell>
                      <TableCell>
                        <Badge variant={r.coveragePct < 100 ? 'danger' : 'success'}>
                          {r.coveragePct}%
                        </Badge>
                      </TableCell>
                    </TableRow>
                  ))}
                </TableBody>
              </Table>
            </CardContent>
          </Card>
        </TabsContent>

        <TabsContent value="attendance">
          <Card>
            <CardHeader className="flex flex-row items-center justify-between space-y-0">
              <div>
                <CardTitle>Employee Attendance & Schedule Summary</CardTitle>
                <CardDescription>Monthly working days, weekly offs, public holidays, and leave totals</CardDescription>
              </div>
              <Button
                size="sm"
                variant="outline"
                onClick={() => {
                  const file = `employee-attendance-${activeRoster.year}-${activeRoster.month}.csv`;
                  downloadCsv(
                    file,
                    ['Employee ID', 'Name', 'Pod', 'Role', 'Working', 'Weekly Off', 'Holidays', 'Leaves/CompOff', 'Unavailable', 'Available/Unassigned'],
                    attendanceRows.map((r) => [
                      r.employeeCode,
                      r.fullName,
                      r.pod,
                      r.role,
                      r.workingDays,
                      r.weeklyOffs,
                      r.holidays,
                      r.leaves,
                      r.unavailable,
                      r.unassigned,
                    ])
                  );
                  setNotice({ kind: 'success', message: `Exported ${file}.` });
                }}
              >
                <FileSpreadsheet className="h-3.5 w-3.5" />
                Export CSV
              </Button>
            </CardHeader>
            <CardContent className="p-0">
              <Table>
                <TableHeader>
                  <TableRow>
                    <TableHead>Employee</TableHead>
                    <TableHead>Pod</TableHead>
                    <TableHead>Working</TableHead>
                    <TableHead>Weekly Offs</TableHead>
                    <TableHead>Public Holidays</TableHead>
                    <TableHead>Leaves</TableHead>
                    <TableHead>Unavailable</TableHead>
                    <TableHead>
                      <span className="inline-flex items-center gap-1">
                        Available
                        <InfoTip text="Days where the employee is active and available with no shift allocated (not counted as Working or Weekly Off)." />
                      </span>
                    </TableHead>
                  </TableRow>
                </TableHeader>
                <TableBody>
                  {attendanceRows.map((r) => (
                    <TableRow key={r.employeeCode}>
                      <TableCell className="font-semibold text-slate-900">
                        {r.fullName} <span className="text-xs text-slate-400">({r.employeeCode})</span>
                      </TableCell>
                      <TableCell className="text-xs">{r.pod}</TableCell>
                      <TableCell className="font-mono text-xs text-indigo-700 font-bold">
                        {r.workingDays}
                      </TableCell>
                      <TableCell className="font-mono text-xs">{r.weeklyOffs}</TableCell>
                      <TableCell className="font-mono text-xs">{r.holidays}</TableCell>
                      <TableCell className="font-mono text-xs">{r.leaves}</TableCell>
                      <TableCell className="font-mono text-xs text-rose-600">{r.unavailable}</TableCell>
                      <TableCell className="font-mono text-xs text-teal-700">{r.unassigned}</TableCell>
                    </TableRow>
                  ))}
                </TableBody>
              </Table>
            </CardContent>
          </Card>
        </TabsContent>

        <TabsContent value="conflicts">
          <Card>
            <CardHeader className="flex flex-row items-center justify-between space-y-0">
              <div>
                <CardTitle>Scheduling Conflict Report</CardTitle>
                <CardDescription>Complete log of open and resolved scheduling conflicts</CardDescription>
              </div>
              <Button
                size="sm"
                variant="outline"
                onClick={() => {
                  const file = `conflict-report-${activeRoster.year}-${activeRoster.month}.csv`;
                  downloadCsv(
                    file,
                    ['Date', 'Severity', 'Status', 'Type', 'Title', 'Brand', 'Employee', 'Reason', 'Resolution'],
                    conflicts.map((c) => [
                      c.date,
                      c.severity,
                      c.status,
                      c.type,
                      c.title,
                      c.brandId ? brandMap.get(c.brandId)?.name ?? c.brandId : '',
                      c.employeeId ? empMap.get(c.employeeId)?.fullName ?? c.employeeId : '',
                      c.reason,
                      c.suggestedResolution,
                    ])
                  );
                  setNotice({ kind: 'success', message: `Exported ${file}.` });
                }}
              >
                <FileSpreadsheet className="h-3.5 w-3.5" />
                Export CSV
              </Button>
            </CardHeader>
            <CardContent className="p-0">
              {conflicts.length === 0 ? (
                <div className="p-6">
                  <EmptyState
                    title="Zero Conflicts Recorded"
                    description="No scheduling conflicts exist for this monthly roster."
                  />
                </div>
              ) : (
                <Table>
                  <TableHeader>
                    <TableRow>
                      <TableHead>Date</TableHead>
                      <TableHead>Severity</TableHead>
                      <TableHead>Status</TableHead>
                      <TableHead>Issue</TableHead>
                      <TableHead>Reason</TableHead>
                    </TableRow>
                  </TableHeader>
                  <TableBody>
                    {conflicts.map((c) => (
                      <TableRow key={c.id}>
                        <TableCell className="font-mono text-xs">{c.date}</TableCell>
                        <TableCell>
                          <Badge variant={c.severity === 'CRITICAL' ? 'danger' : 'warning'}>
                            {c.severity}
                          </Badge>
                        </TableCell>
                        <TableCell>
                          <Badge variant={c.status === 'RESOLVED' ? 'success' : 'secondary'}>
                            {c.status}
                          </Badge>
                        </TableCell>
                        <TableCell className="text-xs font-semibold text-slate-900">{c.title}</TableCell>
                        <TableCell className="text-xs text-slate-600">{c.reason}</TableCell>
                      </TableRow>
                    ))}
                  </TableBody>
                </Table>
              )}
            </CardContent>
          </Card>
        </TabsContent>
      </Tabs>
    </div>
  );
}
