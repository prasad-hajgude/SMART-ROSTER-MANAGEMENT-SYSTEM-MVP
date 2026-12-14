# Smart Roster Management System — Operations Control MVP

A browser-based workforce roster management, constraint-based scheduling, coverage validation, and change-impact analysis application built for D2C customer experience operations.

- **Public Demo URL:** https://smart-roster-management-system-mvp.vercel.app
- **GitHub Repository:** https://github.com/prasad-hajgude/SMART-ROSTER-MANAGEMENT-SYSTEM-MVP
- **Demo Video (3–5 min):** `<YOUR_LOOM_OR_DRIVE_VIDEO_URL>`
- **LinkedIn Profile:** `<YOUR_LINKEDIN_PROFILE_URL>`

---

## Screenshots

> Add real screenshots after running locally (`npm run dev`) or deploying to Vercel:
> 1. Capture `dashboard.png`, `monthly-roster.png`, `conflicts-coverage.png`, and `impact-preview.png` into `docs/screenshots/`.
> 2. Uncomment or link them below:
> - `![Dashboard](docs/screenshots/dashboard.png)`
> - `![Monthly Roster](docs/screenshots/monthly-roster.png)`
> - `![Conflicts & Coverage](docs/screenshots/conflicts-coverage.png)`
> - `![Post-Generation Impact Preview](docs/screenshots/impact-preview.png)`

---

## Technology Stack

- **Frontend:** React 19, TypeScript, Vite
- **Styling & Icons:** Tailwind CSS, Lucide React
- **Validation & Dates:** Zod, `date-fns`
- **Charts:** Recharts (Pod coverage chart)
- **Database / Backend:** Supabase PostgreSQL (`@supabase/supabase-js`) with automatic **Local Browser Demonstration Mode** (`localStorage`) fallback when Supabase credentials are not configured
- **Testing:** Vitest (unit & integration tests on the isolated scheduling engine and validator)
- **Deployment Target:** Vercel (frontend) + Supabase (PostgreSQL)

---

## Architecture Overview

The scheduling engine is completely decoupled from React UI and database adapters so it can run deterministically and be tested in isolation:

```text
src/
├── types/roster.ts               # Core relational domain types
├── validation/schemas.ts         # Zod input validation schemas
├── data/seedData.ts              # Deterministic seed data (32 employees, 15 brands, 20 processes, 5 pods)
├── engine/
│   ├── calendar.ts               # Date expansion, operating policies, availability, shift overlap rules
│   ├── scheduler.ts              # Deterministic constraint-based monthly roster generator (MRV + fairness)
│   ├── validator.ts              # Independent validation service & qualified backup recommender
│   ├── impactAnalyzer.ts         # Post-generation change analyzer (before/after diff & repair preview)
│   └── __tests__/scheduling.test.ts  # 18 automated scheduling & validation tests
├── services/
│   ├── supabaseClient.ts         # Anon-key Supabase client
│   └── storage.ts                # Supabase sync + localStorage demo fallback
├── utils/csvExport.ts            # Monthly roster CSV & coverage issues CSV exporters
├── context/RosterContext.tsx     # Application state, CRUD workflows, impact modal orchestration
├── components/                   # Layout shell, StatusBadges, ImpactPreviewModal
└── pages/                        # 8 operations views (Dashboard, Monthly Roster, Employees, Brands & Processes, Pods & Assignments, Leave & Holidays, Conflicts & Coverage, Settings)
```

---

## Database Schema & Entity Relationships

Full PostgreSQL DDL and RLS policies are located in [supabase/migrations/001_initial_schema.sql](supabase/migrations/001_initial_schema.sql).

- `pods` 1──N `employees` (with `pods.lead_employee_id` referencing `employees.id`)
- `brands` 1──N `processes` (unique `(brand_id, name)`, independent `operating_policy`, `daily_min_staffing` JSONB overrides, `shift`, `required_skills`)
- `employees` N──M `processes` via `assignments` (explicit `effective_from`, `effective_to`, `allocation_percentage`, `primary_assignment`, `active`, plus partial unique index preventing duplicate active `(employee_id, brand_id, process_id)`)
- `employees` 1──N `leave_requests` (`PLANNED_LEAVE`, `COMP_OFF`, `EMERGENCY_LEAVE`; `APPROVED` / `PENDING` / `REJECTED`)
- `public_holidays` (unique `date`, `recurring`)
- `roster_periods` 1──N `roster_entries` (unique `(period_id, employee_id, date)`) and `validation_issues`
- `audit_records` (manual edit, backup assignment, and regeneration history)

---

## Scheduling Algorithm & Constraint Priorities

