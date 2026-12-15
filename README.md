# RosterFlow — Smart Roster Management System

**RosterFlow** is a full-stack workforce scheduling, constraint-validation, and conflict-resolution web application built for D2C operations teams managing 30+ employees across multiple client brands, operational processes, and pods.

Built for the **DataStraw Tech Internship Assessment**, RosterFlow models workforce planning as a deterministic constraint-satisfaction problem rather than a static calendar or spreadsheet wrapper.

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

Customer experience and D2C operations agencies manage dozens of client brands across uneven team structures:

- Most client brands (~80%) depend on a **single dedicated operator** covering all processes (Customer Support, Abandoned Cart Conversion, Retention, and Non-Delivery Report handling).
- Larger accounts (~20%) rely on **2–3+ employees** splitting processes or sharing high-volume queues.
- Different processes under the **same brand** often follow different operating calendars (for example, Customer Support operating 365 days/year while NDR rests on Sundays and public holidays).

Planning monthly schedules manually in spreadsheets breaks down quickly: granting one employee a weekly off or approving leave can leave an entire brand unstaffed or create ripple gaps across multiple client accounts.

### The RosterFlow Solution

RosterFlow centralizes workforce profiles, brand calendars, process staffing rules, pods, assignments, leaves, and holidays, then runs a **deterministic scheduling and independent validation engine** to:

1. Generate conflict-aware monthly rosters respecting hard constraints (approved leaves, unavailability, shift compatibility, daily brand capacity, operating calendars) and soft preferences (preferred weekly offs, consecutive work streaks).
2. Surface every unsatisfied requirement in a dedicated **Conflict Center** with root causes, affected brands, and a ranked **Backup Resource Finder**.
3. Revalidate unpublished rosters automatically whenever an employee, brand, process, assignment, leave, holiday, or manual roster cell changes.
4. Block roster publication whenever open `CRITICAL` conflicts remain.

---

## B. Key Features

- **Employee Directory & Availability:** Full CRUD for employees (`AGENT`, `SENIOR_AGENT`, `POD_LEAD`, `SPECIALIST`), process skills, preferred shifts (`GENERAL`, `MORNING`, `EVENING`), max daily brand limits, soft weekly-off preferences, unavailability date ranges, and deactivation with automatic roster revalidation.
- **D2C Brand Management:** Complete brand CRUD classifying accounts as `SINGLE_RESOURCE` or `MULTI_RESOURCE`, pod ownership, default working calendar, and active/inactive lifecycle.
- **Dynamic Process & Working Rules Engine:** Supports `CS`, `ACC`, `RETENTION`, `NDR`, and custom processes (`CUSTOM`) with independent per-process operating calendars (`365_DAYS`, `PUBLIC_HOLIDAYS_OFF`, `SUNDAYS_AND_HOLIDAYS_OFF`), minimum daily staffing, weekday-specific staffing overrides, shift slots, and exclusive-shift flags.
- **Operational Pods & Team Leads:** Pod CRUD with one designated Pod Lead per pod, live pod-level coverage percentage, managed brand/member breakdowns, and deep-links to Pod-Wise rosters.
- **Resource Assignments & Tiers:** Many-to-many employee-to-brand-process mappings with `PRIMARY`, `SECONDARY`, and `BACKUP` allocation tiers, shift assignment, effective date windows (`effectiveFrom` / `effectiveTo`), and filtering by brand, tier, and status.
- **Leaves, Comp-Offs & Public Holidays:** Leave workflow (`PLANNED`, `SICK`, `EMERGENCY`, `COMP_OFF`) with `PENDING`, `APPROVED`, and `REJECTED` statuses plus regional public holiday management. Approved leaves and holiday edits immediately revalidate active rosters.
- **Deterministic Monthly Roster Generator:** Generates full-month schedules for any selected month and year, optionally preserving manual cell edits (`preserveManualEdits`).
- **Five Stakeholder Roster Views + Manual Editing:**
  1. **Company-Wide View** (all active employees across pods)
  2. **Pod-Wise View** (filtered by operational pod, supports URL deep-links `/roster?view=pod&podId=...`)
  3. **Brand-Wise View** (daily `filled/required` staffing heat grid per brand process)
  4. **Process-Wise View** (monthly slot fulfillment by process category)
  5. **Employee-Wise View** (individual Calendar and Table views)
  Includes cell-level manual editing and strict pre-publish validation (`CONFLICTED` / `VALIDATED` / `PUBLISHED`).
- **Conflict Center & Backup Resource Finder:** Severity-sorted diagnostics (`CRITICAL` before `WARNING`), direct roster/leave navigation links, manual resolution/reopening, ranked backup candidate recommendations, and a **Live Change Management Simulator** demonstrating single-resource vs. multi-resource employee unavailability on December 17.
- **Reports & CSV Exports:** Five downloadable UTF-8 BOM Excel-compatible CSV exports (Full Monthly Roster, Brand Coverage, Process Staffing, Employee Attendance Summary distinguishing `WORKING`, `WEEKLY_OFF`, `PUBLIC_HOLIDAY`, `LEAVE`/`COMP_OFF`, `UNAVAILABLE`, and `UNASSIGNED`, plus Conflict Report).
- **First-Time Reviewer Dashboard & Settings:** Live 8-step operational workflow tracker, Pod distribution & Brand coverage Recharts visualizations, global constraint policy settings, and server-protected database reset governance.

