'use client';

import * as React from 'react';
import Link from 'next/link';
import {
  AlertTriangle,
  ArrowRight,
  Briefcase,
  CalendarCheck2,
  CalendarClock,
  CheckCircle2,
  ChevronDown,
  ChevronUp,
  Circle,
  Cog,
  Layers,
  Link2,
  ShieldAlert,
  UserCheck,
  Users,
} from 'lucide-react';
import {
  Bar,
  BarChart,
  CartesianGrid,
  Cell,
  Pie,
  PieChart,
  ResponsiveContainer,
  Tooltip,
  XAxis,
  YAxis,
} from 'recharts';
import { PageHeader } from '@/components/layout/PageHeader';
import { Badge } from '@/components/ui/badge';
import { Button } from '@/components/ui/button';
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from '@/components/ui/card';
import { InfoTip } from '@/components/ui/help';
import { EmptyState, ErrorState, LoadingState } from '@/components/ui/states';
import { useRosterSnapshot } from '@/lib/hooks/useRosterSnapshot';
import { getRequiredStaffingForDate, isOperatingDay } from '@/lib/scheduling/calendar';
import { formatDisplayDate, getMonthDates } from '@/lib/utils';

const POD_COLORS = ['#4f46e5', '#7c3aed', '#0ea5e9', '#10b981', '#f59e0b'];

