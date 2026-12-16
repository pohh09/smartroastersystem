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
  Circle,
  ShieldAlert,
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
import { EmptyState, ErrorState, LoadingState } from '@/components/ui/states';
import { useRosterSnapshot } from '@/lib/hooks/useRosterSnapshot';
import { getRequiredStaffingForDate, isOperatingDay } from '@/lib/scheduling/calendar';
import { isEmployeeOnApprovedLeave, isEmployeeUnavailable } from '@/lib/scheduling/validator';
import { formatDisplayDate, getMonthDates } from '@/lib/utils';

const POD_COLORS = ['#4f46e5', '#7c3aed', '#0ea5e9', '#10b981', '#f59e0b'];

export default function DashboardPage() {
  const { snapshot, loading, error, refresh } = useRosterSnapshot();

  if (loading) return <LoadingState message="Loading dashboard..." />;
  if (error || !snapshot) {
    return <ErrorState message={error ?? 'Could not load data'} onRetry={refresh} />;
  }

  const activeEmployees = snapshot.employees.filter((e) => e.employmentStatus !== 'INACTIVE');
  const availableEmployees = activeEmployees.filter((e) => e.availability.isAvailable);
  const activeBrands = snapshot.brands.filter((b) => b.status === 'ACTIVE');
  const activeBrandIds = new Set(activeBrands.map((b) => b.id));
  const activeProcesses = snapshot.processes.filter(
    (p) => p.status === 'ACTIVE' && activeBrandIds.has(p.brandId)
  );
  const activePods = snapshot.pods.filter((p) => p.status === 'ACTIVE');
  const activeAssignments = snapshot.assignments.filter((a) => a.status === 'ACTIVE');
  const employeeById = new Map(snapshot.employees.map((e) => [e.id, e]));

  const latestRoster =
    [...snapshot.rosters].sort((a, b) => {
      if (b.year !== a.year) return b.year - a.year;
      if (b.month !== a.month) return b.month - a.month;
      return (b.version ?? 1) - (a.version ?? 1);
    })[0] ?? null;

  const rosterEntries = latestRoster
    ? snapshot.rosterEntries.filter((e) => e.rosterId === latestRoster.id)
    : [];
  const rosterConflicts = latestRoster
    ? snapshot.conflicts.filter((c) => c.rosterId === latestRoster.id)
    : [];

  const openConflicts = rosterConflicts.filter((c) => c.status === 'OPEN');
  const openCritical = openConflicts.filter((c) => c.severity === 'CRITICAL');
  const openWarning = openConflicts.filter((c) => c.severity === 'WARNING');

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

  const podDistribution = activePods.map((pod, idx) => {
    const count = activeEmployees.filter((e) => e.podId === pod.id).length;
    const brandCount = activeBrands.filter((b) => b.podId === pod.id).length;
    return {
      name: pod.name,
      code: pod.podCode,
      employees: count,
      brands: brandCount,
      color: POD_COLORS[idx % POD_COLORS.length],
    };
  });

  const rulesByProc = new Map(snapshot.workingRules.map((r) => [r.processId, r]));
  const brandCoverageData = activeBrands.map((brand) => {
    const brandProcs = activeProcesses.filter((p) => p.brandId === brand.id);
    let required = 0;
    let filled = 0;
    if (latestRoster) {
      for (const dateStr of monthDates) {
        const dayEntries = rosterEntries.filter((e) => {
          if (e.date !== dateStr || e.status !== 'WORKING') return false;
          const emp = employeeById.get(e.employeeId);
          if (!emp) return false;
          if (isEmployeeOnApprovedLeave(emp.id, dateStr, snapshot.leaveRequests)) return false;
          if (isEmployeeUnavailable(emp, dateStr).unavailable) return false;
          return true;
        });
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
    };
  });

  const upcomingLeaves = [...snapshot.leaveRequests]
    .filter((l) => l.status !== 'REJECTED')
    .sort((a, b) => a.startDate.localeCompare(b.startDate))
    .slice(0, 4);

  const employeeMap = new Map(snapshot.employees.map((e) => [e.id, e]));
  const brandMap = new Map(snapshot.brands.map((b) => [b.id, b]));

  const singleResourceCount = activeBrands.filter(
    (b) => b.resourceType === 'SINGLE_RESOURCE'
  ).length;
  const multiResourceCount = activeBrands.length - singleResourceCount;

  const isReadyToPublish = Boolean(
    latestRoster &&
      openCritical.length === 0 &&
      latestRoster.status !== 'PUBLISHED' &&
      latestRoster.status !== 'NEEDS_REVISION'
  );
  const isPublished = Boolean(latestRoster && latestRoster.status === 'PUBLISHED');
  const needsRevision = Boolean(latestRoster && latestRoster.status === 'NEEDS_REVISION');

  const nextActionText = !latestRoster
    ? 'Generate a monthly roster on the Monthly Roster page.'
    : needsRevision
      ? `Published ${latestRoster.title} needs revision (${openCritical.length} new critical conflict(s)). Create a new draft in Monthly Roster.`
      : openCritical.length > 0
        ? `Resolve ${openCritical.length} critical conflict(s) in Conflict Center before publishing.`
        : isReadyToPublish
          ? `Your ${latestRoster.title} has no critical conflicts and is ready to publish.`
          : `${latestRoster.title} is published.`;

  const workflowSteps = [
    { label: '1. Employees', href: '/employees', done: activeEmployees.length > 0, alert: false },
    { label: '2. Brands & Processes', href: '/brands', done: activeBrands.length > 0 && activeProcesses.length > 0, alert: false },
    { label: '3. Assignments', href: '/assignments', done: activeAssignments.length > 0, alert: false },
    { label: '4. Rules & Leaves', href: '/leaves', done: snapshot.publicHolidays.length > 0 || snapshot.leaveRequests.length > 0, alert: false },
    { label: '5. Generate Roster', href: '/roster', done: Boolean(latestRoster), alert: false },
    { label: '6. Resolve Conflicts', href: '/conflicts', done: Boolean(latestRoster) && openCritical.length === 0, alert: openCritical.length > 0 },
    { label: '7. Publish', href: '/roster', done: isPublished, alert: isReadyToPublish },
  ];

  return (
    <div className="space-y-6">
      <PageHeader
        title="Dashboard"
        description="Overview of employee availability, brands, monthly roster coverage, and open conflicts."
        actions={
          <>
            {openCritical.length > 0 ? (
              <Button variant="destructive" asChild>
                <Link href="/conflicts">
                  <AlertTriangle className="h-4 w-4" />
                  Review {openCritical.length} Critical Conflicts
                </Link>
              </Button>
            ) : (
              <Button variant="outline" asChild>
                <Link href="/conflicts">Conflict Center ({openConflicts.length})</Link>
              </Button>
            )}
            <Button asChild>
              <Link href="/roster">
                <CalendarCheck2 className="h-4 w-4" />
                {!latestRoster
                  ? 'Generate Monthly Roster'
                  : isReadyToPublish
                    ? 'Review & Publish Roster'
                    : 'Open Monthly Roster'}
              </Link>
            </Button>
          </>
        }
      />

      <div className="rounded-lg border border-slate-200 bg-white px-4 py-3 space-y-2.5">
        <div className="flex flex-wrap items-center justify-between gap-2 text-xs">
          <span className="text-slate-700">
            <strong className="font-semibold text-slate-900">Next step:</strong> {nextActionText}
          </span>
          <Link
            href={openCritical.length > 0 ? '/conflicts' : '/roster'}
            className="inline-flex items-center gap-1 font-medium text-indigo-600 hover:text-indigo-700"
          >
            {openCritical.length > 0 ? 'Go to Conflict Center' : 'Go to Monthly Roster'}
            <ArrowRight className="h-3 w-3" />
          </Link>
        </div>
        <div className="flex flex-wrap items-center gap-2 pt-0.5">
          {workflowSteps.map((step) => (
            <Link
              key={step.label}
              href={step.href}
              className={`inline-flex items-center gap-1.5 rounded-md border px-2.5 py-1 text-xs font-medium transition-colors ${
                step.alert
                  ? 'border-rose-200 bg-rose-50 text-rose-700 hover:bg-rose-100/70'
                  : step.done
                    ? 'border-slate-200 bg-slate-50 text-slate-700 hover:bg-slate-100'
                    : 'border-slate-200 bg-white text-slate-500 hover:bg-slate-50'
              }`}
            >
              {step.alert ? (
                <AlertTriangle className="h-3.5 w-3.5 text-rose-600" />
              ) : step.done ? (
                <CheckCircle2 className="h-3.5 w-3.5 text-emerald-600" />
              ) : (
                <Circle className="h-3.5 w-3.5 text-slate-400" />
              )}
              {step.label}
            </Link>
          ))}
        </div>
      </div>

      <div className="grid grid-cols-1 gap-4 sm:grid-cols-2 xl:grid-cols-4">
        <Card>
          <CardContent className="p-4">
            <div className="flex items-center justify-between">
              <span className="text-xs font-medium text-slate-500">Available Employees</span>
              <Users className="h-4 w-4 text-slate-400" />
            </div>
            <div className="mt-2 flex items-baseline gap-2 tabular-nums">
              <span className="text-2xl font-bold text-slate-900">{availableEmployees.length}</span>
              <span className="text-xs text-slate-500">of {activeEmployees.length} active</span>
            </div>
            <p className="mt-1 text-xs text-slate-500">
              {activePods.length} pods · {activeEmployees.filter((e) => e.role === 'POD_LEAD').length} pod leads
            </p>
          </CardContent>
        </Card>

        <Card>
          <CardContent className="p-4">
            <div className="flex items-center justify-between">
              <span className="text-xs font-medium text-slate-500">Brands &amp; Processes</span>
              <Briefcase className="h-4 w-4 text-slate-400" />
            </div>
            <div className="mt-2 flex items-baseline gap-2 tabular-nums">
              <span className="text-2xl font-bold text-slate-900">{activeBrands.length}</span>
              <span className="text-xs text-slate-500">
                brands · {activeProcesses.length} processes
              </span>
            </div>
            <p className="mt-1 text-xs text-slate-500">
              {singleResourceCount} single-staff · {multiResourceCount} multi-staff · {activeAssignments.length} assignments
            </p>
          </CardContent>
        </Card>

        <Card>
          <CardContent className="p-4">
            <div className="flex items-center justify-between">
              <span className="text-xs font-medium text-slate-500">Monthly Roster</span>
              <CalendarCheck2 className="h-4 w-4 text-slate-400" />
            </div>
            <div className="mt-2 flex items-center gap-2 tabular-nums">
              <span className="text-2xl font-bold text-slate-900">
                {latestRoster ? `${latestRoster.summary.coveragePercentage}%` : '—'}
              </span>
              {latestRoster ? (
                  <Badge
                    variant={
                      isPublished ? 'success' : isReadyToPublish ? 'default' : 'danger'
                    }
                  >
                    {latestRoster.status.replace('_', ' ')}
                  </Badge>
              ) : (
                <Badge variant="secondary">NOT GENERATED</Badge>
              )}
            </div>
            <p className="mt-1 text-xs text-slate-500">
              {latestRoster
                ? `${latestRoster.title} · ${workingTodayCount} working, ${onLeaveTodayCount} away on ${formatDisplayDate(referenceDate)}`
                : 'No monthly roster generated yet'}
            </p>
          </CardContent>
        </Card>

        <Card>
          <CardContent className="p-4">
            <div className="flex items-center justify-between">
              <span className="text-xs font-medium text-slate-500">Critical Conflicts</span>
              <ShieldAlert
                className={`h-4 w-4 ${
                  openCritical.length > 0 ? 'text-rose-600' : 'text-emerald-600'
                }`}
              />
            </div>
            <div className="mt-2 flex items-baseline gap-2 tabular-nums">
              <span
                className={`text-2xl font-bold ${
                  openCritical.length > 0 ? 'text-rose-600' : 'text-slate-900'
                }`}
              >
                {openCritical.length}
              </span>
              <span className="text-xs text-slate-500">
                critical · {openWarning.length} warnings
              </span>
            </div>
            <Link
              href="/conflicts"
              className="mt-1 inline-flex items-center gap-1 text-xs font-medium text-indigo-600 hover:text-indigo-700"
            >
              {openCritical.length > 0 ? 'Fix conflicts to publish' : 'Open Conflict Center'}{' '}
              <ArrowRight className="h-3 w-3" />
            </Link>
          </CardContent>
        </Card>
      </div>

      <div className="grid grid-cols-1 gap-6 lg:grid-cols-12">
        <Card className="lg:col-span-5">
          <CardHeader>
            <CardTitle>Employees by Pod</CardTitle>
            <CardDescription>Active team members in each operational pod</CardDescription>
          </CardHeader>
          <CardContent className="space-y-3">
            <div className="h-[220px] w-full">
              <ResponsiveContainer width="100%" height="100%">
                <PieChart>
                  <Pie
                    data={podDistribution}
                    dataKey="employees"
                    nameKey="name"
                    cx="50%"
                    cy="50%"
                    innerRadius={54}
                    outerRadius={84}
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
                      name: unknown,
                      props: { payload?: { brands?: number } }
                    ) => [
                      `${value} employees · ${props.payload?.brands ?? 0} brands`,
                      String(name ?? 'Pod'),
                    ]}
                  />
                </PieChart>
              </ResponsiveContainer>
            </div>
            <div className="flex flex-wrap justify-center gap-x-4 gap-y-1.5 text-xs">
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
              <CardTitle>Brand Coverage (%)</CardTitle>
              <CardDescription>
                Monthly required shifts filled per brand (red indicates a gap)
              </CardDescription>
            </div>
            <Link
              href="/reports"
              className="text-xs font-medium text-indigo-600 hover:text-indigo-700 shrink-0 inline-flex items-center gap-1"
            >
              View reports <ArrowRight className="h-3 w-3" />
            </Link>
          </CardHeader>
          <CardContent>
            <div className="h-[258px] w-full">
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
                  <Bar dataKey="coverage" radius={[4, 4, 0, 0]} isAnimationActive={false}>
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

      <div className="grid grid-cols-1 gap-6 lg:grid-cols-3">
        <Card>
          <CardHeader className="flex flex-row items-center justify-between space-y-0 pb-3">
            <div>
              <CardTitle>Critical Conflicts</CardTitle>
              <CardDescription>Issues blocking publication</CardDescription>
            </div>
            <Link
              href="/conflicts"
              className="text-xs font-medium text-indigo-600 hover:text-indigo-700 inline-flex items-center gap-1"
            >
              View all <ArrowRight className="h-3 w-3" />
            </Link>
          </CardHeader>
          <CardContent className="space-y-3">
            {openCritical.length === 0 ? (
              <EmptyState
                title="No critical conflicts"
                description="All active brands meet their minimum staffing rules."
              />
            ) : (
              openCritical.slice(0, 4).map((c) => (
                <div
                  key={c.id}
                  className="rounded-md border border-rose-200 bg-rose-50/70 p-3 text-xs"
                >
                  <div className="flex items-start justify-between gap-2">
                    <span className="font-semibold text-rose-900">{c.title}</span>
                    <Badge variant="danger" className="shrink-0 whitespace-nowrap">
                      {c.date}
                    </Badge>
                  </div>
                  <p className="mt-1 text-rose-700 line-clamp-2">{c.reason}</p>
                  <div className="mt-2 flex items-center justify-between gap-2">
                    <span className="text-[11px] text-rose-800">
                      {c.brandId ? brandMap.get(c.brandId)?.name ?? c.brandId : 'Schedule rule'}
                    </span>
                    <Link
                      href={c.brandId ? `/roster?view=brand&brandId=${c.brandId}` : '/conflicts'}
                      className="text-[11px] font-medium text-rose-900 underline underline-offset-2"
                    >
                      Inspect
                    </Link>
                  </div>
                </div>
              ))
            )}
          </CardContent>
        </Card>

        <Card>
          <CardHeader className="flex flex-row items-center justify-between space-y-0 pb-3">
            <div>
              <CardTitle>Upcoming Leaves</CardTitle>
              <CardDescription>Approved and pending leave requests</CardDescription>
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
                title="No upcoming leaves"
                description="No approved or pending leaves scheduled."
              />
            ) : (
              upcomingLeaves.map((leave) => {
                const emp = employeeMap.get(leave.employeeId);
                return (
                  <div
                    key={leave.id}
                    className="flex items-start justify-between gap-3 rounded-md border border-slate-200 p-3 text-xs"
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

        <Card>
          <CardHeader className="pb-3">
            <CardTitle>Roster Status &amp; Updates</CardTitle>
            <CardDescription>
              {latestRoster ? latestRoster.title : 'No active monthly roster'}
            </CardDescription>
          </CardHeader>
          <CardContent className="space-y-4">
            {latestRoster ? (
              <>
                <div className="flex items-center justify-between rounded-md border border-slate-200 bg-slate-50 p-3">
                  <div>
                    <p className="text-xs text-slate-500">Current Summary</p>
                    <p className="text-sm font-semibold text-slate-900 mt-0.5">
                      {latestRoster.summary.workingAssignments} shifts ·{' '}
                      {latestRoster.summary.weeklyOffs} weekly offs
                    </p>
                  </div>
                  <Badge
                    variant={
                      isPublished ? 'success' : isReadyToPublish ? 'default' : 'danger'
                    }
                  >
                    {latestRoster.status}
                  </Badge>
                </div>

                <div>
                  <h4 className="mb-2 flex items-center gap-1.5 text-xs font-medium text-slate-500">
                    <CalendarClock className="h-3.5 w-3.5" />
                    Recent Changes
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
                            <span className="text-[11px] text-slate-400">{item.actor}</span>
                          </div>
                          <p className="mt-0.5 text-[11px] text-slate-600">{item.details}</p>
                        </div>
                      ))}
                  </div>
                </div>
              </>
            ) : (
              <EmptyState
                title="No roster generated"
                description="Go to Monthly Roster to generate a schedule."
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