---

## C. Technology Stack

Verified directly against [package.json](package.json):

| Category | Technology | Version in `package.json` | Purpose |
| :--- | :--- | :--- | :--- |
| **Framework** | Next.js (App Router, Turbopack) | `15.5.29` | Full-stack React pages and REST API routes |
| **UI Library** | React / React DOM | `19.1.0` | Interactive client components and state |
| **Language** | TypeScript | `^5` | Strict static typing across domain, engine, API, and UI |
| **Styling & Primitives** | Tailwind CSS, Radix UI (`Dialog`, `Select`, `Slot`, `Tabs`), `lucide-react` | `^4` / `^1.x`–`^2.x` / `^1.91.0` | Responsive enterprise SaaS UI, accessible modals/tabs, icons |
| **Charts** | Recharts | `^3.11.3` | Pod workforce distribution donut chart & brand coverage bar chart |
| **Database & ODM** | MongoDB Atlas + Mongoose | `^9.13.4` | Normalized 12-collection schema with cached serverless pooling |
| **Validation** | Zod | `^4.6.7` | Request payload and schema validation in API routes |
| **Unit Testing** | Vitest | `^4.1.12` | Scheduling, reconciliation, DB config, and auth unit tests |
| **Linting** | ESLint + `eslint-config-next` | `^9` / `15.5.29` | Code quality and Next.js rule enforcement |
| **E2E Browser Audit** | `playwright-core` (external audit harness) | *(external to `package.json`)* | Headless Edge verification at `1440×900` and `390×844` |

---

## D. System Architecture

RosterFlow keeps scheduling logic (`lib/scheduling/`) completely decoupled from Next.js API routes (`app/api/`), Mongoose persistence (`lib/db/`), and React UI components (`app/`, `components/`).

```text
app/
  page.tsx                    # Operations Dashboard & 8-step workflow guide
  employees/                  # Employee directory, skills, off prefs & availability
  brands/                     # D2C brands & Single vs. Multi-resource tracking
  processes/                  # Process definitions & WorkingRule calendar editor
  pods/                       # Pods, Pod Leads & pod-level coverage stats
  assignments/                # Employee-to-brand-process mappings & tiers
  leaves/                     # Leave approvals, comp-offs & public holiday calendar
  roster/                     # Monthly Roster Generator, 5 views & cell editor
  conflicts/                  # Conflict Center, Backup Finder & Change Simulator
  reports/                    # Operational reports & UTF-8 CSV exports
  settings/                   # Engine policies & protected seed status
  api/                        # 18 REST route modules (26 route handlers)
components/
  layout/                     # AppShell (grouped sidebar + health check), PageHeader
  ui/                         # Reusable Badge, Button, Card, Dialog, Table, Tabs, Help
lib/
  api/                        # HTTP helpers & timing-safe admin seed authorization
  domain/                     # TypeScript domain interfaces & Zod schemas
  db/                         # Mongoose connection/models, repository, seedData & revalidate
  scheduling/                 # Pure TypeScript calendar, engine, validator, reconcile, backup
  hooks/                      # useRosterSnapshot client data hook
```

### Architecture Flow

```mermaid
flowchart LR
  UI["Next.js App Router UI (11 Modules)"] -->|"Fetch / Mutate JSON"| API["Next.js REST API Routes (app/api/*)"]
  API -->|"Validate Payloads"| ZOD["Zod Schemas (lib/domain/schemas.ts)"]
  API -->|"Protected Reset Only"| AUTH["adminAuth (ADMIN_SEED_SECRET)"]
  API -->|"Read / Write Snapshot"| REPO["Repository Layer (lib/db/repository.ts)"]
  API -->|"Generate / Revalidate / Backup"| ENG["Pure Scheduling Engine (lib/scheduling/*)"]
  ENG -->|"Calendar, Generate, Validate, Reconcile, Backup"| REPO
  REPO -->|"MONGODB_URI configured"| MONGO["MongoDB Atlas (Mongoose 9)"]
  REPO -->|"No MONGODB_URI (local dev)"| JSONDB["Local JSON Store (.data/rosterflow-db.json)"]
```

---

## E. Scheduling Logic

RosterFlow uses a **pure, deterministic constraint-based scheduling algorithm** (`lib/scheduling/`) with zero randomness or opaque AI black-boxing.

### 1. Monthly Roster Generation (`generateMonthlyRoster` in `lib/scheduling/engine.ts`)

For every date in the target month (sorted employees by `employeeCode` for deterministic tie-breaking):

1. **Hard Unavailability & Manual Override Lock:**
   - If `preserveManualEdits` is enabled and the cell has `isManualEdit: true`, the manual status and allocations are locked in place.
   - Employees with an `APPROVED` leave/comp-off on that date are strictly forced to `LEAVE` or `COMP_OFF` and excluded from working allocations.
   - Inactive employees, dates before `joiningDate`, or dates inside `availability.unavailableFrom..unavailableTo` (or `isAvailable: false`) are forced to `UNAVAILABLE`.
2. **Operating Calendar & Daily Staffing Demand (`lib/scheduling/calendar.ts`):**
   - Each active process computes `getRequiredStaffingForDate(date, rule, publicHolidays)`: returns `0` on non-operating days, checks weekday overrides (`daySpecificStaffing[weekday]`), and otherwise falls back to `minDailyStaffing`.
