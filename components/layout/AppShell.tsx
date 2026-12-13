'use client';

import * as React from 'react';
import Link from 'next/link';
import { usePathname } from 'next/navigation';
import {
  AlertTriangle,
  BarChart3,
  Briefcase,
  CalendarClock,
  CalendarDays,
  Cog,
  GitBranch,
  Layers,
  LayoutDashboard,
  Link2,
  Menu,
  Settings,
  ShieldCheck,
  Users,
  X,
} from 'lucide-react';
import { cn } from '@/lib/utils';

interface NavItem {
  label: string;
  href: string;
  icon: React.ComponentType<{ className?: string }>;
  hint: string;
  badgeKey?: 'conflicts';
}

interface NavGroup {
  heading: string;
  items: NavItem[];
}

const NAV_GROUPS: NavGroup[] = [
  {
    heading: 'Overview',
    items: [
      {
        label: 'Dashboard',
        href: '/',
        icon: LayoutDashboard,
        hint: 'Operational summary, workflow guide & live alerts',
      },
    ],
  },
  {
    heading: 'Setup & Workforce',
    items: [
      {
        label: 'Employees',
        href: '/employees',
        icon: Users,
        hint: 'Staff directory, skills, availability & weekly-off preferences',
      },
      {
        label: 'Brands',
        href: '/brands',
        icon: Briefcase,
        hint: 'Client D2C accounts and single vs. multi-resource models',
      },
      {
        label: 'Processes',
        href: '/processes',
        icon: Cog,
        hint: 'CS, ACC, Retention, NDR & custom working-rule calendars',
      },
      {
        label: 'Pods & Team Leads',
        href: '/pods',
        icon: Layers,
        hint: 'Operational teams grouping employees, brands & pod leads',
      },
      {
        label: 'Assignments',
        href: '/assignments',
        icon: Link2,
        hint: 'Employee responsibilities mapped to brand processes',
      },
      {
        label: 'Leaves & Holidays',
        href: '/leaves',
        icon: CalendarClock,
        hint: 'Leave approvals, comp-offs & regional public holidays',
      },
    ],
  },
  {
    heading: 'Scheduling & Control',
    items: [
      {
        label: 'Monthly Roster',
        href: '/roster',
        icon: CalendarDays,
        hint: 'Generate, inspect across 5 views, manually edit & publish',
      },
      {
        label: 'Conflict Center',
        href: '/conflicts',
        icon: AlertTriangle,
        hint: 'Inspect coverage gaps, rule clashes & find backups',
        badgeKey: 'conflicts',
      },
      {
        label: 'Reports',
        href: '/reports',
        icon: BarChart3,
        hint: 'Coverage, attendance & conflict summaries with CSV export',
      },
      {
        label: 'Settings',
        href: '/settings',
        icon: Settings,
        hint: 'Scheduling engine policies & storage diagnostics',
      },
    ],
  },
];