`generateMonthlyRoster` (`src/engine/scheduler.ts`) runs deterministically in 5 stages:

1. **Month Expansion & Mandatory Absences:** Expands `YYYY-MM` into dates, preserves `manualOverride` entries if enabled, marks inactive employees `NOT_ASSIGNED`, reserves `APPROVED` leave/comp-off (`PENDING` only in scenario preview), and marks employee blocked/unavailable days.
2. **Requirement Extraction & Scarcity Ordering (MRV):** For every date, evaluates each active process's `operatingPolicy` (`EVERY_DAY`, `EXCEPT_PUBLIC_HOLIDAYS`, `EXCEPT_SUNDAYS_AND_HOLIDAYS`, `CUSTOM`) and day-specific `dailyMinStaffing`. Processes are sorted by fewest eligible available candidates first so constrained single-resource brands are allocated before multi-staff pools.
3. **Hard vs. Soft Constraint Allocation:**
   - *Hard (Mandatory):* Active employee, active effective assignment, required skills, available date, no approved leave/comp-off, non-overlapping shifts, and `<= maxWorkingDaysPerMonth`.
   - *Soft (Preferences & Fairness):* Avoids scheduling on `weeklyOffPreference` (+1000 penalty), balances total workdays across staff, prioritizes `primaryAssignment`, and favors keeping a single-resource specialist consolidated on compatible shifts.
4. **Weekly-Off & Holiday Assignment:** Marks remaining non-working days as `HOLIDAY` (when no assigned process operates on a public holiday), `WEEKLY_OFF` (respecting target offs and preferences), or `NOT_ASSIGNED`.
5. **Independent Validation (`src/engine/validator.ts`):** Verifies coverage on every operating date, detects shift overlaps, leave conflicts, capacity violations, duplicate entries, and preference warnings, and attaches qualified available backup candidates to every staffing deficit.

---

## Local Setup, Seed Data & Test Commands

### Prerequisites
- Node.js 20+ and npm 10+

### Local Run (Immediate Local Demonstration Mode)
```bash
npm install
npm run dev
```
Open the printed `http://localhost:5173` URL. On initial launch, `src/data/seedData.ts` deterministically seeds **32 employees, 15 brands (12 single-resource = 80%, 3 multi-employee = 20%), 20 processes, 5 operational pods, 5 pod leads, public holidays, approved & pending leaves, and comp-offs**, and generates the initial `2026-12` roster with a visible single-resource coverage gap (`EMP-001` on AuraVeda `2026-12-18`) for immediate demonstration.

### Automated Tests & Checks
```bash
npm test         # Runs 18 Vitest scheduling & validation tests
npm run lint     # Runs TypeScript strict check (tsc --noEmit)
npm run build    # Runs tsc -b && vite build
```

### Environment Configuration & Supabase Setup (Optional Persistent DB)
1. Copy `.env.example` to `.env`:
   ```env
   VITE_SUPABASE_URL=https://your-project-id.supabase.co
   VITE_SUPABASE_ANON_KEY=your-supabase-anon-key
   ```
2. Run [supabase/migrations/001_initial_schema.sql](supabase/migrations/001_initial_schema.sql) in the Supabase SQL Editor.
3. Launch the app — when `VITE_SUPABASE_URL` and `VITE_SUPABASE_ANON_KEY` are valid and tables are empty, the app seeds PostgreSQL automatically.
4. **Note on Local Demo Mode:** If `.env` is omitted, changes persist in browser `localStorage` (`smart_roster_system_demo_v1`) only. This is a browser demo mode, not a shared multi-user database.

### Deploying to Vercel
1. Push this directory to GitHub.
2. Import the repository in Vercel (`Framework Preset: Vite`, `Build Command: npm run build`, `Output Directory: dist`).
3. Add `VITE_SUPABASE_URL` and `VITE_SUPABASE_ANON_KEY` in Vercel Environment Variables (or omit them to deploy in Local Browser Demonstration Mode).

---

## Tell Us How You Think — Assessment Q&A

### 1. How are employees, brands, processes, pods, and relationships modeled?
Employees belong to one operational pod (`podId`, with pod leads flagged via `isPodLead` and referenced by `pods.leadEmployeeId`), while brands own independent `ProcessConfig` records (`CS`, `ACC`, `Retention`, `NDR`, etc.). Employee-to-brand/process work is modeled as an explicit many-to-many `Assignment` entity (`employeeId`, `brandId`, `processId`, `effectiveFrom`, `effectiveTo`, `active`, `allocationPercentage`, `primaryAssignment`) with uniqueness on active `(employeeId, brandId, processId)`. This ensures an employee supporting multiple brands is still counted as **one person** for daily availability, shift-overlap checks, and monthly capacity limits.

