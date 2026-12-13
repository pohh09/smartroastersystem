# RosterFlow — Smart Workforce & D2C Operations Roster Management System

**RosterFlow** is a full-stack workforce scheduling, constraint-validation, and conflict-resolution platform built for D2C operations teams managing 30+ employees across multiple client brands, operational processes, and pods.

Unlike generic calendar tools, RosterFlow treats rostering as a **deterministic constraint-satisfaction problem** with automated conflict detection, single-resource vs. multi-resource risk analysis, and guided change management.

---

## Key Capabilities

- **Workforce & Org Structure**: 4 operational pods with dedicated pod leads, 32 employees with process skills, shift preferences, weekly-off preferences, and dynamic availability windows.
- **Brand & Process Rules Engine**: Supports single-resource (~80%) and multi-resource (~20%) D2C brands, dynamic process creation (CS, ACC, Retention, NDR, Custom), and three independent operating calendars per process:
  - `365_DAYS` (including Sundays and public holidays)
  - `PUBLIC_HOLIDAYS_OFF` (daily except public holidays)
  - `SUNDAYS_AND_HOLIDAYS_OFF` (no Sunday or public holiday operations)
  - Day-of-week minimum staffing overrides & exclusive-shift constraints.
- **Deterministic Monthly Roster Generator**: Pure TypeScript scheduling engine decoupled from UI and database layers (`lib/scheduling/`). Enforces mandatory coverage, approved leaves, comp-offs, public holidays, shift compatibility, daily brand capacity, and soft weekly-off preferences.
- **Conflict Center & Backup Resource Finder**: Detects uncovered processes, insufficient staffing, double-bookings, approved leave conflicts, unavailability clashes, multi-brand ripple impacts, and weekly-off overrides. Ranks eligible backup resources and revalidates all affected brands on reassignment.
- **5 Roster Views + Manual Editing**: Company-wide, Pod-wise, Brand-wise, Process-wise, and Employee-wise (Calendar + Table) views with cell-level manual overrides and instant constraint revalidation.
- **Live Change Management Simulator**: One-click demonstration of sudden unavailability on a single-resource brand (*Aurelia Skincare*) vs. a multi-employee brand (*Veloce Athletics*).
- **Reports & Exports**: Monthly Roster, Brand Coverage, Process Staffing, Employee Attendance, and Conflict Reports with Excel-ready UTF-8 CSV downloads.

---

## Architecture & Technology Choices

- **Framework**: Next.js 15 (App Router) + React 19 + TypeScript (strict mode)
- **UI & Styling**: Tailwind CSS v4, Radix UI primitives (`Dialog`, `Tabs`, `Slot`), Lucide Icons, Recharts analytics
- **Validation**: Zod schemas shared across API boundaries (`lib/domain/schemas.ts`)
- **Database**: MongoDB with Mongoose (`lib/db/models/index.ts`) + Vercel-ready cached connection (`lib/db/mongoose.ts`). When `MONGODB_URI` is not set, RosterFlow falls back cleanly to a persistent local JSON/in-memory store (`lib/db/repository.ts`) seeded automatically with the 32-employee / 15-brand / 4-pod dataset (`lib/db/seedData.ts`).
- **Scheduling Engine**: Standalone pure TypeScript module (`lib/scheduling/calendar.ts`, `engine.ts`, `validator.ts`, `reconcile.ts`, `backup.ts`) tested independently with Vitest.