3. **Most-Constrained-First Demand Ordering:**
   - Operating processes on that date are sorted by slack (`eligibleAssignments.length - required`), then `SINGLE_RESOURCE` before `MULTI_RESOURCE`, then `processCode`. Tightly staffed single-resource brands are allocated first before flexible multi-resource pools.
4. **Hard Filtering & Candidate Scoring:**
   - Eligible active assignments (matching `effectiveFrom..effectiveTo`) are filtered out if adding the shift causes a `MORNING` vs. `EVENING` clash, exceeds `employee.maxDailyBrands`, or mixes incompatible `exclusiveShift` brands.
   - Remaining candidates are deterministically scored:
     - Allocation tier: `PRIMARY` (`+1000`), `SECONDARY` (`+500`), `BACKUP` (`+100`)
     - Same-brand cohesion (already working another process for that brand today): `+450`
     - Soft weekly-off preference match (`weeklyOffPreferences.includes(weekday)`): `-600` penalty (respected whenever relief exists, overridden only when mandatory client coverage would otherwise fail)
     - Fatigue penalty (`streak >= maxConsecutiveWorkingDays`): `-250`
     - Monthly workload & streak fairness: `-12 * workingDaysCount` and `-8 * consecutiveWorkDays`
5. **Non-Working / Unallocated Status Resolution (`resolveUnallocatedDayStatus` in `lib/scheduling/reconcile.ts`):**
   - Employees with 0 allocations on a date are resolved in strict precedence: `LEAVE`/`COMP_OFF` → `UNAVAILABLE` → `PUBLIC_HOLIDAY` (if assigned processes are closed for the holiday; if an assigned brand operates 365 days, the employee is not falsely holiday-blocked) → `WEEKLY_OFF` (preferred off day or rotational rest for assigned staff) → `UNASSIGNED` (available reserve capacity, counted neither as `WORKING` nor `WEEKLY_OFF`).

### 2. Independent Validation & Conflict Detection (`validateRoster` in `lib/scheduling/validator.ts`)

Generation and validation are decoupled so generated schedules, manual edits, and entity updates all pass through the exact same audit:

- **Critical Conflicts (`severity: 'CRITICAL'`, blocks publishing):**
  - `LEAVE_CONFLICT`: Employee marked `WORKING` despite an approved leave/comp-off.
  - `AVAILABILITY_CONFLICT`: Employee marked `WORKING` while inactive, before joining date, or inside an unavailability window.
  - `DOUBLE_BOOKING`: Duplicate `(brandId, processId)` allocation, `MORNING` vs. `EVENING` clash, exceeding `maxDailyBrands`, or mixing `exclusiveShift` brands.
  - `NO_AVAILABLE_EMPLOYEE`: Operating process requires staff on a date and `0` valid employees are scheduled.
  - `INSUFFICIENT_STAFFING`: Operating process has fewer valid scheduled staff than required (`filled < required`).
  - `MULTI_BRAND_IMPACT`: An unavailable/on-leave employee assigned across ≥ 2 active brands leaves multiple client accounts impacted.
- **Warning Conflicts (`severity: 'WARNING'`, advisory):**
  - `WEEKLY_OFF_CONFLICT` (preferred off overridden for coverage, or consecutive working days exceeding `settings.maxConsecutiveWorkingDays`).
- **Roster Status Transition:** `openCritical > 0` → `CONFLICTED` (publish returns HTTP `409`); `openCritical === 0` → `VALIDATED` (publish allowed → `PUBLISHED`).

### 3. Manual Edits, Post-Generation Changes & Backup Finder

- **Manual Cell Edits (`PATCH /api/rosters/[id]/entries`):** Marks the cell `isManualEdit: true` and immediately runs `revalidateAllRostersInSnapshot`.
- **Changes After Roster Generation (`lib/db/revalidate.ts` + `lib/scheduling/reconcile.ts`):** Adding/editing employees, brands, processes, assignments, leaves, holidays, or settings triggers `revalidateAllRostersInSnapshot`:
  - `PUBLISHED` rosters are preserved completely untouched.
  - Unpublished rosters preserve all existing assignments and manual edits while `backfillMissingRosterEntries` creates `UNASSIGNED` / leave / availability entries for newly added active employees (never auto-assigning shifts without manager action) and re-runs `validateRoster()`.
- **Backup Resource Finder (`findBackupCandidates` in `lib/scheduling/backup.ts`):** Evaluates all active employees not on leave/unavailable and not clashing on shift/capacity, verifies eligibility (skill match, prior assignment, `SPECIALIST`, `POD_LEAD`, or `CUSTOM` process), and ranks candidates by prior brand assignment (`+40`), skill match (`+35`), same pod (`+25`), seniority (`+15`), free daily capacity (`+30`), minus monthly working days.

---

## F. Business Rules and Assumptions

