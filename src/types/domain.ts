export type UserRole = "admin" | "operations_manager" | "pod_lead" | "employee";

export type EmploymentStatus = "active" | "on_leave" | "inactive";

export type AssignmentStatus = "active" | "inactive" | "ended";

export type CalendarMode =
  | "365_days"
  | "daily_excl_holidays"
  | "excl_sunday_holidays";

export type LeaveType =
  | "planned"
  | "sick"
  | "casual"
  | "emergency"
  | "comp_off";

export type LeaveStatus = "pending" | "approved" | "rejected" | "cancelled";

export type RosterStatus = "draft" | "in_review" | "published" | "archived";

export type ShiftStatus =
  | "working"
  | "weekly_off"
  | "leave"
  | "public_holiday"
  | "comp_off"
  | "unavailable";

export type ConflictSeverity = "critical" | "high" | "medium" | "low";

export type ConflictStatus = "open" | "acknowledged" | "resolved" | "ignored";

export type ConflictType =
  | "brand_no_coverage"
  | "process_understaffed"
  | "leave_conflict"
  | "weekly_off_conflict"
  | "unavailability_conflict"
  | "overlapping_assignment"
  | "holiday_rule_conflict"
  | "preference_violation"
  | "reassignment_gap";

export type ApprovalStatus = "pending" | "approved" | "changes_requested";

export const DAYS_OF_WEEK = [
  "Sunday",
  "Monday",
  "Tuesday",
  "Wednesday",
  "Thursday",
  "Friday",
  "Saturday",
] as const;

export interface Profile {
  id: string;
  email: string;
  full_name: string;
  role: UserRole;
  employee_id: string | null;
  avatar_url: string | null;
  is_active: boolean;
  created_at: string;
  updated_at: string;
}

export interface Pod {
  id: string;
  name: string;
  code: string;
  description: string | null;
  lead_employee_id: string | null;
  is_active: boolean;
  created_at: string;
  updated_at: string;
}

export interface Employee {
  id: string;
  employee_code: string;
  full_name: string;
  email: string;
  phone: string | null;
  pod_id: string | null;
  pod_lead_id: string | null;
  role: UserRole;
  status: EmploymentStatus;
  joining_date: string;
  preferred_weekly_off_day: number; // 0=Sun..6=Sat
  secondary_weekly_off_day: number | null;
  max_brands: number;
  max_hours_per_day: number;
  shift_slot: "morning" | "afternoon" | "general" | "evening";
  leave_balance: number;
  comp_off_balance: number;
  notes: string | null;
  created_at: string;
  updated_at: string;
}

export interface Brand {
  id: string;
  name: string;
  code: string;
  category: string | null;
  staffing_model: "single_resource" | "multi_resource";
  default_calendar_mode: CalendarMode;
  min_daily_staffing: number;
  pod_id: string | null;
  is_active: boolean;
  description: string | null;
  created_at: string;
  updated_at: string;
}

export interface Process {
  id: string;
  name: string;
  code: string;
  description: string | null;
  default_calendar_mode: CalendarMode;
  default_min_staffing: number;
  is_system: boolean;
  is_active: boolean;
  created_at: string;
  updated_at: string;
}

export interface EmployeeAssignment {
  id: string;
  employee_id: string;
  brand_id: string;
  process_id: string;
  is_primary: boolean;
  allocation_pct: number; // e.g., 100 or 50
  shift_slot: "morning" | "afternoon" | "general" | "evening";
  start_date: string;
  end_date: string | null;
  status: AssignmentStatus;
  created_at: string;
  updated_at: string;
}

export interface OperatingRule {
  id: string;
  brand_id: string;
  process_id: string;
  calendar_mode: CalendarMode;
  min_staffing: number;
  sunday_min_staffing: number | null;
  holiday_min_staffing: number | null;
  day_overrides: Record<string, number> | null; // {"0": 1, "6": 2}
  notes: string | null;
  is_active: boolean;
  created_at: string;
  updated_at: string;
}

