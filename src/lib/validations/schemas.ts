import { z } from "zod";

export const calendarModeSchema = z.enum([
  "365_days",
  "daily_excl_holidays",
  "excl_sunday_holidays",
]);

export const shiftSlotSchema = z.enum([
  "morning",
  "afternoon",
  "general",
  "evening",
]);

export const roleSchema = z.enum([
  "admin",
  "operations_manager",
  "pod_lead",
  "employee",
]);

export const employeeCreateSchema = z.object({
  employee_code: z.string().min(2).max(20).optional(),
  full_name: z.string().min(2).max(120),
  email: z.string().email(),
  phone: z.string().max(30).nullable().optional(),
  pod_id: z.string().nullable().optional(),
  pod_lead_id: z.string().nullable().optional(),
  role: roleSchema.default("employee"),
  status: z.enum(["active", "on_leave", "inactive"]).default("active"),
  joining_date: z.string().regex(/^\d{4}-\d{2}-\d{2}$/),
  preferred_weekly_off_day: z.number().int().min(0).max(6).default(0),
  secondary_weekly_off_day: z.number().int().min(0).max(6).nullable().optional(),
  max_brands: z.number().int().min(1).max(10).default(3),
  max_hours_per_day: z.number().positive().max(16).default(8),
  shift_slot: shiftSlotSchema.default("general"),
  leave_balance: z.number().min(0).max(60).default(16),
  comp_off_balance: z.number().min(0).max(30).default(0),
  notes: z.string().max(500).nullable().optional(),
});

export const employeeUpdateSchema = employeeCreateSchema.partial();

export const brandCreateSchema = z.object({
  name: z.string().min(2).max(120),
  code: z.string().min(2).max(12).transform((s) => s.toUpperCase()),
  category: z.string().max(80).nullable().optional(),
  staffing_model: z.enum(["single_resource", "multi_resource"]).default("single_resource"),
  default_calendar_mode: calendarModeSchema.default("daily_excl_holidays"),
  min_daily_staffing: z.number().int().min(1).max(50).default(1),
  pod_id: z.string().nullable().optional(),
  is_active: z.boolean().default(true),
  description: z.string().max(500).nullable().optional(),
});

export const brandUpdateSchema = brandCreateSchema.partial();

export const processCreateSchema = z.object({
  name: z.string().min(2).max(120),
  code: z.string().min(2).max(12).transform((s) => s.toUpperCase()),
  description: z.string().max(500).nullable().optional(),
  default_calendar_mode: calendarModeSchema.default("daily_excl_holidays"),
  default_min_staffing: z.number().int().min(1).max(50).default(1),
  is_active: z.boolean().default(true),
});

export const processUpdateSchema = processCreateSchema.partial();

export const podCreateSchema = z.object({
  name: z.string().min(2).max(100),
  code: z.string().min(2).max(16).transform((s) => s.toUpperCase()),
  description: z.string().max(500).nullable().optional(),
  lead_employee_id: z.string().nullable().optional(),
  is_active: z.boolean().default(true),
});

export const podUpdateSchema = podCreateSchema.partial();

export const assignmentCreateSchema = z.object({
  employee_id: z.string().min(1),
  brand_id: z.string().min(1),
  process_id: z.string().min(1),
  is_primary: z.boolean().default(true),
  allocation_pct: z.number().int().min(1).max(100).default(100),
  shift_slot: shiftSlotSchema.default("general"),
  start_date: z.string().regex(/^\d{4}-\d{2}-\d{2}$/),
  end_date: z.string().regex(/^\d{4}-\d{2}-\d{2}$/).nullable().optional(),
  status: z.enum(["active", "inactive", "ended"]).default("active"),
});

export const operatingRuleSchema = z.object({
  brand_id: z.string().min(1),
  process_id: z.string().min(1),
  calendar_mode: calendarModeSchema,
  min_staffing: z.number().int().min(0).max(50),
  sunday_min_staffing: z.number().int().min(0).max(50).nullable().optional(),
  holiday_min_staffing: z.number().int().min(0).max(50).nullable().optional(),
  notes: z.string().max(400).nullable().optional(),
  is_active: z.boolean().default(true),
});

export const leaveCreateSchema = z.object({
  employee_id: z.string().min(1),
  leave_type: z.enum(["planned", "sick", "casual", "emergency", "comp_off"]),
  start_date: z.string().regex(/^\d{4}-\d{2}-\d{2}$/),
  end_date: z.string().regex(/^\d{4}-\d{2}-\d{2}$/),
  reason: z.string().min(3).max(500),
});

export const leaveReviewSchema = z.object({
  status: z.enum(["approved", "rejected", "cancelled"]),
  review_notes: z.string().max(500).optional(),
});

export const holidayCreateSchema = z.object({
  name: z.string().min(2).max(120),
  holiday_date: z.string().regex(/^\d{4}-\d{2}-\d{2}$/),
  is_national: z.boolean().default(true),
  brand_ids: z.array(z.string()).default([]),
  description: z.string().max(400).nullable().optional(),
});

export const rosterGenerateSchema = z.object({
  month: z.number().int().min(1).max(12),
  year: z.number().int().min(2024).max(2035),
  title: z.string().max(150).optional(),
});

export const rosterEditCellSchema = z.object({
  roster_id: z.string().min(1),
  work_date: z.string().regex(/^\d{4}-\d{2}-\d{2}$/),
  employee_id: z.string().min(1),
  brand_id: z.string().nullable().optional(),
  process_id: z.string().nullable().optional(),
  status: z.enum([
    "working",
    "weekly_off",
    "leave",
    "public_holiday",
    "comp_off",
    "unavailable",
  ]),
  shift_slot: shiftSlotSchema.optional(),
  notes: z.string().max(400).nullable().optional(),
  is_backup: z.boolean().optional(),
  replaced_employee_id: z.string().nullable().optional(),
});

export const availabilityCreateSchema = z.object({
  employee_id: z.string().min(1),
  date: z.string().regex(/^\d{4}-\d{2}-\d{2}$/),
  is_available: z.boolean(),
  reason: z.string().max(400).nullable().optional(),
});

export const loginSchema = z.object({
  email: z.string().email(),
  password: z.string().min(1),
});
