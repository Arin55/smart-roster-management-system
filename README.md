# Smart Roster Management System

A full-stack, database-driven Workforce & Roster Management SaaS application built for the **DataStraw Tech Internship Assessment**.

Designed for multi-brand D2C CX & operations teams managing **30+ employees** across **single-resource (~80%) and multi-resource (~20%) brands**, operational pods, configurable processes (`CS`, `ACC`, `RET`, `NDR`, and custom processes), brand-specific calendars, leaves, comp-offs, public holidays, deterministic monthly roster generation, conflict detection, and backup replacement recommendations.

---

## Key Features

- **Constraint-Based Roster Engine** — Deterministic **Most-Constrained-First (MCF) Greedy + Repair Pass** algorithm that prioritizes mandatory client coverage over employee preferences, fairly balances workload, and **never silently outputs an invalid roster**.
- **Comprehensive Conflict Detection** — Detects `brand_no_coverage`, `process_understaffed`, `leave_conflict`, `unavailability_conflict`, `holiday_rule_conflict`, `overlapping_assignment`, and `weekly_off_conflict` (clearly separating **Mandatory** violations from **Preference** overrides).
- **5 Interactive Roster Views** — Company-wide, Pod-wise, Brand-wise (with coverage stats), Process-wise, and Employee-wise monthly calendar matrix with click-to-edit + live revalidation.
- **Change Management & Backup Recommender** — Simulates/handles employee unavailability, calculates exact brand/process gaps, scores compatible backups (0–100) with conflict warnings, and supports one-click replacement approval + roster revalidation.
- **Role-Based Access Control (RBAC)** — Enforced on backend APIs and Supabase RLS across 4 roles: `Admin`, `Operations Manager`, `Pod Lead`, and `Employee`.
- **Full CRUD Modules** — Employees (with search, pod/brand/process filters, pagination & roster history), Brands & Operating Rules, Processes (including custom), Pods, Many-to-Many Assignments, Leaves & Comp-Offs, Public Holidays (national & brand-specific).
- **Analytics Dashboard & Exports** — Live database-driven Recharts visualizations, 7 report types with **CSV**, **Excel (`.xlsx`)**, and **Print-Friendly** exports.
- **Enterprise SaaS UI** — Clean Linear/Stripe/Notion-inspired design, collapsible sidebar, light & dark mode, modal dialogs, toast notifications, loading skeletons, and responsive mobile drawer.

---

## Technology Stack

| Layer | Technology |
| --- | --- |
| Frontend | Next.js 15 (App Router), React 19, TypeScript, Tailwind CSS, Lucide Icons, Recharts |
| Backend | Next.js REST API Routes (`/api/*`), TypeScript, Zod Validation, Domain Services |
| Scheduling | Deterministic MCF Greedy + Repair Pass Engine (`src/algorithms/`) |
| Database | Supabase PostgreSQL (15 normalized tables, RLS, migrations, seed SQL) + zero-config Local Persistent Mode (`data/local-db.json`) |
| Auth | Supabase Auth (`@supabase/ssr`) + PBKDF2/HMAC-SHA256 HttpOnly cookie fallback |
| Exports | SheetJS (`xlsx`) for Excel, RFC-4180 CSV, print CSS |
| Testing | Vitest (unit & scenario integration tests) |
| Deployment | GitHub → Vercel + Supabase |

---

## Sample Dataset (Seed Data)

- **32 Employees** distributed across **4 Operational Pods** (`Pod Alpha`, `Pod Beta`, `Pod Gamma`, `Pod Delta`) with dedicated Pod Leads and varied weekly-off days (Sun–Sat).
- **15 D2C Brands**:
  - **12 Single-Resource Brands (80%)** — 1 dedicated primary employee manages all processes for the brand.
  - **3 Multi-Resource Brands (20%)** — `Aura Botanics` (3 staff, min 2 CS Mon–Sat), `Urban Loom` (3 staff, overlapping CS/ACC/NDR), `VoltCraft Audio` (2 staff, overlapping CS+NDR).
- **4 Core Processes** — `CS`, `ACC`, `RET`, `NDR` (admins can add custom processes dynamically).
- **3 Operating Calendar Modes** — `365_days`, `daily_excl_holidays`, and `excl_sunday_holidays` with per-brand/per-process minimum staffing & Sunday/holiday overrides.
- **Public Holidays** (2026 & 2027), including national holidays (Christmas, New Year, Republic Day, Independence Day, Diwali) and brand-specific inventory pauses.
- **Sample Leaves, Comp-Offs & Unavailability** — Including realistic conflict triggers (e.g., `Aarav Mehta`, dedicated to single-resource `Solis Skincare`, on sick leave Dec 16–17).