```text
app/
  page.tsx                # Live Dashboard (KPIs, Recharts charts, alerts)
  employees/              # Employee CRUD, availability, weekly-off prefs
  brands/                 # D2C Brand CRUD & staffing model classification
  processes/              # Dynamic process & WorkingRule editor
  pods/                   # Operational pods & pod lead management
  assignments/            # Employee-to-brand-process mapping & tier/shift editing
  leaves/                 # Leave approvals, comp-offs & public holidays
  roster/                 # Monthly Roster Generator, 5 views (with pod deep-links) & cell editor
  conflicts/              # Conflict Center, Backup Finder & Change Simulator
  reports/                # 5 operational reports + CSV exports
  settings/               # Engine policies & seed dataset reset
  api/                    # REST API routes with Zod validation & auto-revalidation
lib/
  domain/                 # Domain TypeScript types & Zod schemas
  db/                     # Mongoose schemas, connection pool, repository & seed data
  scheduling/             # Pure deterministic scheduling, validation & backup logic
```

---

## Environment Variables & Setup

### 1. Environment Configuration
Copy `.env.example` to `.env.local` (or `.env` for custom setups):

```bash
cp .env.example .env.local
```

Set `MONGODB_URI` to your MongoDB Atlas or local MongoDB connection string, `MONGODB_DB_NAME` (recommended: `rosterflow-demo` on Vercel so deployed demo traffic stays isolated from local/test data), and optionally `ADMIN_SEED_SECRET` (leave empty to keep `POST /api/seed` disabled):

```env
MONGODB_URI=mongodb+srv://<username>:<password>@<cluster>.mongodb.net/?retryWrites=true&w=majority
MONGODB_DB_NAME=rosterflow-demo
ADMIN_SEED_SECRET=
```

> **Note:** When `MONGODB_URI` is omitted locally, RosterFlow runs in Local Persistent Store mode (`.data/rosterflow-db.json`). On Vercel (`VERCEL=1`), `mongoose.ts` automatically routes to `rosterflow-demo` unless a separate non-`test` `MONGODB_DB_NAME` is specified, guaranteeing deployed demos never overwrite local/test databases.

### 2. Local Development

```bash
npm install
npm run dev
```

