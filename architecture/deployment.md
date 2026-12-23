# Deployment Architecture

## 13. Deployment Architecture Diagram

```mermaid
flowchart TB
  Dev["Developer / CI"] -->|"git push main"| GH["GitHub Repository"]
  GH -->|"Auto Deploy"| Vercel["Vercel Platform\n(Next.js 15 Edge + Node.js Serverless)"]

  subgraph Env["Production Environment"]
    Vercel --> App["Next.js App Router\n(SSR Pages + REST API Routes)"]
    App -->|"HTTPS / Service Key + Anon Key"| SupaDB["Supabase Managed PostgreSQL\n(15 Tables + Indexes + RLS)"]
    App -->|"HTTPS / JWT"| SupaAuth["Supabase Auth"]
  end

  Users["Operations Managers,\nPod Leads, Employees"] -->|"HTTPS"| Vercel
```

## Deployment Checklist

1. **Create Supabase Project**: Run [`supabase/migrations/001_initial_schema.sql`](../supabase/migrations/001_initial_schema.sql) in the Supabase SQL Editor, then run `supabase/seed.sql`.
2. **Push to GitHub**: Commit repository (`.env.local` and `data/local-db.json` are excluded via `.gitignore`).
3. **Import in Vercel**:
   - Framework Preset: **Next.js**
   - Configure environment variables from `.env.example`:
     - `NEXT_PUBLIC_SUPABASE_URL`
     - `NEXT_PUBLIC_SUPABASE_ANON_KEY`
     - `SUPABASE_SERVICE_ROLE_KEY`
     - `SESSION_SECRET`
     - `NEXT_PUBLIC_APP_URL`
4. **Verify**: Sign in, generate a monthly roster, approve a leave, and verify CSV/Excel export.

> Note: When deployed *without* Supabase credentials, Vercel serverless filesystems are ephemeral; always attach Supabase PostgreSQL for persistent production multi-user usage.
