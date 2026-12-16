'use client';

import * as React from 'react';
import { Wrench } from 'lucide-react';
import { Badge } from '@/components/ui/badge';
import { Button } from '@/components/ui/button';
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from '@/components/ui/dialog';
import { EmptyState, LoadingState } from '@/components/ui/states';
import type { RepairChange, RepairUnfilledGap } from '@/lib/scheduling/repair';

export function RepairDialog({
  open,
  onOpenChange,
  rosterTitle,
  dates,
  loading,
  applying,
  changes,
  unfilled,
  onApply,
}: {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  rosterTitle: string;
  dates: string[];
  loading: boolean;
  applying: boolean;
  changes: RepairChange[];
  unfilled: RepairUnfilledGap[];
  onApply: () => void;
}) {
  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent className="max-w-2xl">
        <DialogHeader>
          <DialogTitle>Repair Affected Days — Preview</DialogTitle>
          <DialogDescription>
            Targeted repair for <strong>{rosterTitle}</strong> on {dates.length} date(s):{' '}
            {dates.join(', ')}. Unaffected days and manual edits remain untouched.
          </DialogDescription>
        </DialogHeader>

        {loading ? (
          <LoadingState message="Calculating proposed repairs using engine eligibility rules..." />
        ) : changes.length === 0 && unfilled.length === 0 ? (
          <EmptyState
            title="No roster entry updates needed"
            description="All affected dates are already aligned with employee availability and staffing coverage."
          />
        ) : (
          <div className="space-y-4 max-h-[55vh] overflow-y-auto pr-1">
            {changes.length > 0 && (
              <div className="space-y-2">
                <h4 className="text-xs font-semibold uppercase tracking-wider text-slate-500">
                  Proposed Changes ({changes.length})
                </h4>
                {changes.map((c, idx) => (
                  <div
                    key={`${c.date}-${c.employeeId}-${c.processId ?? idx}`}
                    className="rounded-lg border border-slate-200 bg-white p-2.5 text-xs"
                  >
                    <div className="flex flex-wrap items-center gap-2">
                      <Badge variant="outline">{c.date}</Badge>
                      <span className="font-semibold text-slate-900">{c.employeeName}</span>
                      <Badge variant={c.action === 'ASSIGNED_COVERAGE' ? 'default' : 'warning'}>
                        {c.previousStatus} → {c.nextStatus}
                      </Badge>
                    </div>
                    {c.brandName && (
                      <p className="mt-1 text-slate-600">
                        Assigned to <strong>{c.brandName}</strong> · {c.processName}
                      </p>
                    )}
                    {c.notes && <p className="mt-0.5 text-slate-500">{c.notes}</p>}
                  </div>
                ))}
              </div>
            )}

            {unfilled.length > 0 && (
              <div className="space-y-2">
                <h4 className="text-xs font-semibold uppercase tracking-wider text-rose-600">
                  Unfillable Gaps Remaining ({unfilled.length})
                </h4>
                {unfilled.map((g) => (
                  <div
                    key={`${g.date}-${g.processId}`}
                    className="rounded-lg border border-rose-200 bg-rose-50 p-2.5 text-xs text-rose-800"
                  >
                    <div className="font-semibold">
                      {g.date} · {g.brandName} ({g.processName}) — {g.filled}/{g.required} covered
                    </div>
                    <p className="mt-0.5 text-rose-700">{g.reason}</p>
                  </div>
                ))}
              </div>
            )}
          </div>
        )}

        <DialogFooter>
          <Button type="button" variant="outline" onClick={() => onOpenChange(false)}>
            Cancel
          </Button>
          <Button
            type="button"
            disabled={loading || applying || changes.length === 0}
            onClick={onApply}
          >
            <Wrench className="h-4 w-4" />
            {applying ? 'Applying Repair...' : 'Apply Repair'}
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}