### 2. How does roster generation work, and how are constraints validated?
`generateMonthlyRoster()` expands the selected `YYYY-MM` month into dates, pre-populates approved leaves/comp-offs/unavailability and locked manual overrides, and allocates daily process staffing requirements sorted by **scarcity (Minimum Remaining Values)** so single-resource accounts are protected first while treating weekly-off preferences as soft penalties. Afterwards, an independent `validateRoster()` pass audits every entry and every operating process-day, returning structured `critical` (mandatory violations / unmet coverage), `warning` (preference / non-operating day), and `info` (pending leave risk) issues without ever hiding deficits.

### 3. How does the system handle single-resource versus multi-employee brands?
Both follow the exact same assignment and validation model rather than hardcoded special cases, while the MRV scheduler naturally prioritizes processes with only 1 eligible employee first. In multi-employee brands (e.g., PulseGear Pro `CS` with `minStaffing: 2`), `scoreCandidate()` balances monthly working days across teammates and preserves weekly offs without losing coverage; if one of three employees takes leave, the validator verifies whether the remaining two still meet `minStaffing: 2`.

### 4. What happens when the sole resource for a brand is unavailable?
When a single-resource specialist has an approved leave, comp-off, or blocked date on an operating day (for example, `EMP-001` on AuraVeda `2026-12-18`), the scheduler leaves their cell as `LEAVE`/`COMP_OFF`, marks the roster status as `DRAFT`, and `validateRoster()` emits an explicit critical `SINGLE_RESOURCE_GAP` issue showing the exact deficit (`1`), explanation, and ranked `BackupCandidate` suggestions (filtering out inactive, unavailable, skill-mismatched, or shift-conflicting employees).

### 5. How are conflicting requirements and insufficient staffing handled?
Mandatory constraints (leaves, comp-offs, active status, skills, shift compatibility, monthly day limits) always override soft preferences (preferred weekly off). If mandatory coverage cannot be met under hard constraints, the engine never fabricates an invalid schedule—it flags `UNMET_COVERAGE` / `SINGLE_RESOURCE_GAP` with required vs. actual counts. During manual edits in the UI, a live validation preview warns the manager and requires explicit confirmation before saving any edit that introduces a mandatory conflict.

### 6. Which parts of the process are automated, and which remain under human control, and why?
- **Automated:** Month expansion, leave/holiday application, scarcity-ordered shift allocation, fairness scoring, exhaustive constraint validation, qualified backup ranking, and post-generation before/after impact diffs.
- **Human-controlled:** Leave approval/rejection, manual roster cell overrides, approving/rejecting changes that introduce critical conflicts, and selecting which backup employee to assign—because operational tradeoffs (client SLA exceptions, overtime approvals, or cross-pod borrowing) require human accountability.

### 7. How would the system scale if the team and brand count doubled?
Currently the client fetches the dataset into memory and runs $O(\text{Dates} \times \text{Processes} \times \text{Employees})$ in the browser, which takes milliseconds for 30–60 employees and 15–30 brands. At 2x–10x scale or multi-manager concurrency, I would move scheduling & validation to a server-side worker/API (Supabase Edge Functions or Node/Python service), paginate/virtualize the monthly matrix by pod, query only the active `period_id` entries from PostgreSQL, and add optimistic locking / role-based auth so concurrent pod leads do not overwrite each other's edits.

### 8. What would be improved first with one additional week?
1. **Authentication & Role-Based RLS:** Add Supabase Auth distinguishing Operations Managers vs. Pod Leads (restricting edits to their own pod).
2. **Swap & Multi-Day Repair Solver:** Add 1-day lookahead swap/backtracking so weekly offs can automatically shift between multi-employee teammates when a mid-month leave is approved.
3. **React Component & E2E Tests + Excel Export:** Expand Vitest with React Testing Library UI tests, Playwright E2E flows, and `.xlsx` export alongside CSV.

---

## Known Limitations & Assumptions

- **No Multi-User Auth:** This MVP has no login/RBAC; Supabase RLS policies in the migration allow demo access and must be restricted via `auth.uid()` before real multi-tenant production use.
- **Greedy Heuristic Scheduler:** Uses deterministic MRV + fairness scoring (plus manual/backup repair) rather than an ILP/CP-SAT solver; therefore it does not claim mathematical global optimality when complex multi-week swap chains are required.
- **Local Demo Mode:** Without `.env` Supabase credentials, data persists in browser `localStorage` only.
- **Workday Capacity Assumption:** Monthly capacity uses `maxWorkingDaysPerMonth` (default `26` if unspecified); weekly hour caps are stored on employee records for future shift-hour aggregation.