Open [http://localhost:3000](http://localhost:3000). On first request against an empty database (`employees` count `0`), RosterFlow safely auto-seeds 32 employees, 15 brands, 4 pods, public holidays, leave requests, and a generated December 2026 roster without overwriting existing data. Manual database resets via **Settings** or `POST /api/seed` are disabled unless `ADMIN_SEED_SECRET` is configured and sent via `x-admin-seed-secret` or `Authorization: Bearer`.

### 3. Verification Commands

```bash
npm test          # Run automated scheduling, reconciliation, DB & seed-auth tests (Vitest)
npm run typecheck # Run TypeScript strict compiler checks
npm run lint      # Run ESLint
npm run build     # Production Next.js build with Turbopack (Vercel-ready)
```

### 4. Vercel Deployment Notes

- **Environment Variables**: Add `MONGODB_URI` and `MONGODB_DB_NAME=rosterflow-demo` in Vercel Project Settings (**Environment Variables**) for Production/Preview. Leave `ADMIN_SEED_SECRET` unset in public demos (or set a strong random server-only secret to restrict `POST /api/seed` to administrators). Do not commit `.env.local`.
- **Database Isolation**: Vercel deployments automatically target `rosterflow-demo` rather than `test` so existing development/local data stays untouched.
- **MongoDB Atlas Network Access**: Because Vercel serverless functions use dynamic outbound IPs, allow `0.0.0.0/0` (or Vercel egress IPs) in MongoDB Atlas **Network Access**.
- **Safe Initialization**: `ensureSeeded()` only inserts the sample dataset when the target MongoDB `employees` collection is empty, preserving existing records across redeploys.
- **Node.js Runtime**: Use Node.js `20.x` or `22.x` in Vercel Project Settings (`npm run build` runs `next build --turbopack`).

---

## Scheduling Algorithm Overview

1. **Daily Context & Hard Unavailability**: For each date in the selected month, the engine evaluates public holidays, `APPROVED` leaves/comp-offs, joining dates, and employee unavailability windows. Employees marked unavailable or on approved leave are strictly excluded from working allocations.
2. **Operating Calendar & Demand Calculation**: Every active process evaluates `isOperatingDay(date, operatingPattern, publicHolidays)` and resolves `getRequiredStaffingForDate(date, rule, publicHolidays)` (respecting day-of-week staffing overrides).
3. **Most-Constrained-First Allocation**: Operating processes on a given day are sorted by slack (`eligibleEmployees.length - requiredStaffing`), prioritizing single-resource brands and tightly staffed processes before flexible pools.
4. **Candidate Scoring & Shift Compatibility**: Eligible employees are filtered for shift clashes (`MORNING` vs. `EVENING`), `maxDailyBrands` capacity, and exclusive-shift rules, then ranked by allocation tier (`PRIMARY` > `SECONDARY` > `BACKUP`), same-brand cohesion, soft weekly-off preference penalty (`-600`), consecutive-day streak, and monthly workload balance.
5. **Independent Validation & Reconciliation Pass**: `validateRoster()` inspects the complete schedule (generated or manually edited) and outputs structured `CRITICAL` and `WARNING` conflicts plus coverage metrics. Rosters with open `CRITICAL` conflicts are marked `CONFLICTED` and blocked from publishing. When employees are added or modified afterward, `reconcileRostersAfterEmployeeMutation()` backfills missing days in unpublished rosters as `UNASSIGNED` (or approved leave/comp-off/unavailable) without auto-assigning work or touching published rosters.

---

## Assessment Questions (Tell Us How You Think)

### 1. How did you model employees, brands, processes, pods, and their relationships?
Entities are normalized into separate MongoDB/Mongoose collections rather than a single monolithic document:
- **Pods** group **Brands** and **Employees** and reference one `leadEmployeeId`.
- **Brands** capture client-level metadata (`resourceType`: `SINGLE_RESOURCE` vs. `MULTI_RESOURCE`, default calendar).
- **Processes** belong to a `brandId` (`CS`, `ACC`, `RETENTION`, `NDR`, or `CUSTOM`) and pair 1:1 with a **WorkingRule** defining that process's specific operating pattern, minimum daily staffing, day-of-week overrides, and shift type. This allows one brand to run CS `365_DAYS` while running NDR `SUNDAYS_AND_HOLIDAYS_OFF`.
- **Assignments** serve as the many-to-many join model linking `(employeeId, brandId, processId)` with an allocation tier (`PRIMARY`, `SECONDARY`, `BACKUP`) and effective date range.
- **Rosters** aggregate monthly metadata and audit logs, while **RosterEntries** store per-employee-per-day schedules and **Conflicts** store actionable validation diagnostics.

### 2. How does your system generate a roster and determine whether it satisfies the required constraints?
Generation (`generateMonthlyRoster`) and validation (`validateRoster`) are intentionally separated. During generation, hard constraints (approved leaves, unavailability windows, operating calendars, shift incompatibilities, `maxDailyBrands`) strictly filter candidates, while soft constraints (weekly-off preferences, consecutive working day limits) act as scoring penalties—ensuring mandatory client coverage overrides a preferred weekly off when no relief exists. Afterward, `validateRoster` independently audits every day and every active process against required staffing, leave records, availability, shift overlaps, and multi-brand impacts. Only when open `CRITICAL` conflicts equal `0` does the roster transition to `VALIDATED` and allow publishing.

### 3. How did you handle the difference between single-resource brands and brands with multiple employees?
Single-resource brands (~80% of the portfolio) have one `PRIMARY` employee covering all processes for that brand; their allocations exhibit high same-brand cohesion (one employee handles CS + ACC + NDR in the same `GENERAL` shift without triggering a double-booking error). Multi-resource brands (~20%) have 2–3+ employees either split across processes or sharing a process (e.g., CS requiring 2 daily staff or 365-day rotation), allowing the scheduler to stagger weekly offs across employees while maintaining 100% daily coverage.

### 4. What happens when an employee manages all processes for a brand but is unavailable on a required working day?
Because approved leaves and unavailability are hard constraints, the scheduler refuses to schedule the unavailable employee. When no secondary/relief resource is assigned to that brand's processes, `validateRoster` immediately emits `NO_AVAILABLE_EMPLOYEE` (`CRITICAL`) conflicts for every impacted process (and `MULTI_BRAND_IMPACT` if that employee covers multiple brands). The roster is marked `CONFLICTED`, publishing is blocked, and the Conflict Center surfaces a **Find Backup Resource** workflow that ranks eligible cross-pod specialists and agents with matching skills and open capacity.

### 5. How does your system handle conflicting requirements or insufficient staffing?
RosterFlow never silently drops requirements or marks a broken schedule as valid. Constraints are explicitly tiered:
- **Hard/Mandatory constraints** (approved leave, unavailability, shift clashes, minimum process staffing) produce `CRITICAL` conflicts and block publication.
- **Soft/Preference constraints** (preferred weekly-off day overridden to meet client SLA, or exceeding `maxConsecutiveWorkingDays`) produce `WARNING` conflicts so managers can grant a comp-off or arrange relief without blocking operations.
If a brand requires more staff than exist in the eligible pool (an impossible scenario), the engine schedules available staff and creates `INSUFFICIENT_STAFFING` or `NO_AVAILABLE_EMPLOYEE` diagnostics detailing the exact shortfall and root cause.

### 6. Which parts of the process did you automate, and which did you leave under human control? Why?
- **Automated**: Monthly roster synthesis, calendar/holiday rule evaluation, leave-blocking, workload balancing, constraint validation, ripple-effect revalidation after any edit, and backup candidate ranking.
- **Human-controlled**: Leave request approvals/rejections, overriding/assigning a specific backup employee during a coverage crisis, manual cell overrides, resolving soft warnings, and final roster publication. Operational exceptions often involve client relationship context and employee goodwill (e.g., asking someone on weekly off to swap for a comp-off) that should remain an accountable manager decision rather than silent automation.

### 7. If the company doubled its team and brand count, what would you change about your solution?
1. **Incremental / Partitioned Revalidation**: Currently `revalidateAllRostersInSnapshot` revalidates all days for the month on every mutation; at 2×–10× scale, I would partition revalidation by `(affectedDate, affectedPodId)` and run heavy generation in a background job queue (e.g., BullMQ / Inngest).
2. **Granular MongoDB Mutations**: Replace full-snapshot syncs in the MongoDB adapter with targeted `bulkWrite` / `updateOne` queries indexed by `{ rosterId, date, employeeId }` and `{ rosterId, brandId }`.
3. **Constraint Solver Optimization**: Upgrade greedy most-constrained-first allocation to an ILP/CP-SAT or min-cost max-flow solver for global monthly fairness across larger multi-brand pools.

### 8. If you had one additional week to work on this, what would you improve first?
1. **Role-Based Authentication & Pod Lead Approvals**: Add NextAuth/Clerk roles so Pod Leads can propose and approve pod rosters before Operations Managers publish the company-wide master roster.
2. **Automated Comp-Off Ledger & Swap Requests**: Automatically credit comp-off balances when an employee covers a holiday or preferred weekly off, and support peer shift-swap workflows.
3. **Real-Time Notifications & What-If Diffing**: Add Slack/email alerts when a published roster changes and a side-by-side diff view comparing two generated roster versions before committing.

---

## Known Limitations

- Roster edits currently apply at day-level granularity (`GENERAL`, `MORNING`, `EVENING` shift slots) rather than hour-by-hour intra-day intervals.
- Destructive seed reset (`POST /api/seed` & Settings Reset) is admin-secret protected and disabled by default when `ADMIN_SEED_SECRET` is unset, while normal operational CRUD and roster workflows remain open without user login so assessment reviewers can evaluate all 11 modules immediately (multi-tenant/enterprise deployments should add full session/RBAC authentication).
