'use client';

import * as React from 'react';
import { Pencil, Plus, Search } from 'lucide-react';
import { PageHeader } from '@/components/layout/PageHeader';
import { Badge } from '@/components/ui/badge';
import { Button } from '@/components/ui/button';
import { Card, CardContent } from '@/components/ui/card';
import {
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
import type {
  OperatingPattern,
  Process,
  ProcessCategory,
  ShiftType,
  Weekday,
} from '@/lib/domain/types';
import { useRosterSnapshot } from '@/lib/hooks/useRosterSnapshot';
import { OPERATING_PATTERN_LABELS, WEEKDAY_SHORT } from '@/lib/utils';

const WEEKDAYS: Weekday[] = [0, 1, 2, 3, 4, 5, 6];

export default function ProcessesPage() {
  const { snapshot, loading, error, refresh } = useRosterSnapshot();
  const [search, setSearch] = React.useState('');
  const [brandFilter, setBrandFilter] = React.useState('ALL');
  const [patternFilter, setPatternFilter] = React.useState('ALL');
  const [notice, setNotice] = React.useState<{ kind: 'success' | 'error'; message: string } | null>(null);

  const [dialogOpen, setDialogOpen] = React.useState(false);
  const [editing, setEditing] = React.useState<Process | null>(null);
  const [saving, setSaving] = React.useState(false);

  const [brandId, setBrandId] = React.useState('');
  const [processCode, setProcessCode] = React.useState('');
  const [name, setName] = React.useState('');
  const [shortCode, setShortCode] = React.useState('');
  const [category, setCategory] = React.useState<ProcessCategory>('CUSTOM');
  const [operatingPattern, setOperatingPattern] =
    React.useState<OperatingPattern>('PUBLIC_HOLIDAYS_OFF');
  const [minDailyStaffing, setMinDailyStaffing] = React.useState(1);
  const [daySpecificStaffing, setDaySpecificStaffing] = React.useState<
    Partial<Record<Weekday, number>>
  >({});
  const [shiftType, setShiftType] = React.useState<ShiftType>('GENERAL');
  const [exclusiveShift, setExclusiveShift] = React.useState(false);

  if (loading) return <LoadingState message="Loading processes and working rules..." />;
  if (error || !snapshot) return <ErrorState message={error ?? 'Failed to load'} onRetry={refresh} />;

  const brandMap = new Map(snapshot.brands.map((b) => [b.id, b]));
  const ruleByProc = new Map(snapshot.workingRules.map((r) => [r.processId, r]));
  const empMap = new Map(snapshot.employees.map((e) => [e.id, e]));

  const filtered = snapshot.processes.filter((p) => {
    const brand = brandMap.get(p.brandId);
    const rule = ruleByProc.get(p.id);
    const q = search.toLowerCase();
    const matchesSearch =
      !q ||
      p.name.toLowerCase().includes(q) ||
      p.shortCode.toLowerCase().includes(q) ||
      (brand?.name.toLowerCase().includes(q) ?? false);
    const matchesBrand = brandFilter === 'ALL' || p.brandId === brandFilter;
    const matchesPattern = patternFilter === 'ALL' || rule?.operatingPattern === patternFilter;
    return matchesSearch && matchesBrand && matchesPattern;
  });

  const openCreate = () => {
    const firstBrand = snapshot.brands[0];
    setEditing(null);
    setBrandId(firstBrand?.id ?? '');
    setProcessCode(`${firstBrand?.brandCode ?? 'PROC'}-CUSTOM-${snapshot.processes.length + 1}`);
    setName('');
    setShortCode('');
    setCategory('CUSTOM');
    setOperatingPattern(firstBrand?.defaultOperatingPattern ?? 'PUBLIC_HOLIDAYS_OFF');
    setMinDailyStaffing(1);
    setDaySpecificStaffing({});
    setShiftType('GENERAL');
    setExclusiveShift(false);
    setDialogOpen(true);
  };

  const openEdit = (proc: Process) => {
    const rule = ruleByProc.get(proc.id);
    setEditing(proc);
    setBrandId(proc.brandId);
    setProcessCode(proc.processCode);
    setName(proc.name);
    setShortCode(proc.shortCode);
    setCategory(proc.category);
    setOperatingPattern(rule?.operatingPattern ?? 'PUBLIC_HOLIDAYS_OFF');
    setMinDailyStaffing(rule?.minDailyStaffing ?? 1);
    setDaySpecificStaffing(rule?.daySpecificStaffing ?? {});
    setShiftType(rule?.shiftType ?? 'GENERAL');
    setExclusiveShift(rule?.exclusiveShift ?? false);
    setDialogOpen(true);
  };

  const handleSave = async (e: React.FormEvent) => {
    e.preventDefault();
    setSaving(true);
    try {
      const payload = {
        brandId,
        processCode,
        name,
        shortCode,
        category,
        operatingPattern,
        minDailyStaffing: Number(minDailyStaffing),
        daySpecificStaffing,
        shiftType,
        exclusiveShift,
      };
      const res = await fetch(editing ? `/api/processes/${editing.id}` : '/api/processes', {
        method: editing ? 'PATCH' : 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(payload),
      });
      const json = await res.json();
      if (!res.ok) throw new Error(json.error || 'Failed to save process');
      setDialogOpen(false);
      setNotice({
        kind: 'success',
        message: editing
          ? `Updated ${name} working rules and revalidated rosters.`
          : `Created dynamic process ${name}.`,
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

  return (
    <div className="space-y-6">
      <PageHeader
        title="Processes & Working Rules Engine"
        description="Configure brand-specific CS, ACC, Retention, NDR, and custom processes with independent operating calendars and minimum staffing."
        actions={
          <Button onClick={openCreate}>
            <Plus className="h-4 w-4" />
            Create Process
          </Button>
        }
      />

      <ContextBanner
        title="Brand Working Calendars Are Independent Per Process"
        description="Different processes under the same brand can follow different operating calendars — e.g., Customer Support (CS) on 365 Days while NDR runs Sundays & Public Holidays Off. Brand operating calendars govern when staffing is required, separate from each employee's personal weekly-off schedule."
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
              placeholder="Search process or brand..."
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
          <NativeSelect value={patternFilter} onChange={(e) => setPatternFilter(e.target.value)}>
            <option value="ALL">All Operating Calendars</option>
            <option value="365_DAYS">365 Days</option>
            <option value="PUBLIC_HOLIDAYS_OFF">Public Holidays Off</option>
            <option value="SUNDAYS_AND_HOLIDAYS_OFF">Sundays & Holidays Off</option>
          </NativeSelect>
        </CardContent>
      </Card>

      <Card>
        <CardContent className="p-0">
          {filtered.length === 0 ? (
            <div className="p-6">
              <EmptyState
                title="No processes match filters"
                description="Adjust brand or operating calendar filters, or add a new operational process."
                action={
                  <Button
                    size="sm"
                    variant="outline"
                    onClick={() => {
                      setSearch('');
                      setBrandFilter('ALL');
                      setPatternFilter('ALL');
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
                  <TableHead>Process</TableHead>
                  <TableHead>Brand</TableHead>
                  <TableHead>
                    <span className="inline-flex items-center gap-1">
                      Operating Calendar
                      <InfoTip text="365 Days (always open), Public Holidays Off, or Sundays & Public Holidays Off." />
                    </span>
                  </TableHead>
                  <TableHead>
                    <span className="inline-flex items-center gap-1">
                      Min Daily Staffing
                      <InfoTip text="Required daily headcount on operating days; can be overridden for specific weekdays." />
                    </span>
                  </TableHead>
                  <TableHead>Assigned Employees</TableHead>
                  <TableHead className="text-right">Configure</TableHead>
                </TableRow>
              </TableHeader>
              <TableBody>
                {filtered.map((proc) => {
                  const brand = brandMap.get(proc.brandId);
                  const rule = ruleByProc.get(proc.id);
                  const assigned = snapshot.assignments
                    .filter((a) => a.processId === proc.id && a.status === 'ACTIVE')
                    .map((a) => empMap.get(a.employeeId)?.fullName)
                    .filter(Boolean);

                  const dayOverrides = rule
                    ? Object.entries(rule.daySpecificStaffing ?? {})
                        .filter(([, v]) => typeof v === 'number')
                        .map(([d, v]) => `${WEEKDAY_SHORT[Number(d) as Weekday]}: ${v}`)
                    : [];

                  return (
                    <TableRow key={proc.id}>
                      <TableCell>
                        <div className="flex items-center gap-2">
                          <Badge variant="default">{proc.shortCode}</Badge>
                          <span className="font-semibold text-slate-900">{proc.name}</span>
                        </div>
                        <div className="mt-0.5 text-xs text-slate-500">{proc.processCode}</div>
                      </TableCell>
                      <TableCell>
                        <span className="font-medium text-slate-800">{brand?.name ?? proc.brandId}</span>
                      </TableCell>
                      <TableCell>
                        <Badge
                          variant={
                            rule?.operatingPattern === '365_DAYS'
                              ? 'purple'
                              : rule?.operatingPattern === 'PUBLIC_HOLIDAYS_OFF'
                                ? 'warning'
                                : 'secondary'
                          }
                        >
                          {rule ? OPERATING_PATTERN_LABELS[rule.operatingPattern] : 'Default'}
                        </Badge>
                      </TableCell>
                      <TableCell>
                        <div className="text-sm font-semibold text-slate-900">
                          {rule?.minDailyStaffing ?? 1} / day
                        </div>
                        {dayOverrides.length > 0 && (
                          <div className="text-[11px] text-indigo-600">
                            Overrides: {dayOverrides.join(', ')}
                          </div>
                        )}
                      </TableCell>
                      <TableCell>
                        <div className="flex flex-wrap gap-1 max-w-xs">
                          {assigned.length === 0 ? (
                            <span className="text-xs text-rose-600">No staff assigned</span>
                          ) : (
                            assigned.map((empName) => (
                              <Badge key={empName} variant="outline">
                                {empName}
                              </Badge>
                            ))
                          )}
                        </div>
                      </TableCell>
                      <TableCell className="text-right">
                        <Button size="sm" variant="ghost" onClick={() => openEdit(proc)}>
                          <Pencil className="h-3.5 w-3.5" />
                          Edit Rule
                        </Button>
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
        <DialogContent className="max-w-xl">
          <DialogHeader>
            <DialogTitle>
              {editing ? `Edit ${editing.name} Rules` : 'Create Dynamic Process'}
            </DialogTitle>
            <DialogDescription>
              Set brand-specific operating pattern, minimum daily staffing, and day-of-week overrides.
            </DialogDescription>
          </DialogHeader>
          <form onSubmit={handleSave} className="space-y-4">
            <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
              <div>
                <label className="mb-1 block text-xs font-medium text-slate-700">Brand</label>
                <NativeSelect
                  value={brandId}
                  onChange={(e) => setBrandId(e.target.value)}
                  disabled={Boolean(editing)}
                >
                  {snapshot.brands.map((b) => (
                    <option key={b.id} value={b.id}>
                      {b.name}
                    </option>
                  ))}
                </NativeSelect>
              </div>
              <div>
                <label className="mb-1 block text-xs font-medium text-slate-700">Category</label>
                <NativeSelect
                  value={category}
                  onChange={(e) => setCategory(e.target.value as ProcessCategory)}
                >
                  <option value="CS">Customer Support (CS)</option>
                  <option value="ACC">Abandoned Cart Conversion (ACC)</option>
                  <option value="RETENTION">Retention</option>
                  <option value="NDR">Non-Delivery Report (NDR)</option>
                  <option value="CUSTOM">Custom Process</option>
                </NativeSelect>
              </div>
              <div>
                <label className="mb-1 block text-xs font-medium text-slate-700">Process Name</label>
                <Input
                  required
                  placeholder="e.g. Marketplace Escalations"
                  value={name}
                  onChange={(e) => setName(e.target.value)}
                />
              </div>
              <div>
                <label className="mb-1 block text-xs font-medium text-slate-700">Short Code</label>
                <Input
                  required
                  placeholder="e.g. MKT"
                  value={shortCode}
                  onChange={(e) => setShortCode(e.target.value)}
                />
              </div>
              <div>
                <label className="mb-1 block text-xs font-medium text-slate-700">Process Code</label>
                <Input
                  required
                  value={processCode}
                  onChange={(e) => setProcessCode(e.target.value)}
                  disabled={Boolean(editing)}
                />
              </div>
              <div>
                <label className="mb-1 block text-xs font-medium text-slate-700">
                  Min Daily Staffing
                </label>
                <Input
                  type="number"
                  min={1}
                  max={20}
                  value={minDailyStaffing}
                  onChange={(e) => setMinDailyStaffing(Number(e.target.value))}
                />
              </div>
              <div>
                <label className="mb-1 block text-xs font-medium text-slate-700">
                  Operating Pattern
                </label>
                <NativeSelect
                  value={operatingPattern}
                  onChange={(e) => setOperatingPattern(e.target.value as OperatingPattern)}
                >
                  <option value="365_DAYS">365 Days (Incl. Sundays & Holidays)</option>
                  <option value="PUBLIC_HOLIDAYS_OFF">Daily (Public Holidays Off)</option>
                  <option value="SUNDAYS_AND_HOLIDAYS_OFF">Sundays & Public Holidays Off</option>
                </NativeSelect>
              </div>
              <div>
                <label className="mb-1 block text-xs font-medium text-slate-700">Shift Slot</label>
                <NativeSelect
                  value={shiftType}
                  onChange={(e) => setShiftType(e.target.value as ShiftType)}
                >
                  <option value="GENERAL">General</option>
                  <option value="MORNING">Morning</option>
                  <option value="EVENING">Evening</option>
                </NativeSelect>
              </div>
            </div>

            <div className="rounded-lg border border-slate-200 bg-slate-50 p-3">
              <label className="mb-2 block text-xs font-semibold text-slate-800">
                Specific Day Staffing Overrides (leave blank to use default {minDailyStaffing})
              </label>
              <div className="grid grid-cols-4 gap-2 sm:grid-cols-7">
                {WEEKDAYS.map((day) => (
                  <div key={day}>
                    <span className="mb-1 block text-[11px] text-slate-500">
                      {WEEKDAY_SHORT[day]}
                    </span>
                    <Input
                      type="number"
                      min={0}
                      max={20}
                      placeholder={String(minDailyStaffing)}
                      value={daySpecificStaffing[day] ?? ''}
                      onChange={(e) => {
                        const val = e.target.value;
                        setDaySpecificStaffing((prev) => {
                          const next = { ...prev };
                          if (val === '') delete next[day];
                          else next[day] = Number(val);
                          return next;
                        });
                      }}
                    />
                  </div>
                ))}
              </div>
            </div>

            <label className="flex items-center gap-2 text-xs font-medium text-slate-700 cursor-pointer">
              <input
                type="checkbox"
                checked={exclusiveShift}
                onChange={(e) => setExclusiveShift(e.target.checked)}
              />
              Require exclusive dedicated shift (prevents combining with other exclusive brands)
            </label>

            <DialogFooter>
              <Button type="button" variant="outline" onClick={() => setDialogOpen(false)}>
                Cancel
              </Button>
              <Button type="submit" disabled={saving}>
                {saving ? 'Saving...' : editing ? 'Save Rules' : 'Create Process'}
              </Button>
            </DialogFooter>
          </form>
        </DialogContent>
      </Dialog>
    </div>
  );
}
