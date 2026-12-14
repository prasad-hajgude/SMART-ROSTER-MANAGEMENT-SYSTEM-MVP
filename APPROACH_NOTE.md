# Approach Note & Demo Walkthrough — Smart Roster Management System

## 1. Concise Approach Note

D2C operations rostering fails when spreadsheets treat every brand identically or hide staffing shortages behind a generic schedule grid. I separated the solution into three strict layers:

1. **Relational Data & Rule Model (`src/types`, `supabase/migrations/001_initial_schema.sql`):** Decoupled **Operational Pods** (reporting hierarchy), **Brands & Processes** (independent operating calendars, day-specific minimum staffing, shift windows, required skills), and **Assignments** (explicit time-bounded many-to-many links with primary/allocation metadata) so a cross-brand specialist is counted once for capacity.
2. **Pure Scheduling, Validation & Impact Engine (`src/engine`):** Implemented a deterministic constraint-based monthly generator (`scheduler.ts`) using scarcity-first ordering (Minimum Remaining Values) and soft-preference penalties, paired with an independent `validateRoster()` auditor (`validator.ts`) and a post-generation `analyzePostGenerationChange()` diff engine (`impactAnalyzer.ts`). Unmet staffing is never masked—every gap produces a structured conflict with ranked qualified backup candidates.
3. **Operations Control UI (`src/pages`):** Built 8 focused views (Dashboard, 5-level Monthly Roster with live-validated inline editing, CRUD screens for Employees/Brands/Pods/Leaves, Conflict Center, and Audit Settings), backed by Supabase PostgreSQL or an honest `localStorage` demo fallback.

### Key Trade-Offs & Limitations
- **Deterministic MRV Heuristic vs. ILP Solver:** Chosen for zero external solver dependencies, predictable explainability, and sub-50ms browser execution; trade-off is that complex multi-employee swap chains are assisted via backup suggestions rather than globally solved.
- **Demonstration Auth Model:** Authentication/RBAC is omitted for evaluator convenience (documented clearly in Settings and README).

---

## 2. 3–5 Minute Demo Walkthrough Script

1. **Dashboard & Seeded Dataset (0:00–0:45):**
   - Show the **Dashboard** KPIs (`32` employees, `15` brands — 12 single-resource & 3 multi-employee, `20` processes, `5` pods), Recharts pod coverage bar chart, and the pre-detected `EMP-001` AuraVeda coverage gap.
2. **Monthly Roster & Multi-Level Views (0:45–1:30):**
   - Click **Regenerate Roster** (or open **Monthly Roster**). Switch between **Company-wide** (grouped by pod), **Pod-wise**, **Brand-wise**, **Process-wise**, and **Employee-wise** views.
3. **Independent Brand/Process Operating Calendars (1:30–2:15):**
   - Open **Brands & Processes** → select **VelvetSkin Co**: show `CS` (`EVERY_DAY`), `ACC` (`EXCEPT_PUBLIC_HOLIDAYS`), and `NDR` (`EXCEPT_SUNDAYS_AND_HOLIDAYS`) all under one brand, plus **NutriBloom Labs** day-specific Mon/Tue staffing overrides.
4. **Conflict Detection & Qualified Backup Resolution (2:15–3:00):**
   - Open **Conflicts & Coverage**: inspect AuraVeda's `2026-12-18` `SINGLE_RESOURCE_GAP` (`0/1` staffed). Show the qualified available backups (note inactive `EMP-032` is excluded) and click **Assign & Revalidate** to resolve the gap and watch coverage update immediately.
5. **Post-Generation Change Handling (3:00–4:15):**
   - First pin a manual edit on an employee cell in **Monthly Roster** (e.g., `EMP-005` on `2026-12-10`).
   - Open **Conflicts & Coverage** → click **Demo 1: Single-Resource Brand Outage (VitaDrop)** to preview `EMP-003` becoming unavailable on `2026-12-17`. Compare **Before vs After** metrics, toggle **Preview Auto-Repair**, and confirm the unrelated manual edit on `EMP-005` is preserved. Apply the change and then run **Demo 2: Multi-Employee Brand Outage (PulseGear Pro)** to show remaining staff evaluation.
6. **Validation & Export (4:15–4:45):**
   - Open **Monthly Roster** → click **Export Roster CSV** and **Conflicts & Coverage** → **Export Issues CSV**, then show **Settings** audit log.

---

## 3. Deployment Checklist

- [x] `npm run lint` (`tsc --noEmit`) passes cleanly
- [x] `npm test` (`vitest run`) passes all 18 scheduling & validation scenarios
- [x] `npm run build` (`vite build`) produces clean `dist/` bundle
- [x] `.env.example` contains placeholder keys only (no credentials committed)
- [x] `supabase/migrations/001_initial_schema.sql` provides full PostgreSQL schema & RLS
- [ ] Create GitHub repository & push `smart-roster-system/`
- [ ] Deploy on Vercel (optionally configure `VITE_SUPABASE_URL` + `VITE_SUPABASE_ANON_KEY`)
- [ ] Record 3–5 minute demo video & update placeholders in `README.md`