export default function DashboardPage() {
  const { snapshot, loading, error, refresh } = useRosterSnapshot();
  const [guideExpanded, setGuideExpanded] = React.useState(true);

  if (loading) return <LoadingState message="Calculating live workforce and roster metrics..." />;
  if (error || !snapshot) {
    return <ErrorState message={error ?? 'Snapshot unavailable'} onRetry={refresh} />;
  }

  const activeEmployees = snapshot.employees.filter((e) => e.employmentStatus !== 'INACTIVE');
  const availableEmployees = activeEmployees.filter((e) => e.availability.isAvailable);
  const activeBrands = snapshot.brands.filter((b) => b.status === 'ACTIVE');
  const activeProcesses = snapshot.processes.filter((p) => p.status === 'ACTIVE');
  const activePods = snapshot.pods.filter((p) => p.status === 'ACTIVE');
  const activeAssignments = snapshot.assignments.filter((a) => a.status === 'ACTIVE');

  // Choose latest roster (sorted newest year/month first)
  const latestRoster =
    [...snapshot.rosters].sort((a, b) =>
      b.year !== a.year ? b.year - a.year : b.month - a.month
    )[0] ?? null;

  const rosterEntries = latestRoster
    ? snapshot.rosterEntries.filter((e) => e.rosterId === latestRoster.id)
    : [];
  const rosterConflicts = latestRoster
    ? snapshot.conflicts.filter((c) => c.rosterId === latestRoster.id)
    : [];

  const openConflicts = rosterConflicts.filter((c) => c.status === 'OPEN');
  const openCritical = openConflicts.filter((c) => c.severity === 'CRITICAL');
  const openWarning = openConflicts.filter((c) => c.severity === 'WARNING');

  // Representative date within the active roster
  const todayIso = new Date().toISOString().slice(0, 10);
  const monthDates = latestRoster ? getMonthDates(latestRoster.year, latestRoster.month) : [];
  const referenceDate =
    monthDates.includes(todayIso)
      ? todayIso
      : monthDates[Math.min(14, Math.max(0, monthDates.length - 1))] ?? todayIso;

  const refEntries = rosterEntries.filter((e) => e.date === referenceDate);
  const workingTodayCount = refEntries.filter((e) => e.status === 'WORKING').length;
  const onLeaveTodayCount = refEntries.filter(
    (e) => e.status === 'LEAVE' || e.status === 'COMP_OFF' || e.status === 'UNAVAILABLE'
  ).length;
  const unassignedTodayCount = refEntries.filter((e) => e.status === 'UNASSIGNED').length;

  // Workforce distribution by pod
  const podDistribution = activePods.map((pod, idx) => {
    const count = activeEmployees.filter((e) => e.podId === pod.id).length;
    const brandCount = activeBrands.filter((b) => b.podId === pod.id).length;
    return {
      name: pod.podCode,
      fullName: pod.name,
      employees: count,
      brands: brandCount,
      color: POD_COLORS[idx % POD_COLORS.length],
    };
  });

  // Brand-wise monthly coverage % across all active brands
  const rulesByProc = new Map(snapshot.workingRules.map((r) => [r.processId, r]));
  const brandCoverageData = activeBrands.map((brand) => {
    const brandProcs = activeProcesses.filter((p) => p.brandId === brand.id);
    let required = 0;
    let filled = 0;
    if (latestRoster) {
      for (const dateStr of monthDates) {
        const dayEntries = rosterEntries.filter(
          (e) => e.date === dateStr && e.status === 'WORKING'
        );
        for (const proc of brandProcs) {
          const rule = rulesByProc.get(proc.id);
          if (!rule || !isOperatingDay(dateStr, rule.operatingPattern, snapshot.publicHolidays)) {
            continue;
          }
          const req = getRequiredStaffingForDate(dateStr, rule, snapshot.publicHolidays);
          required += req;
          const cnt = dayEntries.filter((e) =>
            e.allocations.some((a) => a.brandId === brand.id && a.processId === proc.id)
          ).length;
          filled += Math.min(cnt, req);
        }
      }
    }
    const pct = required === 0 ? 100 : Math.round((filled / required) * 1000) / 10;
    return {
      name: brand.name.length > 13 ? `${brand.name.slice(0, 12)}…` : brand.name,
      fullName: brand.name,
      coverage: pct,
      type: brand.resourceType === 'SINGLE_RESOURCE' ? 'Single' : 'Multi',
    };
  });

  const upcomingLeaves = [...snapshot.leaveRequests]
    .filter((l) => l.status !== 'REJECTED')
    .sort((a, b) => a.startDate.localeCompare(b.startDate))
    .slice(0, 5);

  const employeeMap = new Map(snapshot.employees.map((e) => [e.id, e]));
  const brandMap = new Map(snapshot.brands.map((b) => [b.id, b]));

  const singleResourceCount = activeBrands.filter(
    (b) => b.resourceType === 'SINGLE_RESOURCE'
  ).length;
  const multiResourceCount = activeBrands.length - singleResourceCount;

  const isReadyToPublish = Boolean(
    latestRoster && openCritical.length === 0 && latestRoster.status !== 'PUBLISHED'
  );
  const isPublished = Boolean(latestRoster && latestRoster.status === 'PUBLISHED');

  // Live 8-step setup & scheduling workflow status
  const workflowSteps = [
    {
      step: 1,
      label: 'Set up employees',
      href: '/employees',
      done: activeEmployees.length > 0,
      statusText: `${activeEmployees.length} active`,
    },
    {
      step: 2,
      label: 'Configure brands & processes',
      href: '/brands',
      done: activeBrands.length > 0 && activeProcesses.length > 0,
      statusText: `${activeBrands.length} brands · ${activeProcesses.length} procs`,
    },
    {
      step: 3,
      label: 'Organize employees into pods',
      href: '/pods',
      done: activePods.length > 0 && activePods.every((p) => Boolean(p.leadEmployeeId)),
      statusText: `${activePods.length} pods`,
    },
    {
      step: 4,
      label: 'Create employee assignments',
      href: '/assignments',
      done: activeAssignments.length > 0,
      statusText: `${activeAssignments.length} active`,
    },
    {
      step: 5,
      label: 'Configure availability, leaves & holidays',
      href: '/leaves',
      done: snapshot.publicHolidays.length > 0 || snapshot.leaveRequests.length > 0,
      statusText: `${snapshot.publicHolidays.length} hol · ${snapshot.leaveRequests.length} leaves`,
    },
    {
      step: 6,
      label: 'Generate the monthly roster',
      href: '/roster',
      done: Boolean(latestRoster),
      statusText: latestRoster ? latestRoster.title : 'Not generated',
    },
    {
      step: 7,
      label: 'Review and resolve conflicts',
      href: '/conflicts',
      done: Boolean(latestRoster) && openCritical.length === 0,
      attention: openCritical.length > 0,
      statusText:
        openCritical.length > 0
          ? `${openCritical.length} critical open`
          : `${openWarning.length} warnings`,
    },
    {
      step: 8,
      label: 'Validate and publish the roster',
      href: '/roster',
      done: isPublished,
      attention: isReadyToPublish,
      statusText: isPublished
        ? 'Published'
        : isReadyToPublish
          ? 'Ready to publish'
          : 'Blocked by conflicts',
    },
  ];

  return (
    <div className="space-y-6">
      <PageHeader
        title="Operations Dashboard"
        description={`Real-time workforce setup, roster coverage, and constraint alerts across ${activePods.length} pods and ${activeBrands.length} D2C brands.`}
        actions={
          <>
            <Button variant="outline" asChild>
              <Link href="/conflicts">
                <AlertTriangle className="h-4 w-4 text-rose-600" />
                Review Conflicts ({openConflicts.length})
              </Link>
            </Button>
            {!latestRoster ? (
              <Button asChild>
                <Link href="/roster">
                  <CalendarCheck2 className="h-4 w-4" />
                  Generate Monthly Roster
                </Link>
              </Button>
            ) : (
              <Button asChild>
                <Link href="/roster">
                  <CalendarCheck2 className="h-4 w-4" />
                  {isReadyToPublish ? 'Review & Publish Roster' : 'Open Monthly Roster'}
                </Link>
              </Button>
            )}
          </>
        }
      />

      {/* First-Time Reviewer Introduction & 8-Step Operational Workflow */}
      <Card className="border-indigo-200/80 bg-white">
        <CardHeader className="pb-3">
          <div className="flex flex-wrap items-start justify-between gap-3">
            <div className="space-y-1 max-w-3xl">
              <div className="flex items-center gap-2">
                <CardTitle className="text-base">Welcome to RosterFlow</CardTitle>
                <Badge variant="default">Constraint-Driven Scheduler</Badge>
              </div>
              <CardDescription className="text-xs leading-relaxed text-slate-600">
                RosterFlow helps operations teams manage employees, brands, processes and monthly work schedules while maintaining staffing coverage and detecting scheduling conflicts.
              </CardDescription>
            </div>
            <Button
              size="sm"
              variant="ghost"
              onClick={() => setGuideExpanded((prev) => !prev)}
            >
              {guideExpanded ? (
                <>
                  Hide Workflow Guide <ChevronUp className="h-3.5 w-3.5" />
                </>
              ) : (
                <>
                  Show Workflow Guide <ChevronDown className="h-3.5 w-3.5" />
                </>
              )}
            </Button>
          </div>
        </CardHeader>

        {guideExpanded && (
          <CardContent className="space-y-3 pt-0">
            <div className="grid grid-cols-1 gap-2 sm:grid-cols-2 lg:grid-cols-4">
              {workflowSteps.map((ws) => (
                <Link
                  key={ws.step}
                  href={ws.href}
                  className={`group flex items-start gap-2.5 rounded-lg border p-2.5 text-xs transition-colors ${
                    ws.attention
                      ? 'border-rose-200 bg-rose-50/60 hover:bg-rose-50'
                      : ws.done
                        ? 'border-slate-200 bg-slate-50/70 hover:bg-indigo-50/40'
                        : 'border-amber-200 bg-amber-50/50 hover:bg-amber-50'
                  }`}
                >
                  <span className="mt-0.5 shrink-0">
                    {ws.attention ? (
                      <AlertTriangle className="h-4 w-4 text-rose-600" />
                    ) : ws.done ? (
                      <CheckCircle2 className="h-4 w-4 text-emerald-600" />
                    ) : (
                      <Circle className="h-4 w-4 text-slate-400" />
                    )}
                  </span>
                  <div className="min-w-0 flex-1">
                    <div className="font-semibold text-slate-800 group-hover:text-indigo-700">
                      {ws.step}. {ws.label}
                    </div>
                    <div className="mt-0.5 text-[11px] text-slate-500 truncate">
                      {ws.statusText}
                    </div>
                  </div>
                </Link>
              ))}
            </div>

            <div className="flex flex-wrap items-center gap-x-4 gap-y-1 rounded-lg bg-slate-50 px-3 py-2 text-[11px] text-slate-600">
              <span>
                <strong className="text-slate-800">Pod:</strong> Operational team
              </span>
              <span>
                <strong className="text-slate-800">Assignment:</strong> Employee responsibility for a brand & process
              </span>
              <span>
                <strong className="text-slate-800">Roster:</strong> Monthly work schedule
              </span>
              <span>
                <strong className="text-slate-800">Backup:</strong> Eligible employee who can cover a gap
              </span>
            </div>
          </CardContent>
        )}
      </Card>

      {/* Primary KPI Grid (answers all operational readiness questions directly) */}
      <div className="grid grid-cols-1 gap-4 sm:grid-cols-2 xl:grid-cols-4">
        <Card>
          <CardContent className="p-4">
            <div className="flex items-center justify-between">
              <span className="flex items-center gap-1 text-xs font-medium uppercase tracking-wider text-slate-500">
                Available Employees
                <InfoTip text="Active employees whose availability toggle is enabled and who can be considered for daily shifts." />
              </span>
              <Users className="h-4 w-4 text-indigo-600" />
            </div>
            <div className="mt-2 flex items-baseline gap-2">
              <span className="text-2xl font-bold text-slate-900">{availableEmployees.length}</span>
              <span className="text-xs text-slate-500">of {activeEmployees.length} active</span>
            </div>
            <p className="mt-1 text-xs text-slate-500">
              {activeEmployees.filter((e) => e.role === 'POD_LEAD').length} pod leads ·{' '}
              {activeEmployees.length - availableEmployees.length} temporarily unavailable
            </p>
          </CardContent>
        </Card>

        <Card>
          <CardContent className="p-4">
            <div className="flex items-center justify-between">
              <span className="flex items-center gap-1 text-xs font-medium uppercase tracking-wider text-slate-500">
                Brands & Processes
                <InfoTip text="Single-resource brands rely on 1 dedicated operator (~80%); multi-resource brands share 2–3+ employees." />
              </span>
              <Briefcase className="h-4 w-4 text-violet-600" />
            </div>
            <div className="mt-2 flex items-baseline gap-2">
              <span className="text-2xl font-bold text-slate-900">{activeBrands.length}</span>
              <span className="text-xs text-slate-500">brands · {activeProcesses.length} processes</span>
            </div>
            <p className="mt-1 text-xs text-slate-500">
              {singleResourceCount} single-resource ({Math.round((singleResourceCount / Math.max(1, activeBrands.length)) * 100)}%) · {multiResourceCount} multi
            </p>
          </CardContent>
        </Card>

        <Card>
          <CardContent className="p-4">
            <div className="flex items-center justify-between">
              <span className="flex items-center gap-1 text-xs font-medium uppercase tracking-wider text-slate-500">
                Active Assignments
                <InfoTip text="Links connecting employees to specific client brands and operational processes (Primary, Secondary, or Backup)." />
              </span>
              <Link2 className="h-4 w-4 text-sky-600" />
            </div>
            <div className="mt-2 flex items-baseline gap-2">
              <span className="text-2xl font-bold text-slate-900">{activeAssignments.length}</span>
              <span className="text-xs text-slate-500">across {activePods.length} pods</span>
            </div>
            <p className="mt-1 text-xs text-slate-500">
              {activeAssignments.filter((a) => a.allocationType === 'PRIMARY').length} primary ·{' '}
              {activeAssignments.filter((a) => a.allocationType !== 'PRIMARY').length} secondary/backup
            </p>
          </CardContent>
        </Card>

        <Card>
          <CardContent className="p-4">
            <div className="flex items-center justify-between">
              <span className="flex items-center gap-1 text-xs font-medium uppercase tracking-wider text-slate-500">
                Operational Pods
                <InfoTip text="Dedicated operational teams grouping client brands and specialists under one Pod Lead." />
              </span>
              <Layers className="h-4 w-4 text-indigo-600" />
            </div>
            <div className="mt-2 flex items-baseline gap-2">
              <span className="text-2xl font-bold text-slate-900">{activePods.length}</span>
              <span className="text-xs text-slate-500">teams configured</span>
            </div>
            <p className="mt-1 text-xs text-slate-500">
              {activePods.filter((p) => Boolean(p.leadEmployeeId)).length} with pod lead · Avg{' '}
              {Math.round(activeEmployees.length / Math.max(1, activePods.length))} staff/pod
            </p>
          </CardContent>
        </Card>

        <Card>
          <CardContent className="p-4">
            <div className="flex items-center justify-between">
              <span className="text-xs font-medium uppercase tracking-wider text-slate-500">
                Staffing on {formatDisplayDate(referenceDate)}
              </span>
              <UserCheck className="h-4 w-4 text-emerald-600" />
            </div>
            <div className="mt-2 flex items-baseline gap-2">
              <span className="text-2xl font-bold text-slate-900">{workingTodayCount}</span>
              <span className="text-xs text-slate-500">working · {onLeaveTodayCount} away</span>
            </div>
            <p className="mt-1 text-xs text-slate-500">
              {refEntries.filter((e) => e.status === 'WEEKLY_OFF').length} weekly off ·{' '}
              {unassignedTodayCount} unassigned/reserve
            </p>
          </CardContent>
        </Card>

        <Card>
          <CardContent className="p-4">
            <div className="flex items-center justify-between">
              <span className="text-xs font-medium uppercase tracking-wider text-slate-500">
                Monthly Coverage
              </span>
              <Cog className="h-4 w-4 text-emerald-600" />
            </div>
            <div className="mt-2 flex items-baseline gap-2">
              <span className="text-2xl font-bold text-slate-900">
                {latestRoster ? `${latestRoster.summary.coveragePercentage}%` : '—'}
              </span>
              <span className="text-xs text-slate-500">
                {latestRoster
                  ? `${latestRoster.summary.filledRequiredSlots}/${latestRoster.summary.totalRequiredSlots} slots`
                  : 'No roster'}
              </span>
            </div>
            <p className="mt-1 text-xs text-slate-500">
              {latestRoster ? latestRoster.title : 'Generate a monthly roster to measure coverage'}
            </p>
          </CardContent>
        </Card>

        <Card>
          <CardContent className="p-4">
            <div className="flex items-center justify-between">
              <span className="flex items-center gap-1 text-xs font-medium uppercase tracking-wider text-slate-500">
                Scheduling Conflicts
                <InfoTip text="Critical conflicts represent unmet mandatory staffing, leave clashes, or double-bookings and block publishing." />
              </span>
              <ShieldAlert
                className={`h-4 w-4 ${
                  openCritical.length > 0 ? 'text-rose-600' : 'text-emerald-600'
                }`}
              />
            </div>
            <div className="mt-2 flex items-baseline gap-2">
              <span className="text-2xl font-bold text-slate-900">{openConflicts.length}</span>
              <span className="text-xs text-slate-500">
                <strong className={openCritical.length > 0 ? 'text-rose-600' : 'text-emerald-700'}>
                  {openCritical.length} critical
                </strong>{' '}
                · {openWarning.length} warning
              </span>
            </div>
            <Link
              href="/conflicts"
              className="mt-1 inline-flex items-center gap-1 text-xs font-medium text-indigo-600 hover:text-indigo-700"
            >
              Inspect in Conflict Center <ArrowRight className="h-3 w-3" />
            </Link>
          </CardContent>
        </Card>

        <Card>
          <CardContent className="p-4">
            <div className="flex items-center justify-between">
              <span className="text-xs font-medium uppercase tracking-wider text-slate-500">
                Publish Readiness
              </span>
              <CalendarCheck2
                className={`h-4 w-4 ${
                  isPublished || isReadyToPublish ? 'text-emerald-600' : 'text-amber-600'
                }`}
              />
            </div>
            <div className="mt-2 flex items-center gap-2">
              <Badge
                variant={
                  !latestRoster
                    ? 'secondary'
                    : isPublished
                      ? 'success'
                      : isReadyToPublish
                        ? 'default'
                        : 'danger'
                }
              >
                {!latestRoster
                  ? 'NO ROSTER'
                  : isPublished
                    ? 'PUBLISHED'
                    : isReadyToPublish
                      ? 'READY TO PUBLISH'
                      : 'BLOCKED'}
              </Badge>
            </div>
            <p className="mt-1.5 text-xs text-slate-500">
              {!latestRoster
                ? 'Generate a schedule first'
                : isPublished
                  ? 'Published master schedule active'
                  : openCritical.length > 0
                    ? `Resolve ${openCritical.length} critical conflict(s) to unlock publish`
                    : '0 critical conflicts — ready for manager sign-off'}
            </p>
          </CardContent>
        </Card>
      </div>

      {/* Charts Row */}
      <div className="grid grid-cols-1 gap-6 lg:grid-cols-12">
        <Card className="lg:col-span-5">
          <CardHeader>
            <CardTitle>Workforce Distribution by Pod</CardTitle>
            <CardDescription>
              Active employees and client brand ownership across operational pods
            </CardDescription>
          </CardHeader>
          <CardContent className="space-y-3">
            <div className="h-[230px] w-full">
              <ResponsiveContainer width="100%" height="100%">
                <PieChart>
                  <Pie
                    data={podDistribution}
                    dataKey="employees"
                    nameKey="fullName"
                    cx="50%"
                    cy="50%"
                    innerRadius={56}
                    outerRadius={88}
                    paddingAngle={3}
                    isAnimationActive={false}
                  >
                    {podDistribution.map((entry) => (
                      <Cell key={entry.name} fill={entry.color} />
                    ))}
                  </Pie>
                  <Tooltip
                    formatter={(
                      value: unknown,
                      _name: unknown,
                      props: { payload?: { brands?: number } }
                    ) => [
                      `${value} employees · ${props.payload?.brands ?? 0} brands`,
                      'Pod Allocation',
                    ]}
                  />
                </PieChart>
              </ResponsiveContainer>
            </div>
            <div className="flex flex-wrap justify-center gap-3 text-xs">
              {podDistribution.map((p) => (
                <div key={p.name} className="flex items-center gap-1.5 text-slate-600">
                  <span
                    className="h-2.5 w-2.5 rounded-full"
                    style={{ backgroundColor: p.color }}
                  />
                  <span className="font-medium">{p.name}</span>
                  <span className="text-slate-400">({p.employees})</span>
                </div>
              ))}
            </div>
          </CardContent>
        </Card>

        <Card className="lg:col-span-7">
          <CardHeader className="flex flex-row items-start justify-between gap-2 space-y-0">
            <div>
              <CardTitle>Brand-Wise Monthly Coverage (%)</CardTitle>
              <CardDescription>
                Required daily slots fulfilled per brand (indigo = 100%, rose = coverage gap)
              </CardDescription>
            </div>
            <Link
              href="/reports"
              className="text-xs font-medium text-indigo-600 hover:text-indigo-700 shrink-0 inline-flex items-center gap-1"
            >
              Full report <ArrowRight className="h-3 w-3" />
            </Link>
          </CardHeader>
          <CardContent>
            <div className="h-[268px] w-full">
              <ResponsiveContainer width="100%" height="100%">
                <BarChart
                  data={brandCoverageData}
                  margin={{ top: 8, right: 16, left: -12, bottom: 32 }}
                >
                  <CartesianGrid strokeDasharray="3 3" stroke="#e2e8f0" vertical={false} />
                  <XAxis
                    dataKey="name"
                    tick={{ fontSize: 10, fill: '#64748b' }}
                    angle={-30}
                    textAnchor="end"
                    interval={0}
                  />
                  <YAxis domain={[0, 100]} tick={{ fontSize: 11, fill: '#64748b' }} />
                  <Tooltip
                    formatter={(val: unknown) => [`${val}%`, 'Coverage']}
                    labelFormatter={(_label, payload) =>
                      payload?.[0]?.payload?.fullName ?? ''
                    }
                  />
                  <Bar dataKey="coverage" radius={[6, 6, 0, 0]} isAnimationActive={false}>
                    {brandCoverageData.map((entry, idx) => (
                      <Cell
                        key={idx}
                        fill={entry.coverage < 100 ? '#e11d48' : '#4f46e5'}
                      />
                    ))}
                  </Bar>
                </BarChart>
              </ResponsiveContainer>
            </div>
          </CardContent>
        </Card>
      </div>

      {/* Operational Panels */}
      <div className="grid grid-cols-1 gap-6 lg:grid-cols-3">
        {/* Critical Alerts */}
        <Card>
          <CardHeader className="flex flex-row items-center justify-between space-y-0 pb-3">
            <div>
              <CardTitle>Critical Scheduling Alerts</CardTitle>
              <CardDescription>Mandatory coverage gaps & constraint clashes</CardDescription>
            </div>
            <Link
              href="/conflicts"
              className="text-xs font-medium text-indigo-600 hover:text-indigo-700 inline-flex items-center gap-1"
            >
              Review all <ArrowRight className="h-3 w-3" />
            </Link>
          </CardHeader>
          <CardContent className="space-y-3">
            {openCritical.length === 0 ? (
              <EmptyState
                title="Zero Critical Alerts"
                description="All active brand processes satisfy minimum staffing constraints."
              />
            ) : (
              openCritical.slice(0, 4).map((c) => (
                <div
                  key={c.id}
                  className="rounded-lg border border-rose-200 bg-rose-50/70 p-3 text-xs"
                >
                  <div className="flex items-start justify-between gap-2">
                    <span className="font-semibold text-rose-900">{c.title}</span>
                    <Badge variant="danger" className="shrink-0 whitespace-nowrap">
                      {c.date}
                    </Badge>
                  </div>
                  <p className="mt-1 text-rose-700 line-clamp-2">{c.reason}</p>
                  <div className="mt-2 flex flex-wrap items-center justify-between gap-2">
                    <span className="text-[11px] font-medium text-rose-800">
                      {c.brandId ? `Brand: ${brandMap.get(c.brandId)?.name ?? c.brandId}` : 'Constraint Check'}
                    </span>
                    <Link
                      href={c.brandId ? `/roster?view=brand&brandId=${c.brandId}` : '/conflicts'}
                      className="text-[11px] font-semibold text-rose-900 underline underline-offset-2 hover:text-rose-700"
                    >
                      Inspect coverage →
                    </Link>
                  </div>
                </div>
              ))
            )}
          </CardContent>
        </Card>

        {/* Upcoming Leaves */}
        <Card>
          <CardHeader className="flex flex-row items-center justify-between space-y-0 pb-3">
            <div>
              <CardTitle>Leaves & Comp-Off Queue</CardTitle>
              <CardDescription>Planned, approved & pending time off</CardDescription>
            </div>
            <Link
              href="/leaves"
              className="text-xs font-medium text-indigo-600 hover:text-indigo-700 inline-flex items-center gap-1"
            >
              Manage <ArrowRight className="h-3 w-3" />
            </Link>
          </CardHeader>
          <CardContent className="space-y-3">
            {upcomingLeaves.length === 0 ? (
              <EmptyState
                title="No Upcoming Leaves"
                description="No planned or approved leaves on file."
              />
            ) : (
              upcomingLeaves.map((leave) => {
                const emp = employeeMap.get(leave.employeeId);
                return (
                  <div
                    key={leave.id}
                    className="flex items-start justify-between gap-3 rounded-lg border border-slate-200 p-3 text-xs"
                  >
                    <div>
                      <p className="font-semibold text-slate-900">
                        {emp?.fullName ?? leave.employeeId}
                      </p>
                      <p className="text-slate-500 mt-0.5">
                        {leave.startDate} to {leave.endDate} · {leave.leaveType}
                      </p>
                      <p className="text-slate-600 mt-1 line-clamp-1">{leave.reason}</p>
                    </div>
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
                  </div>
                );
              })
            )}
          </CardContent>
        </Card>

        {/* Current Roster Status & Audit Feed */}
        <Card>
          <CardHeader className="pb-3">
            <CardTitle>Current Roster Status</CardTitle>
            <CardDescription>
              {latestRoster ? latestRoster.title : 'No active monthly roster'}
            </CardDescription>
          </CardHeader>
          <CardContent className="space-y-4">
            {latestRoster ? (
              <>
                <div className="flex items-center justify-between rounded-lg border border-slate-200 bg-slate-50 p-3">
                  <div>
                    <p className="text-xs text-slate-500">Validation State</p>
                    <p className="text-sm font-semibold text-slate-900 mt-0.5">
                      {latestRoster.summary.workingAssignments} working shifts ·{' '}
                      {latestRoster.summary.weeklyOffs} weekly offs
                    </p>
                  </div>
                  <Badge
                    variant={
                      latestRoster.status === 'PUBLISHED'
                        ? 'success'
                        : latestRoster.status === 'VALIDATED'
                          ? 'default'
                          : 'danger'
                    }
                  >
                    {latestRoster.status}
                  </Badge>
                </div>

                <div>
                  <h4 className="mb-2 flex items-center gap-1.5 text-xs font-semibold uppercase tracking-wider text-slate-500">
                    <CalendarClock className="h-3.5 w-3.5" />
                    Recent Roster Changes
                  </h4>
                  <div className="space-y-2">
                    {[...latestRoster.auditLog]
                      .reverse()
                      .slice(0, 4)
                      .map((item, idx) => (
                        <div
                          key={idx}
                          className="rounded-md border border-slate-100 bg-slate-50/70 px-3 py-2 text-xs"
                        >
                          <div className="flex items-center justify-between font-medium text-slate-800">
                            <span>{item.action}</span>
                            <span className="text-[11px] text-slate-400">
                              {item.actor}
                            </span>
                          </div>
                          <p className="mt-0.5 text-[11px] text-slate-600">{item.details}</p>
                        </div>
                      ))}
                  </div>
                </div>
              </>
            ) : (
              <EmptyState
                title="No Roster Generated"
                description="Generate a monthly roster to view live coverage and validation status."
                action={
                  <Button size="sm" asChild>
                    <Link href="/roster">Generate Roster</Link>
                  </Button>
                }
              />
            )}
          </CardContent>
        </Card>
      </div>
    </div>
  );
}