1. **Workforce Scale:** Supports 30+ employees (`32` in seed data) and arbitrary dynamic expansion via UI/API without code changes.
2. **80 / 20 Brand Staffing Split:** Sample portfolio models `12` single-resource brands (`80%`, one dedicated `PRIMARY` operator across processes) and `3` multi-resource brands (`20%`, `2–4` employees split across processes or sharing high-demand processes).
3. **Three Independent Operating Calendars (per Process, not Brand-wide):**
   - `365_DAYS`: Operates every day including Sundays and public holidays.
   - `PUBLIC_HOLIDAYS_OFF`: Operates daily (including Sundays) except configured `PublicHoliday` dates.
   - `SUNDAYS_AND_HOLIDAYS_OFF`: Skips both Sundays (`weekday === 0`) and `PublicHoliday` dates.
4. **Operational Processes:** Built-in support for Customer Support (`CS`), Abandoned Cart Conversion (`ACC`), Retention (`RETENTION`), Non-Delivery Report (`NDR`), plus dynamic `CUSTOM` processes.
5. **Brand Calendar vs. Employee Schedule:** Brand/process operating calendars define *client demand*; employee `weeklyOffPreferences`, `availability`, and `LeaveRequest` records define *workforce supply*. Backup coverage is excluded from primary operator counts when classifying single-resource staffing.
6. **Mandatory Constraints vs. Soft Preferences:** Hard constraints (`APPROVED` leaves, unavailability, shift compatibility, minimum staffing) always override soft preferences (`weeklyOffPreferences`, consecutive day streak caps) when no relief exists, raising a `WARNING` rather than leaving a client brand uncovered.

---

## G. Database Design

RosterFlow uses **12 normalized Mongoose collections** (`lib/db/models/index.ts`) with unique business keys, query indexes, enum constraints, and automatic timestamps (`createdAt`, `updatedAt`).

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

### Safe Initialization & Storage Fallback

- **MongoDB Mode:** When `MONGODB_URI` is set, [repository.ts](lib/db/repository.ts) calls `ensureSeeded()`, checks `await EmployeeModel.countDocuments()`, and **only seeds when the target database is empty (`0` employees)**. Existing records are never overwritten across builds or restarts.
- **Local Persistent Fallback:** If `MONGODB_URI` is omitted in local development, RosterFlow reads/writes `.data/rosterflow-db.json` (falling back to in-memory storage if the filesystem is read-only).

---

## H. Application Modules

| # | Module | Route | What Reviewers Can Do |
| :--- | :--- | :--- | :--- |
| 1 | **Dashboard** | `/` | Read the intro & 8-step workflow guide, inspect real-time KPIs (available staff, brands/processes, active assignments, coverage, conflicts, publish readiness), Pod/Brand charts, and jump straight to alerts. |
| 2 | **Employees** | `/employees` | Search/filter staff by pod, role, and status; add/edit/deactivate employees; set skills, soft weekly-off days, max daily brands, and unavailability windows; open individual schedules. |
| 3 | **Brands** | `/brands` | Manage D2C accounts, distinguish Single-Resource vs. Multi-Resource staffing models, view primary/secondary/backup operators, and jump to brand coverage in the roster. |
| 4 | **Processes** | `/processes` | Create dynamic processes (`CS`, `ACC`, `RETENTION`, `NDR`, `CUSTOM`) and edit per-process operating calendars, minimum daily staffing, weekday overrides, and exclusive shifts. |
| 5 | **Pods & Team Leads** | `/pods` | Create/edit pods, assign Pod Leads, view pod-level coverage %, and deep-link to `/roster?view=pod&podId=...`. |
| 6 | **Assignments** | `/assignments` | Create, edit, and remove employee-to-brand-process responsibilities across `PRIMARY`, `SECONDARY`, and `BACKUP` tiers, shifts, and effective date ranges. |
| 7 | **Leaves & Holidays** | `/leaves` | Record and approve/reject Planned, Sick, Emergency, and Comp-Off leaves; manage regional Public Holidays (with deletion confirmation) and watch rosters auto-revalidate. |
| 8 | **Monthly Roster** | `/roster` | Generate/regenerate rosters for any month/year, read the status legend (`W`, `WO`, `PH`, `LV`, `CO`, `UA`, `AV`), inspect all 5 roster views, manually edit cells, validate, and publish (blocked if critical conflicts exist). |
| 9 | **Conflict Center** | `/conflicts` | Filter `CRITICAL`, `WARNING`, and `RESOLVED` conflicts; inspect plain-English root causes; launch the **Backup Resource Finder**; jump directly to affected roster views; and run the Dec 17 **Change Management Simulator**. |
| 10 | **Reports** | `/reports` | Inspect Brand Coverage, Process Staffing, Employee Attendance (including `UNASSIGNED`), and Conflict logs, and export UTF-8 BOM CSV files for Excel. |
| 11 | **Settings** | `/settings` | Tune `maxConsecutiveWorkingDays` and constraint priority toggles, check active DB mode, and verify locked admin-only seed protection. |

---

## I. Sample Dataset

Verified from [lib/db/seedData.ts](lib/db/seedData.ts), `buildInitialSeedData()` auto-seeds:

