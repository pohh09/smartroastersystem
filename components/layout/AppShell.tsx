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
  Database,
  GitBranch,
  Layers,
  LayoutDashboard,
  Link2,
  Lock,
  LogOut,
  Menu,
  Settings,
  ShieldCheck,
  Users,
  X,
} from 'lucide-react';
import { Button } from '@/components/ui/button';
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from '@/components/ui/dialog';
import { Input } from '@/components/ui/input';
import { StatusNotice } from '@/components/ui/states';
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
        hint: 'Workforce overview and next steps',
      },
    ],
  },
  {
    heading: 'Team & Setup',
    items: [
      {
        label: 'Employees',
        href: '/employees',
        icon: Users,
        hint: 'Team members, skills, and availability',
      },
      {
        label: 'Brands',
        href: '/brands',
        icon: Briefcase,
        hint: 'Client brands and staffing models',
      },
      {
        label: 'Processes',
        href: '/processes',
        icon: Cog,
        hint: 'Processes, working calendars, and minimum staffing',
      },
      {
        label: 'Pods & Team Leads',
        href: '/pods',
        icon: Layers,
        hint: 'Operational teams and pod leads',
      },
      {
        label: 'Assignments',
        href: '/assignments',
        icon: Link2,
        hint: 'Assign employees to brands and processes',
      },
      {
        label: 'Leaves & Holidays',
        href: '/leaves',
        icon: CalendarClock,
        hint: 'Leave approvals and public holidays',
      },
    ],
  },
  {
    heading: 'Scheduling',
    items: [
      {
        label: 'Monthly Roster',
        href: '/roster',
        icon: CalendarDays,
        hint: 'Generate, edit, validate, and publish schedules',
      },
      {
        label: 'Conflict Center',
        href: '/conflicts',
        icon: AlertTriangle,
        hint: 'Fix scheduling gaps and assign backups',
        badgeKey: 'conflicts',
      },
      {
        label: 'Reports',
        href: '/reports',
        icon: BarChart3,
        hint: 'Coverage and attendance CSV exports',
      },
      {
        label: 'Settings',
        href: '/settings',
        icon: Settings,
        hint: 'Scheduling rules and database status',
      },
    ],
  },
];