---

## Demo Credentials (Local Evaluation Mode)

| Role | Email | Password | Permissions |
| --- | --- | --- | --- |
| **Admin** | `admin@datastraw.demo` | `Admin@123` | Full access, user roles, system reset |
| **Operations Manager** | `ops@datastraw.demo` | `Ops@123` | Manage org, approve leaves, generate & publish rosters |
| **Pod Lead (Pod Alpha)** | `ananya.sharma@datastraw.demo` | `Lead@123` | Review pod roster, edit pod shifts, review pod leaves |
| **Employee (Solis Skincare)** | `aarav.mehta@datastraw.demo` | `Emp@123` | Personal roster view, apply for leave, view offs |

---

## Architecture Documentation

All 13 Mermaid diagrams and detailed explanations live in [`/architecture`](./architecture):

1. [`architecture/system-architecture.md`](./architecture/system-architecture.md) — High-Level System, Frontend & Backend Architecture
2. [`architecture/database-er-diagram.md`](./architecture/database-er-diagram.md) — Complete 15-Table Normalized PostgreSQL ER Diagram
3. [`architecture/data-flow.md`](./architecture/data-flow.md) — DFD Level 0 & Level 1
4. [`architecture/uml-diagrams.md`](./architecture/uml-diagrams.md) — Use Case, Class, Sequence (Roster Generation) & Auth Flow
5. [`architecture/scheduling-engine.md`](./architecture/scheduling-engine.md) — Scheduling Algorithm & Conflict Detection Flowcharts
6. [`architecture/deployment.md`](./architecture/deployment.md) — Deployment Architecture & Vercel/Supabase Guide

---

## Local Setup & Running

```bash
# 1. Install dependencies
npm install

# 2. (Optional) Configure environment variables for Supabase PostgreSQL + Auth
cp .env.example .env.local
# Fill NEXT_PUBLIC_SUPABASE_URL, NEXT_PUBLIC_SUPABASE_ANON_KEY, SUPABASE_SERVICE_ROLE_KEY
# If omitted, the app runs automatically in Local Persistent Mode (data/local-db.json)
# with real PBKDF2 password hashing and HMAC-signed HttpOnly session cookies.

# 3. Run development server
npm run dev

# 4. Run typecheck, automated tests, and production build
npm run typecheck
npm test
npm run build
```

### Supabase PostgreSQL Setup (Production)

1. Create a new Supabase project.
2. Open **SQL Editor** and execute [`supabase/migrations/001_initial_schema.sql`](./supabase/migrations/001_initial_schema.sql).
3. Execute [`supabase/seed.sql`](./supabase/seed.sql).
4. Create matching users in **Supabase Auth** (`admin@datastraw.demo`, etc.) with IDs linked to `public.profiles`.
5. Add the Supabase environment variables to Vercel (see `.env.example`) and deploy.

---

## Assessment Questions — How I Think

### 1. How did you model employees, brands, processes, pods, and their relationships?
I used a fully normalized 15-table relational PostgreSQL schema with **zero hardcoded relationships**:
- `pods` group both `employees` and `brands` and reference a `lead_employee_id`.
- `employees` and `brands` and `processes` are decoupled via the many-to-many join table **`employee_assignments`** (`employee_id`, `brand_id`, `process_id`, `is_primary`, `allocation_pct`, `shift_slot`, `start_date`, `end_date`, `status`). This naturally models 1-to-1 dedicated specialists, employees working across multiple brands/processes, and multiple employees sharing the same process.
- **`operating_rules`** is keyed uniquely by `(brand_id, process_id)` so a single brand can run `CS` 365 days/year while its `RET` process operates Mon–Sat excluding holidays. This cleanly separates **brand operating calendars** from **individual employee schedules** (`roster_assignments`).

### 2. How does your system generate a roster and determine whether it satisfies the required constraints?
`generateMonthlyRoster()` uses a **deterministic Most-Constrained-First (MCF) greedy algorithm with a repair pass**:
1. Hard constraints (approved leaves, approved comp-offs, marked unavailability) are locked first.
2. For each day, active `(brand, process)` operating rules with `required > 0` are sorted by **slack** (`available candidates - required`), single-resource priority, calendar strictness, and code tie-breakers.
3. **Pass 1A** assigns eligible employees NOT on their preferred weekly off, scored by primary ownership, shift consistency, fairness (lowest shifts worked so far), and consecutive-days cap.
4. **Pass 1B** handles mandatory coverage overrides on preferred weekly offs only if Pass 1A cannot satisfy demand.
5. **Pass 2 (Repair)** checks same-pod float specialists and Pod Leads trained on the same process to cover remaining gaps without pulling dedicated agents off single-resource brands.
6. Finally, `validateRoster()` audits every rule, day, leave, holiday, shift compatibility, max-brand cap, and weekly-off preference, producing an exact `coverage_pct` and structured conflict list.