- **4 Operational Pods:** `Skincare & Wellness` (`WELLNESS`), `Lifestyle & Footwear` (`LIFESTYLE`), `Smart Home & Consumer` (`SMART-HOME`), and `Audio, Kids & Botanicals` (`AUDIO-BOTANICALS`), each led by a `POD_LEAD`.
- **32 Employees (`EMP-001` – `EMP-032`):** `4` Pod Leads, `6` cross-trained Specialists, `5` Senior Agents, and `17` Agents with varied skills, shifts, and staggered weekly-off preferences.
- **15 D2C Brands:**
  - **12 Single-Resource (`80%`):** `BRD-001` Aurelia Skincare through `BRD-012` Bramble Kids (including `EMP-019` Vikram Malhotra managing both TerraRoast Coffee and PureThread Apparel to demonstrate multi-brand dependencies).
  - **3 Multi-Resource (`20%`):** `BRD-013` Veloce Athletics (with Monday `2`-staff override), `BRD-014` Kinetix Smart Home (`minStaff: 2` on CS), `BRD-015` Apex Botanics.
- **35 Active Processes & 35 Working Rules** spanning `365_DAYS`, `PUBLIC_HOLIDAYS_OFF`, and `SUNDAYS_AND_HOLIDAYS_OFF`.
- **55 Active Assignments** across `PRIMARY`, `SECONDARY`, and `BACKUP` tiers.
- **3 Public Holidays:** Christmas Day (`2026-12-25`), New Year's Day (`2027-01-01`), Republic Day (`2027-01-26`).
- **5 Leave Requests:** `3` `APPROVED` (Diya Menon Dec 15–16 on single-resource Solstice Nutrition; Pooja Deshpande Dec 18–19 on multi-resource Veloce Athletics; Nandini Gokhale Dec 14 comp-off), `1` `PENDING`, and `1` `REJECTED`.
- **Generated Sample Roster:** `December 2026 Master Roster` (`rost-2026-12`, `992` entries across `32 × 31` days).

**Quick Reviewer Walkthrough:** Open **Conflict Center** (`/conflicts`) to inspect the pre-detected Dec 15–16 critical conflicts on *Solstice Nutrition*, click **Find Backup Resource** to assign an eligible cross-pod backup, or click Scenario `1` & `2` in the **Live Change Management Simulator** to compare single-resource failure vs. multi-resource resilience on Dec 17.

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

3. **Configure environment variables:**

   ```bash
   cp .env.example .env.local
   ```

   Leave `MONGODB_URI=` blank to run immediately with the local persistent JSON store (`.data/rosterflow-db.json`), or set your MongoDB Atlas URI.

