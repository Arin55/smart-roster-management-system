-- =============================================================================
-- Smart Roster Management System - Initial PostgreSQL Migration (Supabase)
-- Normalized schema with 15 core tables, constraints, indexes, triggers & RLS
-- =============================================================================

CREATE EXTENSION IF NOT EXISTS "pgcrypto";

-- Helper trigger function for updated_at timestamps
CREATE OR REPLACE FUNCTION public.set_updated_at()
RETURNS TRIGGER AS $$
BEGIN
  NEW.updated_at = NOW();
  RETURN NEW;
END;
$$ LANGUAGE plpgsql;

-- -----------------------------------------------------------------------------
-- 1. pods
-- -----------------------------------------------------------------------------
CREATE TABLE IF NOT EXISTS public.pods (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  name TEXT NOT NULL UNIQUE,
  code TEXT NOT NULL UNIQUE,
  description TEXT,
  lead_employee_id UUID,
  is_active BOOLEAN NOT NULL DEFAULT TRUE,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

-- -----------------------------------------------------------------------------
-- 2. employees
-- -----------------------------------------------------------------------------
CREATE TABLE IF NOT EXISTS public.employees (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  employee_code TEXT NOT NULL UNIQUE,
  full_name TEXT NOT NULL,
  email TEXT NOT NULL UNIQUE,
  phone TEXT,
  pod_id UUID REFERENCES public.pods(id) ON DELETE SET NULL,
  pod_lead_id UUID REFERENCES public.employees(id) ON DELETE SET NULL,
  role TEXT NOT NULL DEFAULT 'employee'
    CHECK (role IN ('admin', 'operations_manager', 'pod_lead', 'employee')),
  status TEXT NOT NULL DEFAULT 'active'
    CHECK (status IN ('active', 'on_leave', 'inactive')),
  joining_date DATE NOT NULL DEFAULT CURRENT_DATE,
  preferred_weekly_off_day SMALLINT NOT NULL DEFAULT 0
    CHECK (preferred_weekly_off_day BETWEEN 0 AND 6),
  secondary_weekly_off_day SMALLINT
    CHECK (secondary_weekly_off_day IS NULL OR secondary_weekly_off_day BETWEEN 0 AND 6),
  max_brands INTEGER NOT NULL DEFAULT 3 CHECK (max_brands >= 1),
  max_hours_per_day NUMERIC(4,2) NOT NULL DEFAULT 8.00 CHECK (max_hours_per_day > 0),
  shift_slot TEXT NOT NULL DEFAULT 'general'
    CHECK (shift_slot IN ('morning', 'afternoon', 'general', 'evening')),
  leave_balance NUMERIC(5,2) NOT NULL DEFAULT 18.00 CHECK (leave_balance >= 0),
  comp_off_balance NUMERIC(5,2) NOT NULL DEFAULT 0.00 CHECK (comp_off_balance >= 0),
  notes TEXT,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

ALTER TABLE public.pods
  DROP CONSTRAINT IF EXISTS fk_pods_lead_employee,
  ADD CONSTRAINT fk_pods_lead_employee
    FOREIGN KEY (lead_employee_id) REFERENCES public.employees(id) ON DELETE SET NULL;

-- -----------------------------------------------------------------------------
-- 3. profiles (linked to Supabase Auth users)
-- -----------------------------------------------------------------------------
CREATE TABLE IF NOT EXISTS public.profiles (
  id UUID PRIMARY KEY,
  email TEXT NOT NULL UNIQUE,
  full_name TEXT NOT NULL,
  role TEXT NOT NULL DEFAULT 'employee'
    CHECK (role IN ('admin', 'operations_manager', 'pod_lead', 'employee')),
  employee_id UUID REFERENCES public.employees(id) ON DELETE SET NULL,
  avatar_url TEXT,
  is_active BOOLEAN NOT NULL DEFAULT TRUE,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

-- -----------------------------------------------------------------------------
-- 4. brands
-- -----------------------------------------------------------------------------
CREATE TABLE IF NOT EXISTS public.brands (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  name TEXT NOT NULL UNIQUE,
  code TEXT NOT NULL UNIQUE,
  category TEXT,
  staffing_model TEXT NOT NULL DEFAULT 'single_resource'
    CHECK (staffing_model IN ('single_resource', 'multi_resource')),
  default_calendar_mode TEXT NOT NULL DEFAULT 'daily_excl_holidays'
    CHECK (default_calendar_mode IN ('365_days', 'daily_excl_holidays', 'excl_sunday_holidays')),
  min_daily_staffing INTEGER NOT NULL DEFAULT 1 CHECK (min_daily_staffing >= 1),
  pod_id UUID REFERENCES public.pods(id) ON DELETE SET NULL,
  is_active BOOLEAN NOT NULL DEFAULT TRUE,
  description TEXT,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

-- -----------------------------------------------------------------------------
-- 5. processes
-- -----------------------------------------------------------------------------
CREATE TABLE IF NOT EXISTS public.processes (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  name TEXT NOT NULL UNIQUE,
  code TEXT NOT NULL UNIQUE,
  description TEXT,
  default_calendar_mode TEXT NOT NULL DEFAULT 'daily_excl_holidays'
    CHECK (default_calendar_mode IN ('365_days', 'daily_excl_holidays', 'excl_sunday_holidays')),
  default_min_staffing INTEGER NOT NULL DEFAULT 1 CHECK (default_min_staffing >= 1),
  is_system BOOLEAN NOT NULL DEFAULT FALSE,
  is_active BOOLEAN NOT NULL DEFAULT TRUE,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

-- -----------------------------------------------------------------------------
-- 6. employee_assignments (many-to-many Employee <-> Brand <-> Process)
-- -----------------------------------------------------------------------------
CREATE TABLE IF NOT EXISTS public.employee_assignments (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  employee_id UUID NOT NULL REFERENCES public.employees(id) ON DELETE CASCADE,
  brand_id UUID NOT NULL REFERENCES public.brands(id) ON DELETE CASCADE,
  process_id UUID NOT NULL REFERENCES public.processes(id) ON DELETE CASCADE,
  is_primary BOOLEAN NOT NULL DEFAULT TRUE,
  allocation_pct INTEGER NOT NULL DEFAULT 100 CHECK (allocation_pct BETWEEN 1 AND 100),
  shift_slot TEXT NOT NULL DEFAULT 'general'
    CHECK (shift_slot IN ('morning', 'afternoon', 'general', 'evening')),
  start_date DATE NOT NULL DEFAULT CURRENT_DATE,
  end_date DATE,
  status TEXT NOT NULL DEFAULT 'active'
    CHECK (status IN ('active', 'inactive', 'ended')),
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  CHECK (end_date IS NULL OR end_date >= start_date)
);

CREATE UNIQUE INDEX IF NOT EXISTS idx_unique_active_assignment
  ON public.employee_assignments (employee_id, brand_id, process_id)
  WHERE status = 'active';

-- -----------------------------------------------------------------------------
-- 7. operating_rules (brand + process specific calendars & min staffing)
-- -----------------------------------------------------------------------------
CREATE TABLE IF NOT EXISTS public.operating_rules (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  brand_id UUID NOT NULL REFERENCES public.brands(id) ON DELETE CASCADE,
  process_id UUID NOT NULL REFERENCES public.processes(id) ON DELETE CASCADE,
  calendar_mode TEXT NOT NULL
    CHECK (calendar_mode IN ('365_days', 'daily_excl_holidays', 'excl_sunday_holidays')),
  min_staffing INTEGER NOT NULL DEFAULT 1 CHECK (min_staffing >= 0),
  sunday_min_staffing INTEGER CHECK (sunday_min_staffing IS NULL OR sunday_min_staffing >= 0),
  holiday_min_staffing INTEGER CHECK (holiday_min_staffing IS NULL OR holiday_min_staffing >= 0),
  day_overrides JSONB,
  notes TEXT,
  is_active BOOLEAN NOT NULL DEFAULT TRUE,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  UNIQUE (brand_id, process_id)
);

-- -----------------------------------------------------------------------------
-- 8. employee_availability
-- -----------------------------------------------------------------------------
CREATE TABLE IF NOT EXISTS public.employee_availability (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  employee_id UUID NOT NULL REFERENCES public.employees(id) ON DELETE CASCADE,
  date DATE NOT NULL,
  is_available BOOLEAN NOT NULL DEFAULT TRUE,
  reason TEXT,
  available_from TIME,
  available_to TIME,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  UNIQUE (employee_id, date)
);

-- -----------------------------------------------------------------------------
-- 9. leaves
-- -----------------------------------------------------------------------------
CREATE TABLE IF NOT EXISTS public.leaves (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  employee_id UUID NOT NULL REFERENCES public.employees(id) ON DELETE CASCADE,
  leave_type TEXT NOT NULL
    CHECK (leave_type IN ('planned', 'sick', 'casual', 'emergency', 'comp_off')),
  start_date DATE NOT NULL,
  end_date DATE NOT NULL,
  total_days NUMERIC(4,1) NOT NULL CHECK (total_days > 0),
  reason TEXT NOT NULL,
  status TEXT NOT NULL DEFAULT 'pending'
    CHECK (status IN ('pending', 'approved', 'rejected', 'cancelled')),
  reviewed_by UUID REFERENCES public.profiles(id) ON DELETE SET NULL,
  reviewed_at TIMESTAMPTZ,
  review_notes TEXT,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  CHECK (end_date >= start_date)
);

-- -----------------------------------------------------------------------------
-- 10. public_holidays
-- -----------------------------------------------------------------------------
CREATE TABLE IF NOT EXISTS public.public_holidays (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  name TEXT NOT NULL,
  holiday_date DATE NOT NULL,
  is_national BOOLEAN NOT NULL DEFAULT TRUE,
  brand_ids UUID[] NOT NULL DEFAULT '{}',
  description TEXT,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  UNIQUE (name, holiday_date)
);

-- -----------------------------------------------------------------------------
-- 11. roster
-- -----------------------------------------------------------------------------
CREATE TABLE IF NOT EXISTS public.roster (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  month SMALLINT NOT NULL CHECK (month BETWEEN 1 AND 12),
  year INTEGER NOT NULL CHECK (year BETWEEN 2020 AND 2100),
  title TEXT NOT NULL,
  status TEXT NOT NULL DEFAULT 'draft'
    CHECK (status IN ('draft', 'in_review', 'published', 'archived')),
  generated_by UUID REFERENCES public.profiles(id) ON DELETE SET NULL,
  published_by UUID REFERENCES public.profiles(id) ON DELETE SET NULL,
  published_at TIMESTAMPTZ,
  coverage_pct NUMERIC(5,2) NOT NULL DEFAULT 0.00,
  conflict_count INTEGER NOT NULL DEFAULT 0,
  summary JSONB,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  UNIQUE (month, year)
);

-- -----------------------------------------------------------------------------
-- 12. roster_assignments
-- -----------------------------------------------------------------------------
CREATE TABLE IF NOT EXISTS public.roster_assignments (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  roster_id UUID NOT NULL REFERENCES public.roster(id) ON DELETE CASCADE,
  work_date DATE NOT NULL,
  employee_id UUID NOT NULL REFERENCES public.employees(id) ON DELETE CASCADE,
  brand_id UUID REFERENCES public.brands(id) ON DELETE SET NULL,
  process_id UUID REFERENCES public.processes(id) ON DELETE SET NULL,
  status TEXT NOT NULL
    CHECK (status IN ('working', 'weekly_off', 'leave', 'public_holiday', 'comp_off', 'unavailable')),
  shift_slot TEXT NOT NULL DEFAULT 'general'
    CHECK (shift_slot IN ('morning', 'afternoon', 'general', 'evening')),
  is_override BOOLEAN NOT NULL DEFAULT FALSE,
  is_backup BOOLEAN NOT NULL DEFAULT FALSE,
  replaced_employee_id UUID REFERENCES public.employees(id) ON DELETE SET NULL,
  notes TEXT,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

-- -----------------------------------------------------------------------------
-- 13. scheduling_conflicts
-- -----------------------------------------------------------------------------
CREATE TABLE IF NOT EXISTS public.scheduling_conflicts (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  roster_id UUID NOT NULL REFERENCES public.roster(id) ON DELETE CASCADE,
  conflict_code TEXT NOT NULL,
  type TEXT NOT NULL CHECK (type IN (
    'brand_no_coverage',
    'process_understaffed',
    'leave_conflict',
    'weekly_off_conflict',
    'unavailability_conflict',
    'overlapping_assignment',
    'holiday_rule_conflict',
    'preference_violation',
    'reassignment_gap'
  )),
  severity TEXT NOT NULL CHECK (severity IN ('critical', 'high', 'medium', 'low')),
  conflict_date DATE NOT NULL,
  brand_id UUID REFERENCES public.brands(id) ON DELETE SET NULL,
  process_id UUID REFERENCES public.processes(id) ON DELETE SET NULL,
  employee_id UUID REFERENCES public.employees(id) ON DELETE SET NULL,
  description TEXT NOT NULL,
  suggested_resolution TEXT NOT NULL,
  is_mandatory BOOLEAN NOT NULL DEFAULT TRUE,
  status TEXT NOT NULL DEFAULT 'open'
    CHECK (status IN ('open', 'acknowledged', 'resolved', 'ignored')),
  resolved_by UUID REFERENCES public.profiles(id) ON DELETE SET NULL,
  resolved_at TIMESTAMPTZ,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

-- -----------------------------------------------------------------------------
-- 14. roster_approvals
-- -----------------------------------------------------------------------------
CREATE TABLE IF NOT EXISTS public.roster_approvals (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  roster_id UUID NOT NULL REFERENCES public.roster(id) ON DELETE CASCADE,
  pod_id UUID REFERENCES public.pods(id) ON DELETE SET NULL,
  approver_id UUID NOT NULL REFERENCES public.profiles(id) ON DELETE CASCADE,
  role TEXT NOT NULL
    CHECK (role IN ('admin', 'operations_manager', 'pod_lead', 'employee')),
  status TEXT NOT NULL DEFAULT 'pending'
    CHECK (status IN ('pending', 'approved', 'changes_requested')),
  comments TEXT,
  decided_at TIMESTAMPTZ,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

-- -----------------------------------------------------------------------------
-- 15. activity_logs
-- -----------------------------------------------------------------------------
CREATE TABLE IF NOT EXISTS public.activity_logs (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  actor_id UUID REFERENCES public.profiles(id) ON DELETE SET NULL,
  actor_name TEXT NOT NULL,
  action TEXT NOT NULL,
  entity_type TEXT NOT NULL,
  entity_id TEXT,
  details JSONB,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

-- -----------------------------------------------------------------------------
-- Indexes for query performance
-- -----------------------------------------------------------------------------
CREATE INDEX IF NOT EXISTS idx_employees_pod ON public.employees(pod_id);
CREATE INDEX IF NOT EXISTS idx_employees_status ON public.employees(status);
CREATE INDEX IF NOT EXISTS idx_assignments_employee ON public.employee_assignments(employee_id);
CREATE INDEX IF NOT EXISTS idx_assignments_brand ON public.employee_assignments(brand_id);
CREATE INDEX IF NOT EXISTS idx_assignments_process ON public.employee_assignments(process_id);
CREATE INDEX IF NOT EXISTS idx_operating_rules_brand ON public.operating_rules(brand_id);
CREATE INDEX IF NOT EXISTS idx_leaves_employee_dates ON public.leaves(employee_id, start_date, end_date);
CREATE INDEX IF NOT EXISTS idx_leaves_status ON public.leaves(status);
CREATE INDEX IF NOT EXISTS idx_holidays_date ON public.public_holidays(holiday_date);
CREATE INDEX IF NOT EXISTS idx_roster_assignments_lookup ON public.roster_assignments(roster_id, work_date);
CREATE INDEX IF NOT EXISTS idx_roster_assignments_employee ON public.roster_assignments(employee_id, work_date);
CREATE INDEX IF NOT EXISTS idx_roster_assignments_brand ON public.roster_assignments(brand_id, work_date);
CREATE INDEX IF NOT EXISTS idx_conflicts_roster_status ON public.scheduling_conflicts(roster_id, status);
CREATE INDEX IF NOT EXISTS idx_activity_logs_created ON public.activity_logs(created_at DESC);

-- -----------------------------------------------------------------------------
-- updated_at triggers
-- -----------------------------------------------------------------------------
DO $$
DECLARE
  tbl TEXT;
BEGIN
  FOREACH tbl IN ARRAY ARRAY[
    'pods', 'employees', 'profiles', 'brands', 'processes',
    'employee_assignments', 'operating_rules', 'employee_availability',
    'leaves', 'public_holidays', 'roster', 'roster_assignments',
    'scheduling_conflicts', 'roster_approvals'
  ] LOOP
    EXECUTE format('DROP TRIGGER IF EXISTS trg_%I_updated_at ON public.%I;', tbl, tbl);
    EXECUTE format(
      'CREATE TRIGGER trg_%I_updated_at BEFORE UPDATE ON public.%I FOR EACH ROW EXECUTE FUNCTION public.set_updated_at();',
      tbl, tbl
    );
  END LOOP;
END $$;

-- -----------------------------------------------------------------------------
-- Row Level Security (RLS) Policies
-- -----------------------------------------------------------------------------
CREATE OR REPLACE FUNCTION public.current_user_role()
RETURNS TEXT AS $$
  SELECT role FROM public.profiles WHERE id = auth.uid();
$$ LANGUAGE sql STABLE SECURITY DEFINER;

CREATE OR REPLACE FUNCTION public.is_ops_or_admin()
RETURNS BOOLEAN AS $$
  SELECT COALESCE(public.current_user_role() IN ('admin', 'operations_manager'), FALSE);
$$ LANGUAGE sql STABLE SECURITY DEFINER;

ALTER TABLE public.profiles ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.pods ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.employees ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.brands ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.processes ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.employee_assignments ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.operating_rules ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.employee_availability ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.leaves ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.public_holidays ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.roster ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.roster_assignments ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.scheduling_conflicts ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.roster_approvals ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.activity_logs ENABLE ROW LEVEL SECURITY;

-- Profiles: users can view their own, admins/ops can view all
CREATE POLICY "profiles_select" ON public.profiles FOR SELECT
  USING (auth.uid() = id OR public.is_ops_or_admin());
CREATE POLICY "profiles_update_admin" ON public.profiles FOR UPDATE
  USING (public.current_user_role() = 'admin');

-- Reference org tables: authenticated read, admin/ops write
CREATE POLICY "pods_read" ON public.pods FOR SELECT TO authenticated USING (TRUE);
CREATE POLICY "pods_write" ON public.pods FOR ALL USING (public.is_ops_or_admin());

CREATE POLICY "employees_read" ON public.employees FOR SELECT TO authenticated USING (TRUE);
CREATE POLICY "employees_write" ON public.employees FOR ALL USING (public.is_ops_or_admin());

CREATE POLICY "brands_read" ON public.brands FOR SELECT TO authenticated USING (TRUE);
CREATE POLICY "brands_write" ON public.brands FOR ALL USING (public.is_ops_or_admin());

CREATE POLICY "processes_read" ON public.processes FOR SELECT TO authenticated USING (TRUE);
CREATE POLICY "processes_write" ON public.processes FOR ALL USING (public.is_ops_or_admin());

CREATE POLICY "assignments_read" ON public.employee_assignments FOR SELECT TO authenticated USING (TRUE);
CREATE POLICY "assignments_write" ON public.employee_assignments FOR ALL USING (public.is_ops_or_admin());

CREATE POLICY "operating_rules_read" ON public.operating_rules FOR SELECT TO authenticated USING (TRUE);
CREATE POLICY "operating_rules_write" ON public.operating_rules FOR ALL USING (public.is_ops_or_admin());

CREATE POLICY "availability_read" ON public.employee_availability FOR SELECT TO authenticated USING (TRUE);
CREATE POLICY "availability_write" ON public.employee_availability FOR ALL
  USING (
    public.is_ops_or_admin()
    OR employee_id = (SELECT employee_id FROM public.profiles WHERE id = auth.uid())
  );

-- Leaves: employees see own, pod leads see pod, ops/admin see all
CREATE POLICY "leaves_select" ON public.leaves FOR SELECT USING (
  public.is_ops_or_admin()
  OR employee_id = (SELECT employee_id FROM public.profiles WHERE id = auth.uid())
  OR (
    public.current_user_role() = 'pod_lead'
    AND employee_id IN (
      SELECT e.id FROM public.employees e
      JOIN public.employees lead ON e.pod_id = lead.pod_id
      JOIN public.profiles p ON p.employee_id = lead.id
      WHERE p.id = auth.uid()
    )
  )
);
CREATE POLICY "leaves_insert" ON public.leaves FOR INSERT WITH CHECK (
  public.is_ops_or_admin()
  OR employee_id = (SELECT employee_id FROM public.profiles WHERE id = auth.uid())
);
CREATE POLICY "leaves_update" ON public.leaves FOR UPDATE USING (
  public.is_ops_or_admin()
  OR public.current_user_role() = 'pod_lead'
  OR employee_id = (SELECT employee_id FROM public.profiles WHERE id = auth.uid())
);

CREATE POLICY "holidays_read" ON public.public_holidays FOR SELECT TO authenticated USING (TRUE);
CREATE POLICY "holidays_write" ON public.public_holidays FOR ALL USING (public.is_ops_or_admin());

CREATE POLICY "roster_read" ON public.roster FOR SELECT TO authenticated USING (TRUE);
CREATE POLICY "roster_write" ON public.roster FOR ALL USING (public.is_ops_or_admin());

CREATE POLICY "roster_assignments_read" ON public.roster_assignments FOR SELECT TO authenticated USING (TRUE);
CREATE POLICY "roster_assignments_write" ON public.roster_assignments FOR ALL USING (public.is_ops_or_admin());

CREATE POLICY "conflicts_read" ON public.scheduling_conflicts FOR SELECT TO authenticated USING (TRUE);
CREATE POLICY "conflicts_write" ON public.scheduling_conflicts FOR ALL USING (public.is_ops_or_admin());

CREATE POLICY "approvals_read" ON public.roster_approvals FOR SELECT TO authenticated USING (TRUE);
CREATE POLICY "approvals_write" ON public.roster_approvals FOR ALL
  USING (public.is_ops_or_admin() OR public.current_user_role() = 'pod_lead');

CREATE POLICY "activity_logs_read" ON public.activity_logs FOR SELECT TO authenticated USING (TRUE);
CREATE POLICY "activity_logs_insert" ON public.activity_logs FOR INSERT TO authenticated WITH CHECK (TRUE);
