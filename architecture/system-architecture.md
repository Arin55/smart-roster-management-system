# System Architecture Documentation

## 1. High-Level System Architecture Diagram

```mermaid
flowchart TB
  subgraph Client["Client Browser (Next.js App Router + React 19)"]
    UI["Enterprise SaaS UI\n(Tailwind CSS + Custom Primitives + Recharts)"]
    AuthCtx["AuthProvider & ToastProvider"]
    Views["Pages: Dashboard, Roster, Employees,\nBrands, Processes, Pods, Assignments,\nLeaves, Holidays, Reports, Settings"]
  end

  subgraph Server["Next.js Server Runtime (Node.js / Vercel Functions)"]
    API["REST API Routes (/api/*)\nZod Validation + RBAC Guards"]
    SVC["Domain Service Layer\n(roster.service.ts)"]
    ENG["Algorithms Engine\n• roster-generator.ts\n• coverage-validator.ts\n• backup-recommender.ts"]
    AUTH["Auth & Session Module\n(Supabase Auth SSR + HMAC Local Fallback)"]
    STORE["Unified Data Store\n(src/lib/db/store.ts)"]
  end

  subgraph Data["Persistence Layer"]
    SUPA["Supabase PostgreSQL\n(15 Normalized Tables + RLS)"]
    SUPAAUTH["Supabase Auth\n(JWT + Cookie Sessions)"]
    LOCAL["Local Persistent JSON DB\n(data/local-db.json — zero-config dev/demo)"]
  end

  UI --> AuthCtx --> Views
  Views -->|"HTTPS JSON / Cookie"| API
  API --> AUTH
  API --> SVC
  API --> STORE
  SVC --> ENG
  SVC --> STORE
  AUTH --> SUPAAUTH
  AUTH --> STORE
  STORE -->|"When Supabase env configured"| SUPA
  STORE -->|"Fallback when env omitted"| LOCAL
```

## 2. Frontend Architecture Diagram

```mermaid
flowchart LR
  Layout["src/app/layout.tsx\n(Inter Font + AppProviders)"]
  Theme["next-themes\n(Light / Dark Mode)"]
  Shell["AppShell\n(Collapsible Sidebar + Top Bar + Mobile Drawer)"]

  subgraph Modules["App Router Feature Pages"]
    Dash["/dashboard (Recharts KPIs)"]
    Ros["/roster (5-View Matrix + Conflicts + Backup Modal)"]
    Emp["/employees (CRUD + Filters + History)"]
    Brd["/brands (Single/Multi + Operating Rules)"]
    Prc["/processes & /pods & /assignments"]
    Lve["/leaves & /holidays"]
    Rep["/reports (CSV / Excel / Print)"]
    Set["/settings (DB Mode + RBAC Users)"]
  end

  Primitives["src/components/ui/primitives.tsx\n(Button, Badge, Card, Modal, Select, Skeleton)"]

  Layout --> Theme --> Shell --> Modules
  Modules --> Primitives
```

## 3. Backend Architecture Diagram

```mermaid
flowchart TD
  Req["Incoming HTTP Request"] --> Route["Next.js Route Handler\n(src/app/api/**/route.ts)"]
  Route --> Guard["requireSession() / requireRole()\n(src/lib/auth/session.ts)"]
  Guard -->|"401 / 403"| Reject["Structured JSON Error"]
  Guard -->|"Authorized"| Zod["Zod Schema Validation\n(src/lib/validations/schemas.ts)"]
  Zod -->|"400"| Reject
  Zod -->|"Valid"| Logic["Service / Algorithm Execution"]

  Logic --> Gen["generateMonthlyRoster()\n(MCF Greedy + Repair Pass)"]
  Logic --> Val["validateRoster()\n(Coverage + Hard/Soft Conflicts)"]
  Logic --> Bak["analyzeUnavailabilityImpact()\nrecommendBackups()"]

  Gen --> Persist["Store Layer (store.ts)"]
  Val --> Persist
  Bak --> Persist
  Persist --> Audit["appendActivity() -> activity_logs"]
  Persist --> Res["JSON / CSV / XLSX Response"]
```

## Architectural Decisions

- **Why Next.js (App Router) + TypeScript?** Unified full-stack codebase with strict type sharing across UI, API routes, Zod schemas, database models, and scheduling algorithms. Zero CORS overhead and instant deployment to Vercel.
- **Why Supabase PostgreSQL?** Strong relational integrity (15 normalized tables, foreign keys, unique partial indexes, `CHECK` constraints) and built-in Row Level Security (RLS) matching our 4 RBAC roles.
- **How frontend communicates with backend:** Every feature page calls REST API routes (`/api/*`) with HttpOnly cookie authentication; mutations return updated validation results (e.g., coverage `%` and related conflicts) so UI state stays synchronized with server truth.
- **How backend communicates with database:** `src/lib/db/store.ts` abstracts table reads/writes. In production (when Supabase env vars are provided) it queries Supabase PostgreSQL via `@supabase/supabase-js`. When omitted during local evaluation, it uses a persistent atomic file-backed store (`data/local-db.json`) so every CRUD, auth flow, and test works out of the box without mocking API responses.
- **How the system handles scaling:** Read endpoints use indexed foreign keys (`roster_id`, `work_date`, `employee_id`, `brand_id`). For 2×–10× growth, roster generation can be moved to an async background queue (Supabase Edge Functions / Inngest / BullMQ) partitioned per pod, and the `roster_assignments` table can be range-partitioned by month.