### 3. How do you handle the difference between single-resource brands and brands with multiple employees?
Every brand has a `staffing_model` (`single_resource` vs `multi_resource`) alongside its explicit `operating_rules` and `employee_assignments`. Single-resource brands have zero slack (`candidates - required = 0`), so the MCF scheduler processes them **first**. On multi-resource brands (like `Aura Botanics` and `Urban Loom`), weekly offs rotate across teammates while preserving minimum staffing (e.g., 2 CS agents Mon–Sat). On single-resource brands operating 365 days, mandatory coverage overrides preferred weekly offs when no backup is scheduled and logs a transparent `preference_violation` notice instead of silently leaving the brand dark.

### 4. What happens when an employee manages all processes for a brand but is unavailable on a required working day?
1. Leaving/marking unavailable updates `roster_assignments` to `leave`/`unavailable` and immediately triggers `revalidateRosterAndPersist()`.
2. The validator raises a **`CRITICAL` (`brand_no_coverage`)** conflict naming the brand, process, date, and single-resource impact.
3. The **Backup Recommender** (`analyzeUnavailabilityImpact()` + `recommendBackups()`) calculates `before -> after` staffing for every affected process, ranks every other active employee (0–100) by brand/process certification, same pod, float/lead role, daily capacity, and availability, surfaces any conflicts (e.g., preferred off), and lets the Operations Manager approve a replacement with one click—automatically revalidating the roster.

### 5. How are conflicting requirements or insufficient staffing handled?
Constraints are strictly tiered:
- **Mandatory (Hard)**: Client coverage minimums, approved leaves/comp-offs, unavailability, brand holiday rules, incompatible shifts (`morning` + `evening` same day), and daily brand caps.
- **Preferences (Soft)**: Preferred weekly-off day, primary assignee affinity, workload balance.
The engine never hides failures or emits silent invalid rosters. Every conflict is persisted to `scheduling_conflicts` with a code, severity (`critical` | `high` | `medium` | `low`), `is_mandatory` flag, explanation, and suggested resolution. Publishing is blocked (`409 Conflict`) if critical conflicts exist unless explicitly overridden by an Operations Manager/Admin.

### 6. Which parts of the process did you automate, and which did you leave under human control? Why?
- **Automated**: Monthly roster generation, fairness/load balancing, weekly-off rotation on multi-resource teams, holiday/calendar evaluation, real-time conflict detection, post-leave impact calculation & revalidation, and backup candidate ranking.
- **Human Control**: Approving/rejecting leaves, overriding published rosters, choosing which recommended backup takes a gap shift (because only humans know soft context like client sensitivity or agent fatigue), changing client SLA rules, and final roster publication.

### 7. How would you scale the system if employees and brands doubled?
1. Move `generateMonthlyRoster()` to an asynchronous background job queue (Inngest / BullMQ / Supabase Edge Functions) partitioned per **Pod**, returning a job status polled or pushed via Supabase Realtime.
2. Range-partition `roster_assignments` by month (`PARTITION BY RANGE (work_date)`) and add covering indexes on `(roster_id, brand_id, work_date)`.
3. Introduce a true **constraint solver** (Google OR-Tools CP-SAT microservice) for cross-pod global optimization when balancing hundreds of multi-skilled agents simultaneously.
4. Paginate and virtualize the company-wide roster matrix on the frontend (`@tanstack/react-virtual`).

### 8. What would you improve with one additional week?
1. **OR-Tools CP-SAT Solver Comparison**: Offer "Generate Plan A (Greedy MCF)" vs "Generate Plan B (CP-SAT Optimal)" side-by-side comparison metrics (coverage %, fairness variance, preference overrides).
2. **Real-Time Notifications**: Email/Slack webhooks when a published roster changes, a leave creates a critical gap, or a backup shift is assigned.
3. **Shift Swapping Workflow**: Self-service peer shift-swap requests between same-process employees with automatic constraint pre-check before Pod Lead sign-off.
4. **Playwright E2E Suite & CI Pipeline**: Automated end-to-end browser verification across all 4 roles on every PR.