export function AppShell({ children }: { children: React.ReactNode }) {
  const pathname = usePathname();
  const [mobileOpen, setMobileOpen] = React.useState(false);
  const [openConflictsCount, setOpenConflictsCount] = React.useState<number>(0);
  const [dbMode, setDbMode] = React.useState<'mongodb' | 'local' | null>(null);

  React.useEffect(() => {
    let active = true;
    fetch('/api/health')
      .then((res) => (res.ok ? res.json() : null))
      .then((data) => {
        if (!active || !data) return;
        setOpenConflictsCount(data.openCriticalConflicts ?? 0);
        setDbMode(data.mode ?? null);
      })
      .catch(() => {});
    return () => {
      active = false;
    };
  }, [pathname]);

  const SidebarContent = (
    <div className="flex h-full flex-col bg-white border-r border-slate-200">
      <div className="flex h-16 shrink-0 items-center gap-2.5 border-b border-slate-200 px-5">
        <div className="flex h-8 w-8 items-center justify-center rounded-lg bg-indigo-600 text-white shadow-xs">
          <GitBranch className="h-4 w-4" />
        </div>
        <div className="flex flex-col">
          <span className="text-sm font-bold tracking-tight text-slate-900">RosterFlow</span>
          <span className="text-[11px] font-medium text-slate-500">Workforce Operations</span>
        </div>
      </div>

      <nav aria-label="Primary Navigation" className="flex-1 space-y-3 overflow-y-auto px-3 py-3">
        {NAV_GROUPS.map((group) => (
          <div key={group.heading}>
            <div className="px-3 pb-1 text-[10px] font-semibold uppercase tracking-wider text-slate-400">
              {group.heading}
            </div>
            <div className="space-y-0.5">
              {group.items.map((item) => {
                const Icon = item.icon;
                const isActive =
                  item.href === '/' ? pathname === '/' : pathname.startsWith(item.href);

                return (
                  <Link
                    key={item.href}
                    href={item.href}
                    title={item.hint}
                    onClick={() => setMobileOpen(false)}
                    className={cn(
                      'flex items-center justify-between rounded-lg px-3 py-1.5 text-sm font-medium transition-colors',
                      isActive
                        ? 'bg-indigo-50 text-indigo-700'
                        : 'text-slate-600 hover:bg-slate-100/80 hover:text-slate-900'
                    )}
                  >
                    <span className="flex items-center gap-2.5">
                      <Icon
                        className={cn(
                          'h-4 w-4 shrink-0',
                          isActive ? 'text-indigo-600' : 'text-slate-400'
                        )}
                      />
                      <span>{item.label}</span>
                    </span>
                    {item.badgeKey === 'conflicts' && openConflictsCount > 0 && (
                      <span
                        title={`${openConflictsCount} unresolved critical conflict(s)`}
                        aria-label={`${openConflictsCount} critical conflicts`}
                        className="inline-flex min-w-5 items-center justify-center rounded-full bg-rose-100 px-1.5 py-0.5 text-[11px] font-semibold text-rose-700 whitespace-nowrap"
                      >
                        {openConflictsCount} crit
                      </span>
                    )}
                  </Link>
                );
              })}
            </div>
          </div>
        ))}
      </nav>

      <div className="shrink-0 border-t border-slate-200 p-3.5">
        <div className="rounded-lg border border-slate-200 bg-slate-50 p-2.5">
          <div className="flex items-center gap-2 text-xs font-semibold text-slate-700">
            <ShieldCheck className="h-3.5 w-3.5 text-indigo-600" />
            <span>Constraint Engine Active</span>
          </div>
          <p className="mt-1 text-[11px] text-slate-500">
            Storage:{' '}
            <span className="font-medium text-slate-700">
              {dbMode === 'mongodb' ? 'MongoDB Atlas/URI' : 'Local Persistent Store'}
            </span>
          </p>
        </div>
      </div>
    </div>
  );

  return (
    <div className="flex min-h-screen bg-slate-50 text-slate-900">
      {/* Desktop Sidebar */}
      <aside className="hidden w-64 shrink-0 lg:block sticky top-0 h-screen">
        {SidebarContent}
      </aside>

      {/* Mobile Drawer */}
      {mobileOpen && (
        <div className="fixed inset-0 z-50 flex lg:hidden">
          <div
            className="fixed inset-0 bg-slate-900/40"
            onClick={() => setMobileOpen(false)}
          />
          <aside className="relative z-10 w-64 max-w-[80vw]">{SidebarContent}</aside>
          <button
            type="button"
            aria-label="Close navigation"
            onClick={() => setMobileOpen(false)}
            className="absolute right-4 top-4 z-20 rounded-lg bg-white p-2 text-slate-600 shadow-md"
          >
            <X className="h-5 w-5" />
          </button>
        </div>
      )}

      {/* Main Content */}
      <div className="flex flex-1 flex-col min-w-0">
        {/* Mobile Header */}
        <header className="sticky top-0 z-30 flex h-14 items-center justify-between border-b border-slate-200 bg-white px-4 lg:hidden">
          <div className="flex items-center gap-2">
            <button
              type="button"
              onClick={() => setMobileOpen(true)}
              aria-label="Open menu"
              className="rounded-lg p-1.5 text-slate-600 hover:bg-slate-100"
            >
              <Menu className="h-5 w-5" />
            </button>
            <span className="text-sm font-bold text-slate-900">RosterFlow</span>
          </div>
          {openConflictsCount > 0 && (
            <Link
              href="/conflicts"
              className="rounded-full bg-rose-100 px-2.5 py-0.5 text-xs font-semibold text-rose-700"
            >
              {openConflictsCount} Critical
            </Link>
          )}
        </header>

        <main className="flex-1 min-w-0 px-4 py-6 sm:px-6 lg:px-8">
          <div className="mx-auto max-w-[1440px] min-w-0">{children}</div>
        </main>
      </div>
    </div>
  );
}