export function AppShell({ children }: { children: React.ReactNode }) {
  const pathname = usePathname();
  const [mobileOpen, setMobileOpen] = React.useState(false);
  const [openConflictsCount, setOpenConflictsCount] = React.useState<number>(0);
  const [dbMode, setDbMode] = React.useState<'mongodb' | 'local' | null>(null);
  const [authConfigured, setAuthConfigured] = React.useState(true);
  const [authenticated, setAuthenticated] = React.useState(false);
  const [managerName, setManagerName] = React.useState<string | null>(null);
  const [authDialogOpen, setAuthDialogOpen] = React.useState(false);
  const [accessKeyInput, setAccessKeyInput] = React.useState('');
  const [managerNameInput, setManagerNameInput] = React.useState('Operations Manager');
  const [authError, setAuthError] = React.useState<string | null>(null);
  const [authBusy, setAuthBusy] = React.useState(false);

  const loadHeaderStatus = React.useCallback(async (signal?: { active: boolean }) => {
    try {
      const [healthRes, sessionRes] = await Promise.all([
        fetch('/api/health', { cache: 'no-store' }),
        fetch('/api/auth/session', { cache: 'no-store' }),
      ]);
      if (signal && !signal.active) return;
      if (healthRes.ok) {
        const health = await healthRes.json();
        setOpenConflictsCount(health.openCriticalConflicts ?? 0);
        setDbMode(health.mode ?? null);
      }
      if (sessionRes.ok) {
        const session = await sessionRes.json();
        setAuthConfigured(Boolean(session.authConfigured));
        setAuthenticated(Boolean(session.authenticated));
        setManagerName(session.managerName ?? null);
      }
    } catch {
      // Keep previous status if transient fetch fails
    }
  }, []);

  React.useEffect(() => {
    const tracker = { active: true };
    void loadHeaderStatus(tracker);
    return () => {
      tracker.active = false;
    };
  }, [pathname, loadHeaderStatus]);

  const handleManagerSignIn = async (e: React.FormEvent) => {
    e.preventDefault();
    setAuthBusy(true);
    setAuthError(null);
    try {
      const res = await fetch('/api/auth/login', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          accessKey: accessKeyInput,
          managerName: managerNameInput,
        }),
      });
      const json = await res.json();
      if (!res.ok) throw new Error(json.error || 'Sign in failed');
      setAuthenticated(true);
      setManagerName(json.managerName ?? 'Operations Manager');
      setAccessKeyInput('');
      setAuthDialogOpen(false);
    } catch (err) {
      setAuthError(err instanceof Error ? err.message : 'Sign in failed');
    } finally {
      setAuthBusy(false);
    }
  };

  const handleManagerSignOut = async () => {
    setAuthBusy(true);
    try {
      await fetch('/api/auth/logout', { method: 'POST' });
      setAuthenticated(false);
      setManagerName(null);
    } finally {
      setAuthBusy(false);
    }
  };

  const SidebarContent = (
    <div className="flex h-full flex-col bg-white border-r border-slate-200">
      <div className="flex h-15 shrink-0 items-center gap-2.5 border-b border-slate-200 px-5">
        <div className="flex h-8 w-8 items-center justify-center rounded-md bg-indigo-600 text-white">
          <GitBranch className="h-4 w-4" />
        </div>
        <div className="flex flex-col">
          <span className="text-sm font-bold tracking-tight text-slate-900">RosterFlow</span>
          <span className="text-[11px] text-slate-500">Workforce Roster</span>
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
                      'flex items-center justify-between rounded-md px-3 py-1.5 text-sm font-medium transition-colors',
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
                        title={`${openConflictsCount} critical conflict(s)`}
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

      <div className="shrink-0 space-y-2 border-t border-slate-200 p-3.5">
        <div className="rounded-md border border-slate-200 bg-slate-50 px-3 py-2 text-xs text-slate-600">
          {authenticated ? (
            <div className="flex items-center justify-between gap-2">
              <span className="flex items-center gap-1.5 truncate font-medium text-emerald-700">
                <ShieldCheck className="h-3.5 w-3.5 shrink-0" />
                <span className="truncate">{managerName ?? 'Operations Manager'}</span>
              </span>
              <button
                type="button"
                onClick={handleManagerSignOut}
                disabled={authBusy}
                title="Sign out of manager session"
                className="inline-flex items-center gap-1 rounded px-1.5 py-0.5 text-[11px] font-medium text-slate-600 hover:bg-slate-200 cursor-pointer"
              >
                <LogOut className="h-3 w-3" />
                Out
              </button>
            </div>
          ) : (
            <button
              type="button"
              onClick={() => {
                setAuthError(null);
                setAuthDialogOpen(true);
              }}
              className="flex w-full items-center justify-between gap-2 text-left text-slate-700 hover:text-indigo-700 cursor-pointer"
            >
              <span className="flex items-center gap-1.5 truncate font-medium">
                <Lock className="h-3.5 w-3.5 shrink-0 text-amber-600" />
                <span>Manager Sign In</span>
              </span>
              <span className="text-[11px] text-indigo-600">Read-only</span>
            </button>
          )}
        </div>
        <div className="flex items-center gap-2 rounded-md border border-slate-200 bg-slate-50 px-3 py-2 text-xs text-slate-600">
          <Database className="h-3.5 w-3.5 shrink-0 text-slate-500" />
          <span className="truncate">
            Storage:{' '}
            <strong className="font-medium text-slate-800">
              {dbMode === 'mongodb' ? 'MongoDB Atlas/URI' : 'Local Persistent Store'}
            </strong>
          </span>
        </div>
      </div>
    </div>
  );

  return (
    <div className="flex min-h-screen bg-slate-50 text-slate-900">
      <aside className="hidden w-64 shrink-0 lg:block sticky top-0 h-screen">
        {SidebarContent}
      </aside>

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

      <div className="flex flex-1 flex-col min-w-0">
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

      <Dialog
        open={authDialogOpen}
        onOpenChange={(o) => {
          if (!o) {
            setAuthDialogOpen(false);
            setAuthError(null);
          }
        }}
      >
        <DialogContent className="max-w-md">
          <DialogHeader>
            <DialogTitle>Operations Manager Sign In</DialogTitle>
            <DialogDescription>
              Read views are visible without sign-in. Enter the server Manager Access Key (`MANAGER_ACCESS_KEY`) to create, edit, repair, or publish schedules.
            </DialogDescription>
          </DialogHeader>
          {!authConfigured && (
            <StatusNotice
              kind="error"
              message="MANAGER_ACCESS_KEY is not configured on the server yet. Write APIs remain locked (503) until configured."
            />
          )}
          {authError && (
            <StatusNotice
              kind="error"
              message={authError}
              onDismiss={() => setAuthError(null)}
            />
          )}
          <form onSubmit={handleManagerSignIn} className="space-y-3">
            <div>
              <label className="mb-1 block text-xs font-medium text-slate-700">
                Manager Name
              </label>
              <Input
                value={managerNameInput}
                onChange={(e) => setManagerNameInput(e.target.value)}
                placeholder="Operations Manager"
              />
            </div>
            <div>
              <label className="mb-1 block text-xs font-medium text-slate-700">
                Manager Access Key
              </label>
              <Input
                type="password"
                required
                value={accessKeyInput}
                onChange={(e) => setAccessKeyInput(e.target.value)}
                placeholder="Enter server MANAGER_ACCESS_KEY"
              />
            </div>
            <DialogFooter>
              <Button
                type="button"
                variant="outline"
                onClick={() => setAuthDialogOpen(false)}
              >
                Cancel
              </Button>
              <Button type="submit" disabled={authBusy || !authConfigured}>
                {authBusy ? 'Signing in...' : 'Sign In'}
              </Button>
            </DialogFooter>
          </form>
        </DialogContent>
      </Dialog>
    </div>
  );
}
