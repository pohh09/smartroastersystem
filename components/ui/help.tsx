'use client';

import * as React from 'react';
import { HelpCircle, Info } from 'lucide-react';
import { cn } from '@/lib/utils';

/**
 * Compact, keyboard-and-touch-accessible tooltip for explaining workforce terminology inline.
 */
export function InfoTip({
  text,
  label = 'More information',
  className,
}: {
  text: string;
  label?: string;
  className?: string;
}) {
  const [open, setOpen] = React.useState(false);

  return (
    <span
      className={cn('relative inline-flex items-center', className)}
      onMouseEnter={() => setOpen(true)}
      onMouseLeave={() => setOpen(false)}
    >
      <button
        type="button"
        aria-label={label}
        title={text}
        onClick={(e) => {
          e.preventDefault();
          e.stopPropagation();
          setOpen((prev) => !prev);
        }}
        onBlur={() => setOpen(false)}
        className="inline-flex h-4 w-4 items-center justify-center rounded-full text-slate-400 hover:bg-slate-100 hover:text-indigo-600 focus:outline-none focus:ring-2 focus:ring-indigo-500 cursor-pointer"
      >
        <HelpCircle className="h-3.5 w-3.5" />
      </button>
      {open && (
        <span
          role="tooltip"
          className="pointer-events-none absolute bottom-full left-1/2 z-40 mb-1.5 w-60 -translate-x-1/2 rounded-lg border border-slate-200 bg-slate-900 px-2.5 py-2 text-[11px] font-normal leading-relaxed text-white shadow-lg"
        >
          {text}
        </span>
      )}
    </span>
  );
}

/**
 * Compact operational callout strip used to explain page rules and terminology cleanly.
 */
export function ContextBanner({
  title,
  description,
  children,
  className,
}: {
  title: string;
  description?: string;
  children?: React.ReactNode;
  className?: string;
}) {
  return (
    <div
      className={cn(
        'rounded-xl border border-slate-200 bg-white px-4 py-3 text-xs text-slate-600 shadow-xs',
        className
      )}
    >
      <div className="flex items-start gap-2.5">
        <Info className="mt-0.5 h-4 w-4 shrink-0 text-indigo-600" />
        <div className="space-y-1.5 flex-1 min-w-0">
          <div className="font-semibold text-slate-800">{title}</div>
          {description && <p className="leading-relaxed text-slate-600">{description}</p>}
          {children}
        </div>
      </div>
    </div>
  );
}
