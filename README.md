# RosterFlow — Smart Roster Management System

**RosterFlow** is a full-stack workforce scheduling, validation, and conflict-management web application built for D2C operations teams managing 30+ employees across multiple brands, processes, and operational pods.

Built for the **DataStraw Tech Internship Assessment**, RosterFlow helps operations managers generate monthly rosters, enforce brand-specific working calendars, detect staffing conflicts, handle mid-month changes, and approve validated schedules for publication.

- **Live Application:** [https://smartroastersystem.vercel.app](https://smartroastersystem.vercel.app)
- **GitHub Repository:** [https://github.com/pohh09/smartroastersystem](https://github.com/pohh09/smartroastersystem)

---

## Table of Contents

- [A. Project Overview](#a-project-overview)
- [B. Key Features](#b-key-features)
- [C. Technology Stack](#c-technology-stack)
- [D. System Architecture](#d-system-architecture)
- [E. Scheduling Logic](#e-scheduling-logic)
- [F. Business Rules and Assumptions](#f-business-rules-and-assumptions)
- [G. Database Design](#g-database-design)
- [H. Application Modules](#h-application-modules)
- [I. Sample Dataset](#i-sample-dataset)
- [J. Installation and Local Setup](#j-installation-and-local-setup)
- [K. Environment Variables](#k-environment-variables)
- [L. API Documentation](#l-api-documentation)
- [M. Testing and Verification](#m-testing-and-verification)
- [N. Deployment](#n-deployment)
- [O. Security and Limitations](#o-security-and-limitations)
- [P. Assessment Requirement Mapping & Architecture Q&A](#p-assessment-requirement-mapping--architecture-qa)
- [Q. Future Improvements](#q-future-improvements)

---

## A. Project Overview

### The Business Problem

Operations agencies supporting multiple D2C brands work with uneven team structures and strict client expectations:

- Around **80% of brands** rely on a **single dedicated employee** to cover all processes for that brand—such as Customer Support (`CS`), Abandoned Cart Conversion (`ACC`), Retention, and Non-Delivery Report (`NDR`) handling.
- The remaining **~20% of brands** have **2–3+ employees** splitting processes or sharing busy queues.
- Different processes under the **same brand** often follow different schedules. For example, Customer Support may run 365 days a year while NDR rests on Sundays and public holidays.

Planning these schedules manually in spreadsheets easily breaks down. Giving one person a day off or approving a leave can accidentally leave an entire brand uncovered or cause gaps across multiple brands at once.

### The RosterFlow Solution

RosterFlow brings employee profiles, brands, processes, pods, assignments, leaves, holidays, and working rules into one place and solves scheduling in clear steps:

1. **Generate schedules using deterministic rules:** Given the same inputs and rules, RosterFlow always produces the same schedule—respecting hard constraints first and soft preferences when staffing allows.
2. **Validate before publishing:** An independent validator checks both generated schedules and manual edits for conflicts and blocks publishing if any critical staffing issue remains unresolved.
3. **Support mid-month changes:** When leaves, availability windows, assignments, or employees change after a roster is created, unpublished rosters automatically revalidate so managers immediately see the impact and can look up eligible backup employees.

---

## B. Key Features

- **Employee Management:** Add, edit, filter, search, and soft-deactivate employees (`AGENT`, `SENIOR_AGENT`, `POD_LEAD`, `SPECIALIST`), track skills, preferred shifts (`GENERAL`, `MORNING`, `EVENING`), max daily brand limits, soft weekly-off preferences, unavailability windows, and comp-off balances.
- **Brand Management:** Create and manage brands marked as `SINGLE_RESOURCE` (dedicated operator) or `MULTI_RESOURCE` (shared team), assign pod ownership, and set default operating calendars.
- **Process & Working Rules Engine:** Supports Customer Support (`CS`), Abandoned Cart Conversion (`ACC`), Retention (`RETENTION`), Non-Delivery Report (`NDR`), and dynamically created `CUSTOM` processes. Each process defines its own operating calendar (`365_DAYS`, `PUBLIC_HOLIDAYS_OFF`, `SUNDAYS_AND_HOLIDAYS_OFF`), minimum daily staffing, optional day-of-week overrides, shift type, and exclusive-shift flag.
- **Pods & Team Leads:** Manage operational pods with one Pod Lead per pod, view team membership and managed brands, track pod-level coverage percentage, and jump directly to Pod-Wise roster schedules.
- **Assignments & Responsibility Tiers:** Link employees to specific brands and processes with `PRIMARY`, `SECONDARY`, and `BACKUP` tiers, shift assignments, and active date ranges.
- **Leaves, Comp-Offs & Public Holidays:** Manage Planned, Sick, Emergency, and Comp-Off leave requests (`PENDING`, `APPROVED`, `REJECTED`) alongside regional public holidays. Changes to approved leaves or holidays automatically trigger roster revalidation.
- **Monthly Roster Generator:** Select any month and year to generate a full-team roster, with an option to preserve existing manual cell edits (`preserveManualEdits`).
- **Five Roster Views & Manual Cell Editing:**
  1. **Company-Wide View** — All active employees across every pod.
  2. **Pod-Wise View** — Employees and schedules filtered by operational pod (supports direct URL links such as `/roster?view=pod&podId=pod-alpha`).
  3. **Brand-Wise View** — Daily filled vs. required staffing grid per brand and process.
  4. **Process-Wise View** — Total monthly slots filled vs. required by process.
  5. **Employee-Wise View** — Individual schedule shown in both Calendar and Table formats.
  Includes manual day-level editing (`PATCH`) followed by immediate revalidation, plus strict publish gating (`CONFLICTED` / `VALIDATED` / `PUBLISHED`).
- **Conflict Center & Backup Resource Finder:** Lists all detected issues sorted with `CRITICAL` conflicts before `WARNING` conflicts, filters by severity or status, shows plain-English causes and suggested actions, links directly to affected roster views, finds and assigns eligible backup candidates, and includes a Dec 17 **Change Management Simulator** comparing single-resource gaps against multi-resource resilience.
- **Reports & CSV Exports:** View Brand Coverage, Process Staffing, Employee Attendance Summary (separating `WORKING`, `WEEKLY_OFF`, `PUBLIC_HOLIDAY`, `LEAVE`/`COMP_OFF`, `UNAVAILABLE`, and `UNASSIGNED` reserve days), and Conflict logs, with five Excel-ready UTF-8 BOM CSV downloads.
- **Dashboard & Settings:** Shows live workforce and roster KPIs, a 7-step setup/workflow tracker, Pod workforce and Brand coverage charts, scheduling policy settings (`maxConsecutiveWorkingDays`, preference/alert toggles), storage status, and locked admin-only seed governance.

---

## C. Technology Stack

Verified directly from [package.json](package.json):

| Category | Technology | Version in `package.json` | Purpose |
| :--- | :--- | :--- | :--- |
| **Framework** | Next.js (App Router, Turbopack) | `15.5.29` | Full-stack React pages and REST API routes |
| **UI Library** | React / React DOM | `19.1.0` | Interactive client pages and state |
| **Language** | TypeScript | `^5` | Static type checking across UI, API, domain, and scheduler |
| **Styling & UI** | Tailwind CSS, Radix UI (`Dialog`, `Slot`, `Tabs`), `lucide-react` | `^4` / `^1.x` / `^1.91.0` | Clean responsive interface, modals, tabs, and icons |
| **Charts** | Recharts | `^3.11.3` | Dashboard pod distribution and brand coverage charts |
| **Database** | MongoDB Atlas + Mongoose | `^9.13.4` | Persistent storage across 12 collections |
| **Validation** | Zod | `^4.6.7` | Request payload validation in API routes |
| **Testing** | Vitest | `^4.1.12` | Unit tests for scheduling, reconciliation, DB config, and auth |
| **Linting** | ESLint + `eslint-config-next` | `^9` / `15.5.29` | Code quality and Next.js lint checks |
| **Browser Verification** | `playwright-core` (external script harness) | *(external to `package.json`)* | Headless desktop (`1440×900`) and mobile (`390×844`) UI checks |

---

## D. System Architecture

RosterFlow separates the codebase into four clear layers so business scheduling logic does not depend on React components or database code:

1. **Frontend (`app/` and `components/`):** Next.js App Router pages for the 11 operational modules, shared sidebar navigation (`AppShell`), reusable form/table/dialog components, and the `useRosterSnapshot` hook that fetches state from `/api/snapshot`.
2. **API Routes (`app/api/`):** `26` REST route files (`40` HTTP handler functions across `GET`, `POST`, `PATCH`, `DELETE`). Every mutating route validates input with Zod (`lib/domain/schemas.ts`), updates data via the repository layer, and calls `revalidateAllRostersInSnapshot`.
3. **Scheduling Engine (`lib/scheduling/`):** Plain TypeScript modules (`calendar.ts`, `engine.ts`, `validator.ts`, `reconcile.ts`, `backup.ts`) with no UI or MongoDB dependencies. Because these functions take plain arrays/objects and return plain results, they are easy to read and unit test directly with Vitest.
4. **Database & Repository Layer (`lib/db/`):** `12` Mongoose schemas/models (`models/index.ts`), serverless-safe connection pooling (`mongoose.ts`), initial seed data (`seedData.ts`), roster auto-revalidation (`revalidate.ts`), and `repository.ts`, which supports MongoDB Atlas when `MONGODB_URI` is set and falls back to `.data/rosterflow-db.json` locally when `MONGODB_URI` is blank.

```text
app/
  page.tsx                    # Dashboard, KPIs, charts, and 7-step workflow guide
  employees/                  # Employee profiles, skills, off preferences, availability
  brands/                     # Brand catalog and single- vs. multi-resource staffing status
  processes/                  # Per-process working calendars and minimum daily staffing
  pods/                       # Operational pods, Pod Leads, and pod coverage cards
  assignments/                # Employee-to-brand-process links, tiers, shifts, dates
  leaves/                     # Leave approvals, comp-offs, and public holiday management
  roster/                     # Monthly Roster generator, 5 views, and manual cell editor
  conflicts/                  # Conflict Center, Backup Finder, and Dec 17 simulator
  reports/                    # Coverage/attendance/conflict tables and CSV exports
  settings/                   # Constraint rules, active storage info, seed status
  api/                        # 26 route files (40 HTTP handlers)
components/
  layout/                     # AppShell navigation, PageHeader
  ui/                         # Reusable UI components (Dialog, Tabs, Table, InfoTip, etc.)
lib/
  api/                        # JSON response helpers & ADMIN_SEED_SECRET verification
  domain/                     # TypeScript interfaces & Zod validation schemas
  db/                         # Mongoose models, connection helper, repository, seed, revalidate
  scheduling/                 # Calendar, engine, validator, reconcile, backup finder
  hooks/                      # useRosterSnapshot hook
```

### Request and Scheduling Flow

```mermaid
flowchart LR
  UI["Frontend UI (11 Modules)"] -->|"JSON Requests"| API["Next.js API Routes (26 route files)"]
  API -->|"Validate Inputs"| ZOD["Zod Schemas (lib/domain/schemas.ts)"]
  API -->|"POST /api/seed only"| AUTH["Admin Secret Check (lib/api/adminAuth.ts)"]
  API -->|"Generate / Validate / Backup"| ENG["Scheduling Engine (lib/scheduling/*)"]
  API -->|"Load / Save Workspace"| REPO["Repository Layer (lib/db/repository.ts)"]
  ENG --> REPO
  REPO -->|"MONGODB_URI configured"| MONGO["MongoDB Atlas (12 Collections)"]
  REPO -->|"MONGODB_URI empty locally"| JSONDB["Local JSON File (.data/rosterflow-db.json)"]
```

---

## E. Scheduling Logic

RosterFlow uses **deterministic rule-based scheduling** (`lib/scheduling/engine.ts`). *Deterministic* means that given the exact same employees, brands, processes, assignments, leaves, holidays, and rules, the engine always produces the exact same roster without random choices or AI black-box behavior.

The system also strictly separates two kinds of rules:
- **Hard constraints** are rules the scheduler must never break—such as approved leaves, employee unavailability dates, incompatible shift combinations (`MORNING` + `EVENING`), maximum daily brand limits, exclusive-shift flags, and brand operating calendars.
- **Soft preferences** are goals the scheduler tries to respect when backup coverage exists—such as an employee's preferred weekly-off day or maximum consecutive working days. If client coverage requires it, a soft preference can be overridden, and the validator raises an advisory `WARNING` so the manager sees why.

### 1. How Monthly Roster Generation Works (`generateMonthlyRoster`)

For every calendar date in the selected month, processing active employees sorted by `employeeCode`:

1. **Read the month and active employees:** Collects all calendar days in the selected month/year and filters out `INACTIVE` employees.
2. **Exclude unavailable and on-leave employees (and lock manual edits if requested):**
   - If `preserveManualEdits` is enabled and a date already has a manual edit (`isManualEdit: true`), that entry is kept locked.
   - Employees with an `APPROVED` leave or comp-off on that date are set to `LEAVE` or `COMP_OFF` and excluded from working shifts.
   - Employees who have not joined yet (`date < joiningDate`), are toggled unavailable, or fall inside an unavailability date range are set to `UNAVAILABLE`.
3. **Determine which processes need staffing on that date:** Using `getRequiredStaffingForDate()` in [calendar.ts](lib/scheduling/calendar.ts), each active process checks its own `WorkingRule`:
   - Returns `0` required staff if the date is a public holiday or Sunday that the process's calendar marks as closed.
   - Otherwise uses weekday-specific staffing (`daySpecificStaffing`) if configured, or `minDailyStaffing`.
4. **Prioritize tightest processes first:** Active demand for that day is sorted by fewest eligible employees relative to required headcount, placing `SINGLE_RESOURCE` brands ahead of `MULTI_RESOURCE` brands (and breaking ties by `processCode`). This prevents flexible multi-employee teams from pulling shared specialists away from single-operator brands.
5. **Filter eligible candidates for each process:** Active assignments within `[effectiveFrom, effectiveTo]` are filtered to exclude anyone already allocated to that exact process that day, anyone who would get an incompatible `MORNING` + `EVENING` shift clash, anyone already at their `maxDailyBrands` limit, or anyone mixing two conflicting `exclusiveShift` brands.
6. **Rank suitable candidates fairly:** Remaining eligible employees are ranked deterministically using a straightforward priority order:
   - **Assignment tier first:** `PRIMARY` employees are preferred ahead of `SECONDARY`, and `BACKUP` is used last.
   - **Same-brand grouping:** Employees already assigned to another process of the *same* brand on that date are preferred so one dedicated operator naturally covers all processes for their single-resource brand.
   - **Weekly-off preference:** Employees whose preferred weekly-off matches that weekday are strongly deprioritized so they get their rest day whenever another eligible employee can cover.
   - **Workload and fatigue balance:** Employees who have worked fewer days so far in the month, or who have not exceeded `maxConsecutiveWorkingDays`, rank ahead of heavily scheduled teammates.
7. **Record daily statuses for unallocated employees (`resolveUnallocatedDayStatus`):** Employees with no shifts on that date are assigned a clear non-working status in precedence order: `LEAVE` / `COMP_OFF` → `UNAVAILABLE` → `PUBLIC_HOLIDAY` (only if *all* of their assigned processes are closed for that holiday; if an employee covers a 365-day brand, one holiday-closed brand does not block them from working the 365-day brand) → `WEEKLY_OFF` (preferred off day or rotational rest for assigned staff) → `UNASSIGNED` (available staff with no shift, counted separately from working days and weekly offs).
8. **Run independent validation and report conflicts:** After building all daily entries, the engine runs `validateRoster()` to calculate monthly coverage metrics and emit any `CRITICAL` or `WARNING` conflicts.

### 2. Independent Validation & Conflict Detection (`validateRoster`)

Validation runs as a separate step (`lib/scheduling/validator.ts`) so generated rosters, manual cell edits, and master-data changes are all checked by the same rules:

- **Critical Conflicts (`CRITICAL`, blocks publishing):**
  - `LEAVE_CONFLICT` — Employee is marked `WORKING` despite having approved leave/comp-off on that date.
  - `AVAILABILITY_CONFLICT` — Employee is marked `WORKING` despite being inactive, before joining date, or inside an unavailability window.
  - `DOUBLE_BOOKING` — Employee has duplicate allocations on the same brand process, conflicting `MORNING`/`EVENING` shifts, more distinct brands than `maxDailyBrands`, or conflicting `exclusiveShift` brands.
  - `NO_AVAILABLE_EMPLOYEE` — An operating process requires coverage on that date and `0` valid employees are scheduled.
  - `INSUFFICIENT_STAFFING` — Scheduled valid staff is below required headcount (`filled < required`).
  - `MULTI_BRAND_IMPACT` — An unavailable or on-leave employee serves `2` or more active brands, leaving multiple client accounts affected.
- **Warning Conflicts (`WARNING`, advisory):**
  - `WEEKLY_OFF_CONFLICT` — Raised when an employee works on their preferred weekly-off day to protect client coverage, or when consecutive working days exceed `settings.maxConsecutiveWorkingDays`.

If any open `CRITICAL` conflict exists, the roster status is `CONFLICTED` and `POST /api/rosters/[id]/publish` blocks publishing with HTTP `409`. Once all critical conflicts are resolved (and revalidated), the roster becomes `VALIDATED` and can be `PUBLISHED`.

### 3. Manual Edits, Post-Generation Changes & Backup Finder

- **Manual Edits (`PATCH /api/rosters/[id]/entries`):** Updates the employee's status or allocations for a single date, flags `isManualEdit: true`, and re-runs `revalidateAllRostersInSnapshot()` immediately.
- **Changes After Generation (`lib/db/revalidate.ts` + `lib/scheduling/reconcile.ts`):** When employees, brands, processes, assignments, leaves, holidays, or settings change:
  - Already `PUBLISHED` rosters are left untouched to preserve historical sign-off.
  - Unpublished rosters preserve all existing assignments and manual edits, backfill non-working/unassigned entries (`UNASSIGNED`, `LEAVE`, `UNAVAILABLE`, `WEEKLY_OFF`) for newly added employees without auto-assigning work, and re-run `validateRoster()`.
- **Backup Resource Finder (`findBackupCandidates` in `lib/scheduling/backup.ts`):** Checks all active employees who are not on leave/unavailable and would not hit shift or daily-brand conflicts on that date. It keeps employees who match the process skill, already hold an assignment for that brand process, hold a `SPECIALIST` or `POD_LEAD` role, or are needed for a `CUSTOM` process, and ranks them by prior brand familiarity, skill match, same operational pod, seniority, whether they are currently free that day, and lower monthly workload.

---

## F. Business Rules and Assumptions

1. **Team Size:** Built to support `30+` employees (`32` in the initial sample dataset) and dynamic additions from the UI/API without changing code.
2. **80 / 20 Brand Staffing Split:** Sample data models `12` single-resource brands (`80%`, one primary operator across that brand's processes) and `3` multi-resource brands (`20%`, multiple employees splitting or sharing processes).
3. **Operating Calendars per Process:** Operating rules are stored per `Process` (`WorkingRule`), not hardcoded per brand, so one brand can run `CS` for `365_DAYS` while keeping `NDR` on `SUNDAYS_AND_HOLIDAYS_OFF`.
4. **Supported Calendars:**
   - `365_DAYS`: Open every day, including Sundays and public holidays.
   - `PUBLIC_HOLIDAYS_OFF`: Open every day (including Sundays) except `PublicHoliday` dates.
   - `SUNDAYS_AND_HOLIDAYS_OFF`: Closed on Sundays and `PublicHoliday` dates.
5. **Supported Processes:** Initial processes are `CS`, `ACC`, `RETENTION`, and `NDR`, and administrators can create `CUSTOM` processes dynamically.
6. **Brand Demand vs. Employee Schedule:** Client operating calendars control when coverage is *needed*; employee `weeklyOffPreferences`, `availability`, and `LeaveRequest` records control when a person is *available* to work. `BACKUP` assignments indicate relief eligibility and are not counted as primary brand operators on the Brands summary.

---

## G. Database Design

RosterFlow defines **12 Mongoose models / MongoDB collections** in [lib/db/models/index.ts](lib/db/models/index.ts) with indexes on common lookup fields (`id`, `employeeId`, `brandId`, `processId`, `rosterId`, `date`) and automatic `createdAt` / `updatedAt` timestamps:

- **Core Organization:** `Pod`, `Employee`, `Brand`, `Process`, `WorkingRule`, `Assignment`
- **Calendar & Leave:** `PublicHoliday`, `LeaveRequest`
- **Scheduling & Validation Output:** `Roster`, `RosterEntry`, `Conflict`
- **Global Policy:** `AppSettings`

### Entity-Relationship Diagram

```mermaid
erDiagram
  POD ||--o{ EMPLOYEE : "groups members"
  POD ||--o{ BRAND : "owns accounts"
  EMPLOYEE o|--o{ POD : "leads (leadEmployeeId)"
  BRAND ||--o{ PROCESS : "has processes"
  PROCESS ||--|| WORKING_RULE : "governed 1:1 by"
  EMPLOYEE ||--o{ ASSIGNMENT : "allocated via"
  BRAND ||--o{ ASSIGNMENT : "target brand"
  PROCESS ||--o{ ASSIGNMENT : "target process"
  EMPLOYEE ||--o{ LEAVE_REQUEST : "submits"
  ROSTER ||--o{ ROSTER_ENTRY : "contains daily rows"
  EMPLOYEE ||--o{ ROSTER_ENTRY : "scheduled on"
  ROSTER ||--o{ CONFLICT : "flags issues"
  BRAND o|--o{ CONFLICT : "impacted brand"
  PROCESS o|--o{ CONFLICT : "impacted process"
  EMPLOYEE o|--o{ CONFLICT : "involved employee"
```

### How Persistence & Seeding Work

- **Safe Seeding (`ensureSeeded` in `lib/db/repository.ts`):** When MongoDB is configured, RosterFlow checks `EmployeeModel.countDocuments()` and inserts the sample dataset **only when the database has `0` employees**. Restarting or deploying never wipes existing MongoDB records.
- **Snapshot Repository Trade-Off:** Because rosters, conflicts, and entity changes interact across brands, `getFullSnapshot()` loads the workspace collections together and `mutateSnapshot()` persists updated collections cleanly after running `revalidateAllRostersInSnapshot()`. This keeps cross-entity validation simple and reliable for ~30–100 employees; larger datasets would benefit from per-document updates (`bulkWrite`/`updateOne`).
- **Local Fallback:** When `MONGODB_URI` is empty locally, data is stored in `.data/rosterflow-db.json` (with an in-memory fallback if the filesystem is read-only).

---

## H. Application Modules

| # | Module | Route | Purpose |
| :--- | :--- | :--- | :--- |
| 1 | **Dashboard** | `/` | Intro, 7-step setup/workflow guide, live KPIs (available staff, brands/processes, roster coverage, critical conflicts), Pod & Brand charts, and quick links to action items. |
| 2 | **Employees** | `/employees` | Search/filter employees by pod, role, and status; add/edit/deactivate staff; configure skills, soft weekly-off days, max daily brands, and unavailability windows. |
| 3 | **Brands** | `/brands` | Manage D2C brands, distinguish `Single-Resource` vs. `Multi-Resource` models, view primary/secondary/backup operators, and open brand schedules. |
| 4 | **Processes** | `/processes` | Add processes (`CS`, `ACC`, `RETENTION`, `NDR`, `CUSTOM`) and edit each process's operating calendar, minimum daily staffing, weekday overrides, and exclusive-shift flag. |
| 5 | **Pods & Team Leads** | `/pods` | Manage the operational pods and assigned Pod Leads, review team size and pod coverage %, and jump to Pod-Wise roster schedules. |
| 6 | **Assignments** | `/assignments` | Create, edit, and delete employee-to-brand-process assignments with tier (`PRIMARY`, `SECONDARY`, `BACKUP`), shift, and effective date window. |
| 7 | **Leaves & Holidays** | `/leaves` | Submit and approve/reject leaves and comp-offs, manage public holidays (with delete confirmation), and see affected rosters revalidate automatically. |
| 8 | **Monthly Roster** | `/roster` | Generate rosters for any month/year, read the compact status legend (`W`, `WO`, `PH`, `LV`, `CO`, `UA`, `AV`), switch between all 5 roster views, edit cells manually, validate, and publish. |
| 9 | **Conflict Center** | `/conflicts` | Inspect conflicts sorted with `CRITICAL` first, filter open vs. resolved items, open the **Backup Resource Finder** to assign relief coverage, and run the Dec 17 **Change Management Simulator**. |
| 10 | **Reports** | `/reports` | View Brand Coverage, Process Staffing, Employee Attendance (including `UNASSIGNED` reserve days), and Conflict summaries, and export 5 CSV files. |
| 11 | **Settings** | `/settings` | Update `maxConsecutiveWorkingDays` and constraint preferences, inspect active storage mode, and check protected database reset status. |

---

## I. Sample Dataset

Verified from [lib/db/seedData.ts](lib/db/seedData.ts), `buildInitialSeedData()` provides ready-to-test sample data:

- **4 Operational Pods:** `Skincare & Wellness` (`WELLNESS`), `Lifestyle & Footwear` (`LIFESTYLE`), `Smart Home & Consumer` (`SMART-HOME`), and `Audio, Kids & Botanicals` (`AUDIO-BOTANICALS`), each with a `POD_LEAD`.
- **32 Employees (`EMP-001` – `EMP-032`):** `4` Pod Leads, `6` Specialists, `5` Senior Agents, and `17` Agents with varied skills, shifts, and staggered weekly-off days.
- **15 D2C Brands:**
  - **12 Single-Resource (`80%`):** `BRD-001` Aurelia Skincare through `BRD-012` Bramble Kids (including `EMP-019` Vikram Malhotra covering both TerraRoast Coffee and PureThread Apparel to demonstrate multi-brand impact).
  - **3 Multi-Resource (`20%`):** `BRD-013` Veloce Athletics (with a Monday `2`-staff override), `BRD-014` Kinetix Smart Home (`minDailyStaffing: 2` on CS), and `BRD-015` Apex Botanics.
- **35 Active Processes & 35 Working Rules** across `365_DAYS`, `PUBLIC_HOLIDAYS_OFF`, and `SUNDAYS_AND_HOLIDAYS_OFF`.
- **55 Active Assignments** spanning `PRIMARY`, `SECONDARY`, and `BACKUP` tiers.
- **3 Public Holidays:** Christmas Day (`2026-12-25`), New Year's Day (`2027-01-01`), Republic Day (`2027-01-26`).
- **5 Leave Requests:** `3` `APPROVED` (Diya Menon Dec 15–16 on single-resource Solstice Nutrition; Pooja Deshpande Dec 18–19 on multi-resource Veloce Athletics; Nandini Gokhale Dec 14 comp-off), `1` `PENDING`, and `1` `REJECTED`.
- **Generated Sample Roster:** `December 2026 Master Roster` (`rost-2026-12`), containing `992` daily entries (`32` active employees × `31` days).

**Suggested Demo Flow:** Open **Conflict Center** (`/conflicts`) to inspect the pre-detected Dec 15–16 critical conflicts on *Solstice Nutrition*, click **Find Backup Resource** to assign a backup candidate, or run Scenario `1` & Scenario `2` in the **Change Management Simulator** to compare a single-resource coverage gap against multi-resource resilience on Dec 17.

---

## J. Installation and Local Setup

1. **Clone the repository:**

   ```bash
   git clone https://github.com/pohh09/smartroastersystem.git
   cd smartroastersystem
   ```

2. **Install dependencies:**

   ```bash
   npm install
   ```

3. **Create `.env.local` from `.env.example`:**

   ```bash
   cp .env.example .env.local
   ```

   Leave `MONGODB_URI=` blank to run locally with `.data/rosterflow-db.json`, or paste your MongoDB connection string.

4. **Start the development server:**

   ```bash
   npm run dev
   ```

   Open [http://localhost:3000](http://localhost:3000).

5. **Run tests, checks, and production build (scripts in [package.json](package.json)):**

   ```bash
   npm test          # Runs vitest run
   npm run typecheck # Runs tsc --noEmit
   npm run lint      # Runs eslint
   npm run build     # Runs next build --turbopack
   npm start         # Runs next start
   ```

---

## K. Environment Variables

Defined as empty templates in [`.env.example`](.env.example):

| Variable | Required | Purpose |
| :--- | :--- | :--- |
| `MONGODB_URI` | Required in production | MongoDB Atlas or local MongoDB connection string (`mongodb+srv://<username>:<password>@<cluster>.mongodb.net/?retryWrites=true&w=majority`). Leave blank locally to use the JSON file store. |
| `MONGODB_DB_NAME` | Recommended on Vercel (`rosterflow-demo`) | Sets the target database name. On Vercel (`VERCEL=1` / `VERCEL_ENV`), `resolveMongoDbName()` automatically defaults to `rosterflow-demo` if unset or set to `test`, keeping deployed demo data separate from local/test databases. |
| `ADMIN_SEED_SECRET` | Optional (server-only) | Secret required in `x-admin-seed-secret` or `Authorization: Bearer <secret>` to run `POST /api/seed` or the Settings reset dialog. Leave unset in public demos so database resets stay disabled (`403 Forbidden`). |

Never commit `.env.local` or real database credentials (already excluded in [`.gitignore`](.gitignore)).

---

## L. API Documentation

RosterFlow exposes `26` route files (`40` HTTP handlers) under `app/api/`, all validated with Zod (`lib/domain/schemas.ts`).

| Endpoint | Methods | Purpose |
| :--- | :--- | :--- |
| `/api/health` | `GET` | Returns `{ ok, mode, database, employees, brands, openCriticalConflicts }` for health and sidebar checks. |
| `/api/snapshot` | `GET` | Returns all 12 workspace collections/settings (`{ mode, data }`). |
| `/api/employees` & `/api/employees/[id]` | `GET`, `POST`, `PATCH`, `DELETE` | List, add, update, or soft-deactivate (`INACTIVE`) employees and revalidate unpublished rosters. |
| `/api/brands` & `/api/brands/[id]` | `GET`, `POST`, `PATCH`, `DELETE` | List, create (auto-creating a default CS process + rule), update, or deactivate brands. |
| `/api/processes` & `/api/processes/[id]` | `GET`, `POST`, `PATCH`, `DELETE` | List, create custom/standard processes, update operating calendars/staffing rules, or deactivate processes. |
| `/api/pods` & `/api/pods/[id]` | `GET`, `POST`, `PATCH` | List, create, or update operational pods and Pod Leads. |
| `/api/assignments` & `/api/assignments/[id]` | `GET`, `POST`, `PATCH`, `DELETE` | Manage assignments, tiers (`PRIMARY`/`SECONDARY`/`BACKUP`), shifts, and date ranges, and keep `Brand.resourceType` synced. |
| `/api/leaves` & `/api/leaves/[id]` | `GET`, `POST`, `PATCH`, `DELETE` | Create, approve/reject, or delete leave/comp-off requests with date-range validation and revalidation. |
| `/api/holidays` & `/api/holidays/[id]` | `GET`, `POST`, `DELETE` | Manage regional public holidays and revalidate affected rosters. |
| `/api/rosters` | `GET` | List generated monthly rosters. |
| `/api/rosters/generate` | `POST` | Generate or regenerate a monthly roster (`month`, `year`, `title`, `preserveManualEdits`). |
| `/api/rosters/[id]/entries` | `PATCH` | Manually update a daily cell (`status`, `allocations`, `notes`) and revalidate immediately. |
| `/api/rosters/[id]/validate` | `POST` | Re-run backfill reconciliation and validation on an existing roster. |
| `/api/rosters/[id]/publish` | `POST` | Publish a roster; returns `409 Conflict` if any open `CRITICAL` conflict exists. |
| `/api/rosters/[id]/backup` | `GET`, `POST` | `GET` ranks eligible backup employees for `(date, brandId, processId)`; `POST` assigns the backup and revalidates. |
| `/api/conflicts/[id]` | `PATCH` | Mark a conflict `RESOLVED` or reopen it (`OPEN`), preserving `PUBLISHED` status if `0` critical conflicts remain. |
| `/api/scenarios/change-management` | `POST` | Runs the Dec 17 single-resource or multi-resource unavailability demo scenarios (or restores those two demo employees). |
| `/api/settings` | `GET`, `PATCH` | Reads global settings + `adminSeedEnabled`, or updates scheduling preferences and revalidates rosters. |
| `/api/seed` | `POST` | **Admin-only** reset to initial sample data (`403` when `ADMIN_SEED_SECRET` is unset, `401` on invalid secret). |

---

## M. Testing and Verification

Verified against the current codebase:

- **Unit & Integration Tests (`npm test` — `vitest run`):** **4 test files, 23 / 23 tests passed**
  - [lib/scheduling/\_\_tests\_\_/scheduler.test.ts](lib/scheduling/__tests__/scheduler.test.ts) (`14` tests): `365_DAYS` Sunday/holiday coverage, `PUBLIC_HOLIDAYS_OFF`, `SUNDAYS_AND_HOLIDAYS_OFF`, approved leaves, weekly-off respect, multi-employee process sharing, single-resource gap (`NO_AVAILABLE_EMPLOYEE`), multi-resource coverage maintenance, double-booking/shift-clash detection, manual edit revalidation + `preserveManualEdits`, minimum staffing enforcement, impossible staffing diagnostics, backup candidate ranking, and Dec 17 change scenarios.
  - [lib/scheduling/\_\_tests\_\_/reconcile.test.ts](lib/scheduling/__tests__/reconcile.test.ts) (`3` tests): `UNASSIGNED` reserve backfill for newly hired employees without auto-assigning work or miscounting weekly offs, brand-specific holiday behavior for 365-day eligibility, and preservation of manual edits and `PUBLISHED` rosters.
  - [lib/api/\_\_tests\_\_/adminAuth.test.ts](lib/api/__tests__/adminAuth.test.ts) (`3` tests): `POST /api/seed` fail-closed `403` when `ADMIN_SEED_SECRET` is unset, `401` on missing/wrong secret, and `200` authorization on valid secret headers.
  - [lib/db/\_\_tests\_\_/mongoose.test.ts](lib/db/__tests__/mongoose.test.ts) (`3` tests): `isMongoConfigured()`, Mongoose connection options, and Vercel `rosterflow-demo` DB isolation in `resolveMongoDbName()`.
- **TypeScript (`npm run typecheck`):** `tsc --noEmit` — **0 errors**.
- **ESLint (`npm run lint`):** `eslint` — **0 errors, 0 warnings**.
- **Production Build (`npm run build`):** `next build --turbopack` — **passed** (`17` prerendered static pages, `26` dynamic API route files).
- **API Smoke & Playwright Browser Checks (local `next start` against MongoDB `test`):**
  - `GET /api/health` (`200`), `GET /api/snapshot` (`200`), `GET /api/rosters` (`200`), `GET /api/settings` (`200`, `adminSeedEnabled: false`), `GET /api/rosters/rost-2026-12/backup` (`200`, `26` candidates), and `POST /api/seed` (`403` blocked).
  - Headless Edge via `playwright-core` verified all `11` UI routes at `1440×900` (desktop) and `6` key routes (`/`, `/employees`, `/pods`, `/roster`, `/conflicts`, `/reports`) at `390×844` (mobile), plus all `5` roster tabs, with `0` console errors, `0` uncaught page errors, `0` unexpected HTTP `>= 400` responses, and `0` horizontal overflow.

---

## N. Deployment

RosterFlow is deployed on **Vercel** with **MongoDB Atlas**:

1. **MongoDB Atlas:** Allow Vercel serverless network access (for example `0.0.0.0/0` in Network Access) and ensure the database user has `readWrite` permissions on `rosterflow-demo`.
2. **Vercel Environment Variables:**
   - `MONGODB_URI` = `mongodb+srv://<username>:<password>@<cluster>.mongodb.net/?retryWrites=true&w=majority`
   - `MONGODB_DB_NAME` = `rosterflow-demo`
   - `ADMIN_SEED_SECRET` = *(leave unset in public demos so `POST /api/seed` stays disabled, or set a private server-only secret)*
3. **Build Settings:** Next.js preset, `npm run build`, Node.js `20.x` or `22.x`.
4. **Live Health Verification:** `GET https://smartroastersystem.vercel.app/api/health` returns HTTP `200` with `"mode": "mongodb"`, `"database": "rosterflow-demo"`, `"employees": 32`, and `"brands": 15`.

---

## O. Security and Limitations

1. **Protected Seed Reset:** `POST /api/seed` uses timing-safe SHA-256 secret verification and fails closed (`403`) whenever `ADMIN_SEED_SECRET` is unset. In [Settings](app/settings/page.tsx), the reset button stays disabled when `adminSeedEnabled` is `false`.
2. **No User Login / RBAC (Assessment Trade-Off):** Operational routes (employees, brands, processes, rosters, conflicts, leaves) do not require login so reviewers can test all 11 modules immediately. A production multi-user rollout should add authentication and role permissions.
3. **Snapshot-Level Persistence:** `mutateSnapshot` in [repository.ts](lib/db/repository.ts) reads workspace data, revalidates unpublished rosters, and rewrites collections. This works reliably for ~30–100 employees, whereas larger scale or heavy concurrent edits should use targeted document updates.
4. **Day-Level Shift Slots:** Shifts are modeled as day-level slots (`GENERAL`, `MORNING`, `EVENING`) rather than hour-by-hour time blocks.
5. **Sidebar Storage Label During Outage:** If `/api/health` fails to respond, `AppShell` currently displays `Local Persistent Store` as its fallback state rather than an explicit connection-error state.

---

## P. Assessment Requirement Mapping & Architecture Q&A

### Assessment Requirement Mapping

| Assessment Requirement | Implementation in RosterFlow | Key Files |
| :--- | :--- | :--- |
| 30+ employees, pods, pod leads, skills | `32` seeded employees across `4` pods with `4` Pod Leads, skills, shifts, and weekly-off preferences | [seedData.ts](lib/db/seedData.ts), [app/employees/page.tsx](app/employees/page.tsx), [app/pods/page.tsx](app/pods/page.tsx) |
| ~80% single-resource vs. multi-resource brands | `12` single-resource + `3` multi-resource brands (`SINGLE_RESOURCE` / `MULTI_RESOURCE`) | [seedData.ts](lib/db/seedData.ts), [app/brands/page.tsx](app/brands/page.tsx) |
| Multiple processes & dynamic setup | `CS`, `ACC`, `RETENTION`, `NDR` + dynamic `CUSTOM` process creation | [app/processes/page.tsx](app/processes/page.tsx), [app/api/processes/route.ts](app/api/processes/route.ts) |
| Three operating calendars & day overrides | `365_DAYS`, `PUBLIC_HOLIDAYS_OFF`, `SUNDAYS_AND_HOLIDAYS_OFF` + weekday staffing overrides | [calendar.ts](lib/scheduling/calendar.ts), [models/index.ts](lib/db/models/index.ts) |
| Leaves, comp-offs, availability & holidays | Hard leave/availability checks + holiday check per assigned process rule | [validator.ts](lib/scheduling/validator.ts), [reconcile.ts](lib/scheduling/reconcile.ts), [app/leaves/page.tsx](app/leaves/page.tsx) |
| Monthly roster generation & conflict detection | Deterministic priority-ordered generator + independent validator (`7` conflict checks) | [engine.ts](lib/scheduling/engine.ts), [validator.ts](lib/scheduling/validator.ts) |
| All 5 roster views & manual editing | Company, Pod, Brand, Process, and Employee (Calendar + Table) views + cell editor | [app/roster/page.tsx](app/roster/page.tsx), [app/api/rosters/[id]/entries/route.ts](app/api/rosters/%5Bid%5D/entries/route.ts) |
| Post-generation change handling & backup lookup | Auto-revalidation, `UNASSIGNED` backfill, ranked backups, Dec 17 simulator | [revalidate.ts](lib/db/revalidate.ts), [backup.ts](lib/scheduling/backup.ts), [app/conflicts/page.tsx](app/conflicts/page.tsx) |
| Optional extras implemented | 5 CSV exports, backup candidate ranking, dynamic brand/pod/process creation, auto-revalidation | [app/reports/page.tsx](app/reports/page.tsx), [backup.ts](lib/scheduling/backup.ts) |

### Tell Us How You Think (Assessment Questions)

1. **How did you model employees, brands, processes, pods, and their relationships?**  
   I separated the data into **12 Mongoose collections** instead of storing everything inside one big document. A `Pod` groups related employees and brands and points to one Pod Lead (`leadEmployeeId`). Each `Brand` has one or more `Process` records, and every `Process` has its own `WorkingRule` so Customer Support and NDR under the same brand can follow different calendars. An `Assignment` collection acts as the many-to-many link connecting an employee, brand, and process with a tier (`PRIMARY`, `SECONDARY`, `BACKUP`), shift, and active date range. Monthly schedules are separated into `Roster` (summary and status), `RosterEntry` (one row per employee per day), and `Conflict` (detected issues).

2. **How does your system generate a roster and determine whether it satisfies the required constraints?**  
   Generation (`generateMonthlyRoster`) and validation (`validateRoster`) are intentionally separate steps. During generation, the engine goes day by day, excludes employees on approved leave or unavailability, sorts processes from tightest staffing to most flexible, filters out shift or brand-limit clashes, and picks eligible candidates in order of assignment tier, same-brand grouping, weekly-off preference, and workload balance. After the whole month is filled, `validateRoster()` checks every operating day and employee entry for leave conflicts, unavailability, double-bookings, missing staff, and weekly-off/streak warnings. Only when open `CRITICAL` conflicts reach `0` does a roster become `VALIDATED` and allowed to `PUBLISHED`.

3. **How did you handle the difference between single-resource brands and brands with multiple employees?**  
   Single-resource brands have one `PRIMARY` operator assigned across their processes (about 80% of the sample brands). During scheduling, the engine processes single-resource brands before multi-resource brands and favors keeping an employee on the same brand for multiple processes in compatible `GENERAL` shifts so one dedicated person can cover CS, ACC, and NDR together. Multi-resource brands have 2 or more employees assigned either to separate processes or to the same high-demand process (like Kinetix Smart Home CS requiring 2 people daily), allowing the scheduler to rotate weekly offs while still meeting daily headcount.

4. **What happens when an employee manages all processes for a brand but is unavailable on a required working day?**  
   Because approved leave and unavailability are hard constraints, the scheduler will not force that employee onto a shift. When validation runs, every operating process for that brand with zero coverage raises a `CRITICAL` conflict (`NO_AVAILABLE_EMPLOYEE`), and if that employee also supports other active brands, it raises `MULTI_BRAND_IMPACT`. The roster switches to `CONFLICTED`, publishing is blocked (`409 Conflict`), and the manager can open the **Backup Resource Finder** to view eligible cross-pod relief candidates ranked by skill, familiarity, and availability.

5. **How does your system handle conflicting requirements or insufficient staffing?**  
   It never drops client requirements silently or marks an understaffed schedule as valid. Hard conflicts—such as leave clashes, shift overlaps, or fewer scheduled staff than `minDailyStaffing`—create `CRITICAL` conflicts that prevent publishing. Soft preferences—such as assigning someone on their preferred weekly-off day so a client brand stays covered—are allowed only as a last resort and raise an advisory `WARNING` conflict (`WEEKLY_OFF_CONFLICT`) so the manager can review the trade-off.

6. **Which parts of the process did you automate, and which did you leave under human control? Why?**  
   I automated repetitive rules and auditing: building daily shifts across the month, checking holiday and Sunday calendars, excluding approved leaves/unavailability, balancing monthly working days, flagging conflicts whenever data changes, backfilling `UNASSIGNED` rows for newly added staff, and ranking backup options. I left judgment calls to the manager: approving leaves, choosing which backup employee should cover a gap, editing individual cells manually, resolving warnings, and giving final sign-off to publish—because client priorities and team fairness often need human context.

7. **If the company doubled its team and brand count, what would you change about your solution?**  
   Currently, `mutateSnapshot` in `repository.ts` loads workspace collections into memory, writes updated documents back, and revalidates all unpublished rosters across the whole month. If the team and brands doubled, I would switch CRUD endpoints to targeted MongoDB queries (`updateOne` / `bulkWrite` with compound indexes on `{ rosterId, date, employeeId }`), limit revalidation to only the affected dates or pod instead of the entire month, and run large monthly generations in a background task if needed.

8. **If you had one additional week to work on this, what would you improve first?**  
   First, I would add user authentication and role-based permissions so Pod Leads can review and submit their pod schedules before an Operations Manager approves and publishes the full company roster. Second, I would replace snapshot-wide collection writes with targeted document updates in MongoDB and add clearer connection-error status handling in the sidebar (`AppShell`). Third, I would add automatic comp-off balance updates when someone works a holiday or weekly off.

---

## Q. Future Improvements

- **User Authentication & Role Permissions:** Separate Pod Lead review access from Operations Manager final publishing access.
- **Granular MongoDB Updates & Scoped Revalidation:** Per-document writes and date/pod-scoped conflict checks for larger teams.
- **Automated Comp-Off Accrual & Shift Swaps:** Automatically credit comp-off balances when employees cover holidays/weekly offs and track peer swap requests.
- **Change Notifications:** Alert Pod Leads or managers when a post-generation change introduces new critical conflicts.