export interface EmployeeAvailability {
  id: string;
  employee_id: string;
  date: string; // YYYY-MM-DD
  is_available: boolean;
  reason: string | null;
  available_from: string | null;
  available_to: string | null;
  created_at: string;
  updated_at: string;
}

export interface LeaveRequest {
  id: string;
  employee_id: string;
  leave_type: LeaveType;
  start_date: string; // YYYY-MM-DD
  end_date: string; // YYYY-MM-DD
  total_days: number;
  reason: string;
  status: LeaveStatus;
  reviewed_by: string | null;
  reviewed_at: string | null;
  review_notes: string | null;
  created_at: string;
  updated_at: string;
}

export interface PublicHoliday {
  id: string;
  name: string;
  holiday_date: string; // YYYY-MM-DD
  is_national: boolean;
  brand_ids: string[]; // empty = applies to all brands unless overridden
  description: string | null;
  created_at: string;
  updated_at: string;
}

export interface Roster {
  id: string;
  month: number; // 1..12
  year: number;
  title: string;
  status: RosterStatus;
  generated_by: string | null;
  published_by: string | null;
  published_at: string | null;
  coverage_pct: number;
  conflict_count: number;
  summary: Record<string, unknown> | null;
  created_at: string;
  updated_at: string;
}

export interface RosterAssignment {
  id: string;
  roster_id: string;
  work_date: string; // YYYY-MM-DD
  employee_id: string;
  brand_id: string | null;
  process_id: string | null;
  status: ShiftStatus;
  shift_slot: "morning" | "afternoon" | "general" | "evening";
  is_override: boolean;
  is_backup: boolean;
  replaced_employee_id: string | null;
  notes: string | null;
  created_at: string;
  updated_at: string;
}

export interface SchedulingConflict {
  id: string;
  roster_id: string;
  conflict_code: string;
  type: ConflictType;
  severity: ConflictSeverity;
  conflict_date: string; // YYYY-MM-DD
  brand_id: string | null;
  process_id: string | null;
  employee_id: string | null;
  description: string;
  suggested_resolution: string;
  is_mandatory: boolean;
  status: ConflictStatus;
  resolved_by: string | null;
  resolved_at: string | null;
  created_at: string;
  updated_at: string;
}

export interface RosterApproval {
  id: string;
  roster_id: string;
  pod_id: string | null;
  approver_id: string;
  role: UserRole;
  status: ApprovalStatus;
  comments: string | null;
  decided_at: string | null;
  created_at: string;
  updated_at: string;
}

export interface ActivityLog {
  id: string;
  actor_id: string | null;
  actor_name: string;
  action: string;
  entity_type: string;
  entity_id: string | null;
  details: Record<string, unknown> | null;
  created_at: string;
}

export interface BackupRecommendation {
  employee_id: string;
  employee_code: string;
  full_name: string;
  pod_id: string | null;
  pod_name: string;
  score: number;
  reasons: string[];
  has_same_brand: boolean;
  has_same_process: boolean;
  is_available_on_date: boolean;
  current_daily_assignments: number;
  conflicts_if_assigned: string[];
}

export interface LocalUserCredential {
  profile_id: string;
  email: string;
  password_hash: string;
}

export interface DatabaseSnapshot {
  profiles: Profile[];
  credentials: LocalUserCredential[];
  pods: Pod[];
  employees: Employee[];
  brands: Brand[];
  processes: Process[];
  employee_assignments: EmployeeAssignment[];
  operating_rules: OperatingRule[];
  employee_availability: EmployeeAvailability[];
  leaves: LeaveRequest[];
  public_holidays: PublicHoliday[];
  roster: Roster[];
  roster_assignments: RosterAssignment[];
  scheduling_conflicts: SchedulingConflict[];
  roster_approvals: RosterApproval[];
  activity_logs: ActivityLog[];
}

export interface AuthSession {
  userId: string;
  email: string;
  fullName: string;
  role: UserRole;
  employeeId: string | null;
  authMode: "supabase" | "local";
}