4. **Start the development server:**

   ```bash
   npm run dev
   ```

   Open [http://localhost:3000](http://localhost:3000).

5. **Verification & production build commands (matching [package.json](package.json)):**

   ```bash
   npm test          # Runs vitest run
   npm run typecheck # Runs tsc --noEmit
   npm run lint      # Runs eslint
   npm run build     # Runs next build --turbopack
   npm start         # Runs next start
   ```

---

## K. Environment Variables

Defined as empty placeholders in [`.env.example`](.env.example):

| Variable | Required | Description |
| :--- | :--- | :--- |
| `MONGODB_URI` | Required in production | MongoDB Atlas or MongoDB connection string (`mongodb+srv://<username>:<password>@<cluster>.mongodb.net/?retryWrites=true&w=majority`). Leave empty locally to use the local JSON store. |
| `MONGODB_DB_NAME` | Recommended on Vercel (`rosterflow-demo`) | Explicitly selects the target database name. On Vercel (`VERCEL=1` / `VERCEL_ENV`), `resolveMongoDbName()` automatically defaults to `rosterflow-demo` if unset or set to `test`, preventing deployed demo traffic from touching local/test databases. |
| `ADMIN_SEED_SECRET` | Optional (server-only) | Secret required via `x-admin-seed-secret` or `Authorization: Bearer <secret>` to unlock `POST /api/seed` and the Settings reset dialog. Leave empty in public demos to keep database resets completely disabled (`403 Forbidden`). |

Never commit `.env.local` or real credentials (already excluded via [`.gitignore`](.gitignore)).

---

## L. API Documentation

All routes live under `app/api/` and validate inputs with Zod (`lib/domain/schemas.ts`). Mutating routes automatically trigger `revalidateAllRostersInSnapshot`.

| Endpoint | Methods | Purpose |
| :--- | :--- | :--- |
| `/api/health` | `GET` | Returns `{ ok, mode, database, employees, brands, openCriticalConflicts }` for health monitoring and sidebar status. |
| `/api/snapshot` | `GET` | Loads the complete workspace snapshot (pods, employees, brands, processes, rules, assignments, holidays, leaves, rosters, entries, conflicts, settings). |
| `/api/employees` & `/api/employees/[id]` | `GET`, `POST`, `PATCH`, `DELETE` | List, create, update, or deactivate (`INACTIVE`) employees; reconciles unpublished rosters (`UNASSIGNED` backfill) and revalidates. |
| `/api/brands` & `/api/brands/[id]` | `GET`, `POST`, `PATCH`, `DELETE` | List, create (with default CS process + rule), update, or deactivate D2C brands. |
| `/api/processes` & `/api/processes/[id]` | `GET`, `POST`, `PATCH`, `DELETE` | List, create dynamic processes + working rules, update operating calendars/staffing overrides, or deactivate processes. |
| `/api/pods` & `/api/pods/[id]` | `GET`, `POST`, `PATCH` | List, create, or update operational pods and assigned Pod Leads. |
| `/api/assignments` & `/api/assignments/[id]` | `GET`, `POST`, `PATCH`, `DELETE` | Manage employee-to-brand-process assignments, tiers, shifts, and effective dates. |
| `/api/leaves` & `/api/leaves/[id]` | `GET`, `POST`, `PATCH`, `DELETE` | Record leave/comp-off requests, approve/reject requests, or remove requests with instant revalidation. |
| `/api/holidays` & `/api/holidays/[id]` | `GET`, `POST`, `DELETE` | List, add, or remove public holidays and revalidate affected rosters. |
| `/api/rosters` | `GET` | List generated monthly rosters. |
| `/api/rosters/generate` | `POST` | Generate or regenerate a monthly roster (`month`, `year`, optional `preserveManualEdits`). |
| `/api/rosters/[id]/entries` | `PATCH` | Manually edit a single employee-date cell (`status`, `allocations`, `notes`) and immediately revalidate. |
| `/api/rosters/[id]/validate` | `POST` | Re-run `backfillMissingRosterEntries` + `validateRoster` for an existing roster. |
| `/api/rosters/[id]/publish` | `POST` | Transitions a validated roster to `PUBLISHED`; returns `409 Conflict` if any open `CRITICAL` conflict exists. |
| `/api/rosters/[id]/backup` | `GET`, `POST` | `GET` ranks eligible backup candidates for `(date, brandId, processId)`; `POST` assigns backup coverage and revalidates. |
| `/api/conflicts/[id]` | `PATCH` | Marks a conflict `RESOLVED` or reopens it (`OPEN`) with resolution notes. |
| `/api/scenarios/change-management` | `POST` | Executes `SINGLE_RESOURCE_UNAVAILABLE`, `MULTI_RESOURCE_UNAVAILABLE`, or `RESTORE_SCENARIO_EMPLOYEES` on Dec 17. |
| `/api/settings` | `GET`, `PATCH` | Reads global policies + `adminSeedEnabled` boolean, or updates settings and revalidates rosters. |
| `/api/seed` | `POST` | **Admin-protected** database reset to initial sample data (`403` when `ADMIN_SEED_SECRET` is unset, `401` on invalid secret). |

---

## M. Testing and Verification

Verified against the current codebase:

- **Automated Unit Tests (`npm test` — `vitest run`):** **4 test files, 23 / 23 tests passed**
  - [lib/scheduling/\_\_tests\_\_/scheduler.test.ts](lib/scheduling/__tests__/scheduler.test.ts) (`14` tests): `365_DAYS` Sunday/holiday coverage, `PUBLIC_HOLIDAYS_OFF` skipping holidays, `SUNDAYS_AND_HOLIDAYS_OFF` skipping Sundays, approved leave exclusion, soft weekly-off respect, multi-employee process sharing, single-resource unavailability emitting `NO_AVAILABLE_EMPLOYEE`, multi-resource resilience, double-booking/incompatible shift detection, manual edit revalidation + `preserveManualEdits`, minimum staffing enforcement, impossible staffing diagnostics, backup candidate eligibility, and Dec 17 change scenarios.
  - [lib/scheduling/\_\_tests\_\_/reconcile.test.ts](lib/scheduling/__tests__/reconcile.test.ts) (`3` tests): `UNASSIGNED` backfill for newly added employees without auto-assigning work or inflating weekly offs, brand-specific holiday eligibility for 365-day brands, and preservation of manual edits and `PUBLISHED` rosters.
  - [lib/api/\_\_tests\_\_/adminAuth.test.ts](lib/api/__tests__/adminAuth.test.ts) (`3` tests): `POST /api/seed` fail-closed `403` when `ADMIN_SEED_SECRET` is unset, `401` rejection on missing/wrong secrets, and `200` authorization only with valid `x-admin-seed-secret` or `Bearer` token.
  - [lib/db/\_\_tests\_\_/mongoose.test.ts](lib/db/__tests__/mongoose.test.ts) (`3` tests): `isMongoConfigured()` local fallback check, Mongoose connection options, and Vercel `rosterflow-demo` database isolation in `resolveMongoDbName()`.
- **TypeScript (`npm run typecheck`):** `tsc --noEmit` — **0 errors**.
- **ESLint (`npm run lint`):** `eslint` — **0 errors, 0 warnings**.
- **Production Build (`npm run build`):** `next build --turbopack` — **passed** (`17` static prerendered routes, `26` dynamic API handlers).
- **Playwright Browser Verification (external `playwright-core` + headless Edge against `next start`):** Verified all 11 routes at **1440×900** (desktop) and **390×844** (mobile) with `0` console errors, `0` uncaught page errors, `0` unexpected HTTP ≥ 400 responses, and `0` horizontal mobile overflow across all 11 routes. Verified Dashboard workflow guide & charts, filter resets, Holiday delete confirmation dialog, Roster validation/publish-block/5 views/cell editor, Conflict Center backup lookup & deep-links, CSV export notice, and `/settings` disabled reset (`403` on `/api/seed`).

---

## N. Deployment

RosterFlow is configured for **Vercel** + **MongoDB Atlas**:

1. **MongoDB Atlas Setup:**
   - Ensure **Security → Network Access** allows Vercel serverless outbound IPs (for example, `0.0.0.0/0` — *Allow Access from Anywhere*) alongside a database user with `readWrite` permissions on the `rosterflow-demo` database.
2. **Vercel Environment Variables (Project Settings → Environment Variables):**
   - `MONGODB_URI` = `mongodb+srv://<username>:<password>@<cluster>.mongodb.net/?retryWrites=true&w=majority`
   - `MONGODB_DB_NAME` = `rosterflow-demo` *(keeps deployed demo data completely isolated from local/test databases)*
   - `ADMIN_SEED_SECRET` = *(leave unset to keep `POST /api/seed` disabled in public demos, or set a strong server-only secret)*
3. **Build & Runtime Settings:**
   - Framework Preset: `Next.js`
   - Build Command: `npm run build` (`next build --turbopack`)
   - Node.js Version: `20.x` or `22.x`
4. **Post-Deployment Health Verification:**
   - Visit `https://smartroastersystem.vercel.app/api/health` and confirm HTTP `200` with `"mode": "mongodb"` and `"database": "rosterflow-demo"`. On the very first request against an empty `rosterflow-demo` database, `ensureSeeded()` initializes the sample dataset safely without touching any other database.

---

## O. Security and Limitations

1. **Seed Endpoint & Reset Protection:** `POST /api/seed` is protected by timing-safe SHA-256 verification against `ADMIN_SEED_SECRET` and fails closed (`403`) whenever `ADMIN_SEED_SECRET` is unset. In [Settings](app/settings/page.tsx), the reset action is disabled for public visitors (`Sample Reset Disabled (Admin Only)`) unless an admin secret is explicitly enabled on the server.
2. **Open Operational Routes (Assessment Trade-Off):** Normal CRUD and roster actions (employees, brands, processes, pods, assignments, leaves, holidays, roster generation/editing/publishing, settings, and change scenarios) are intentionally accessible without login or RBAC so evaluators can test all 11 modules immediately without account setup. Production multi-user deployments should add session auth and RBAC middleware.
3. **Atlas Network Access Requirement on Vercel:** If MongoDB Atlas blocks Vercel's dynamic outbound IPs, `/api/health` and `/api/snapshot` return HTTP `500` (`MongooseServerSelectionError`), and `AppShell` currently falls back to displaying `Local Persistent Store` whenever `/api/health` fails to return `mode: 'mongodb'`.
4. **Day-Level Shift Granularity:** Allocations schedule day-level shift slots (`GENERAL`, `MORNING`, `EVENING`) rather than hour-by-hour intra-day intervals.
5. **Snapshot-Wide Sync in MongoDB Adapter:** `mutateSnapshot` in [repository.ts](lib/db/repository.ts) synchronizes collections per mutation and runs full-month revalidation across unpublished rosters; while fast and consistent for 30–100 employees, larger concurrent traffic would benefit from per-document updates and partitioned revalidation.

---

## P. Assessment Requirement Mapping & Architecture Q&A

### Assessment Requirement Mapping

| Assessment Requirement | RosterFlow Implementation | Primary Source File(s) |
| :--- | :--- | :--- |
| 30+ employees, pods, pod leads & skills | 32 seeded employees across 4 pods with Pod Leads, skills, shifts & soft weekly offs | [seedData.ts](lib/db/seedData.ts), [app/employees/page.tsx](app/employees/page.tsx), [app/pods/page.tsx](app/pods/page.tsx) |
| ~80% single-resource vs. ~20% multi-resource brands | 12 single-resource + 3 multi-resource D2C brands (`SINGLE_RESOURCE` / `MULTI_RESOURCE`) | [seedData.ts](lib/db/seedData.ts), [app/brands/page.tsx](app/brands/page.tsx) |
| Dynamic processes (`CS`, `ACC`, `RETENTION`, `NDR`, `CUSTOM`) | Brand-linked processes with dynamic creation and per-process rule editing | [app/processes/page.tsx](app/processes/page.tsx), [app/api/processes/route.ts](app/api/processes/route.ts) |
| Three operating patterns + day-specific staffing | `365_DAYS`, `PUBLIC_HOLIDAYS_OFF`, `SUNDAYS_AND_HOLIDAYS_OFF` + `daySpecificStaffing` | [calendar.ts](lib/scheduling/calendar.ts), [models/index.ts](lib/db/models/index.ts) |
| Leaves, comp-offs, availability & public holidays | Hard leave/availability blocking + holiday evaluation per assigned process rule | [validator.ts](lib/scheduling/validator.ts), [reconcile.ts](lib/scheduling/reconcile.ts), [app/leaves/page.tsx](app/leaves/page.tsx) |
| Deterministic monthly roster generation | Most-constrained-first greedy allocation + scoring & `UNASSIGNED` reserve status | [engine.ts](lib/scheduling/engine.ts), [app/api/rosters/generate/route.ts](app/api/rosters/generate/route.ts) |
| Conflict detection & validation before publish | Independent `validateRoster()` detecting 7 conflict types; `CONFLICTED` blocks `publish` | [validator.ts](lib/scheduling/validator.ts), [app/api/rosters/[id]/publish/route.ts](app/api/rosters/[id]/publish/route.ts) |
| Five roster views & manual editing | Company, Pod, Brand, Process, and Employee (Calendar + Table) views + cell editor | [app/roster/page.tsx](app/roster/page.tsx), [app/api/rosters/[id]/entries/route.ts](app/api/rosters/[id]/entries/route.ts) |
| Change management & backup resource lookup | Auto-revalidation, `backfillMissingRosterEntries`, ranked backups & Dec 17 simulator | [revalidate.ts](lib/db/revalidate.ts), [backup.ts](lib/scheduling/backup.ts), [app/conflicts/page.tsx](app/conflicts/page.tsx) |
| Optional extras implemented | CSV exports, backup candidate ranking, dynamic brand/pod/process creation, auto-revalidation | [app/reports/page.tsx](app/reports/page.tsx), [backup.ts](lib/scheduling/backup.ts) |

### Tell Us How You Think (Assessment Questions)

1. **How did you model employees, brands, processes, pods, and their relationships?**  
   Entities are normalized into 12 separate MongoDB collections rather than a monolithic document: `Pod` groups employees and brands and references one `leadEmployeeId`; `Brand` stores client metadata and staffing model; `Process` belongs to a `brandId` and pairs 1:1 with `WorkingRule` (allowing CS and NDR on the same brand to follow different calendars); `Assignment` acts as the many-to-many join linking `(employeeId, brandId, processId)` with tier, shift, and effective dates; `Roster` stores monthly summaries and audit logs while `RosterEntry` stores per-employee-per-day rows and `Conflict` stores validation diagnostics.

2. **How does your system generate a roster and determine whether it satisfies the required constraints?**  
   `generateMonthlyRoster()` and `validateRoster()` are separate stages. Generation excludes hard-unavailable/on-leave staff, orders operating processes most-constrained-first, filters shift/capacity clashes, and scores candidates. Afterward, `validateRoster()` independently audits every date and active process for leave clashes, unavailability, shift double-bookings, understaffing, multi-brand ripple impacts, and weekly-off/streak warnings. Only when open `CRITICAL` conflicts equal `0` can a roster become `VALIDATED` and be `PUBLISHED`.

3. **How did you handle the difference between single-resource brands and brands with multiple employees?**  
   Single-resource brands (~80%) assign one `PRIMARY` operator across that brand's processes; candidate scoring awards `+450` same-brand cohesion so one operator covers CS + ACC + NDR in a compatible `GENERAL` shift without triggering a double-booking error (while respecting `maxDailyBrands`). Multi-resource brands (~20%) have 2–4 assigned employees either split across processes or sharing high-staffing queues (e.g., Kinetix Smart Home CS requiring `2/day`), allowing the scheduler to stagger weekly offs while meeting daily minimums.

4. **What happens when an employee manages all processes for a brand but is unavailable on a required working day?**  
   Because approved leaves and unavailability are hard constraints, the engine refuses to schedule that employee. Without relief, `validateRoster()` flags `NO_AVAILABLE_EMPLOYEE` (`CRITICAL`) on every operating process for that brand (and `MULTI_BRAND_IMPACT` if that person covers multiple brands), switches the roster to `CONFLICTED`, blocks publishing, and exposes the **Find Backup Resource** workflow to rank eligible cross-pod relief candidates.

5. **How does your system handle conflicting requirements or insufficient staffing?**  
   RosterFlow never drops requirements silently or marks an understaffed roster valid. Mandatory violations (approved leave, unavailability, shift clashes, unmet minimum staffing) emit `CRITICAL` conflicts that block publishing, whereas soft preference overrides (preferred weekly off overridden to protect client SLA, or exceeding `maxConsecutiveWorkingDays`) emit `WARNING` conflicts. Impossible scenarios schedule whoever is eligible and surface the exact shortfall and cause.

6. **Which parts of the process did you automate, and which did you leave under human control? Why?**  
   Automated: monthly roster generation, calendar/holiday rule evaluation, leave/availability blocking, fairness balancing, post-edit conflict revalidation, `UNASSIGNED` backfill, and backup candidate ranking. Human-controlled: leave approvals/rejections, assigning a backup employee during a coverage crisis, manual cell overrides, acknowledging warnings, and final publishing — because operational exceptions require manager judgment around client context and employee goodwill.

7. **If the company doubled its team and brand count, what would you change about your solution?**  
   (a) Replace collection-wide syncs in `mutateSnapshot` with targeted Mongoose `bulkWrite`/`updateOne` operations indexed by `{ rosterId, date, employeeId }`; (b) partition `revalidateAllRostersInSnapshot` by `(affectedDates, affectedPodId)` instead of revalidating the entire month on every edit; and (c) offload heavy generation/revalidation to an asynchronous job queue or replace greedy scoring with a min-cost max-flow / CP-SAT optimizer for global monthly fairness.

8. **If you had one additional week to work on this, what would you improve first?**  
   (a) Add role-based authentication (Operations Manager vs. Pod Lead sign-off workflow); (b) fix `AppShell` storage-status indicator and reduce Mongoose `serverSelectionTimeoutMS` for clearer cloud failure feedback; and (c) add automated comp-off credit ledger accrual plus peer shift-swap requests and Slack/email change notifications.

---

## Q. Future Improvements

- **Role-Based Access Control & Pod Approvals:** Authenticated Pod Lead proposals and Operations Manager final sign-off.
- **Granular MongoDB & Incremental Revalidation:** Per-document Mongoose mutations and date/pod-scoped revalidation for 2×–10× scale.
- **Comp-Off Accrual & Shift Swaps:** Automatic comp-off balance updates when employees cover holidays or preferred weekly offs.
- **Audit Log Diffing & Alerts:** Side-by-side schedule comparison across regenerations and webhook/email notifications on published roster edits.
