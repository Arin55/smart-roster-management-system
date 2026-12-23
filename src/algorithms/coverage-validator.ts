import type {
  Brand,
  ConflictSeverity,
  ConflictType,
  DatabaseSnapshot,
  Employee,
  EmployeeAssignment,
  OperatingRule,
  Process,
  PublicHoliday,
  RosterAssignment,
  SchedulingConflict,
} from "@/types/domain";
import { dateInRange, getDayOfWeek, getMonthDates } from "@/lib/utils/dates";
import { generateId } from "@/lib/utils/cn";

export function isHolidayForBrand(
  dateStr: string,
  brandId: string,
  holidays: PublicHoliday[]
): PublicHoliday | null {
  for (const h of holidays) {
    if (h.holiday_date !== dateStr) continue;
    if (!h.brand_ids || h.brand_ids.length === 0) return h;
    if (h.brand_ids.includes(brandId)) return h;
  }
  return null;
}

export function doesRuleOperateOnDate(
  rule: OperatingRule,
  dateStr: string,
  holidays: PublicHoliday[]
): boolean {
  const dow = getDayOfWeek(dateStr);
  const holiday = isHolidayForBrand(dateStr, rule.brand_id, holidays);

  if (rule.day_overrides && dateStr in rule.day_overrides) {
    return rule.day_overrides[dateStr] > 0;
  }
  if (rule.day_overrides && String(dow) in rule.day_overrides) {
    return rule.day_overrides[String(dow)] > 0;
  }

  switch (rule.calendar_mode) {
    case "365_days":
      return true;
    case "daily_excl_holidays":
      return !holiday;
    case "excl_sunday_holidays":
      return dow !== 0 && !holiday;
    default:
      return true;
  }
}

export function getRequiredStaffing(
  rule: OperatingRule,
  dateStr: string,
  holidays: PublicHoliday[]
): number {
  if (!rule.is_active) return 0;

  if (rule.day_overrides && dateStr in rule.day_overrides) {
    return Math.max(0, rule.day_overrides[dateStr]);
  }

  const dow = getDayOfWeek(dateStr);
  const holiday = isHolidayForBrand(dateStr, rule.brand_id, holidays);

  if (rule.calendar_mode === "daily_excl_holidays" && holiday) {
    return 0;
  }
  if (rule.calendar_mode === "excl_sunday_holidays" && (dow === 0 || holiday)) {
    return 0;
  }

  if (holiday && rule.holiday_min_staffing !== null && rule.holiday_min_staffing !== undefined) {
    return Math.max(0, rule.holiday_min_staffing);
  }
  if (dow === 0 && rule.sunday_min_staffing !== null && rule.sunday_min_staffing !== undefined) {
    return Math.max(0, rule.sunday_min_staffing);
  }
  if (rule.day_overrides && String(dow) in rule.day_overrides) {
    return Math.max(0, rule.day_overrides[String(dow)]);
  }
  return Math.max(0, rule.min_staffing);
}

export interface ValidationResult {
  conflicts: SchedulingConflict[];
  coveragePct: number;
  totalRequiredSlots: number;
  satisfiedRequiredSlots: number;
  brandCoverage: Array<{
    brandId: string;
    brandName: string;
    brandCode: string;
    staffingModel: string;
    requiredSlots: number;
    coveredSlots: number;
    coveragePct: number;
    gapDays: number;
  }>;
  processCoverage: Array<{
    processId: string;
    processName: string;
    processCode: string;
    requiredSlots: number;
    coveredSlots: number;
    coveragePct: number;
  }>;
  severityCounts: Record<ConflictSeverity, number>;
}

function makeConflict(params: {
  rosterId: string;
  seq: number;
  type: ConflictType;
  severity: ConflictSeverity;
  date: string;
  brandId: string | null;
  processId: string | null;
  employeeId: string | null;
  description: string;
  suggestedResolution: string;
  isMandatory: boolean;
}): SchedulingConflict {
  const now = new Date().toISOString();
  return {
    id: generateId(),
    roster_id: params.rosterId,
    conflict_code: `CNF-${String(params.seq).padStart(4, "0")}`,
    type: params.type,
    severity: params.severity,
    conflict_date: params.date,
    brand_id: params.brandId,
    process_id: params.processId,
    employee_id: params.employeeId,
    description: params.description,
    suggested_resolution: params.suggestedResolution,
    is_mandatory: params.isMandatory,
    status: "open",
    resolved_by: null,
    resolved_at: null,
    created_at: now,
    updated_at: now,
  };
}

export function validateRoster(params: {
  rosterId: string;
  month: number;
  year: number;
  assignments: RosterAssignment[];
  snapshot: Pick<
    DatabaseSnapshot,
    | "employees"
    | "brands"
    | "processes"
    | "employee_assignments"
    | "operating_rules"
    | "employee_availability"
    | "leaves"
    | "public_holidays"
  >;
}): ValidationResult {
  const { rosterId, month, year, assignments, snapshot } = params;
  const dates = getMonthDates(year, month);
  const empMap = new Map<string, Employee>(snapshot.employees.map((e) => [e.id, e]));
  const brandMap = new Map<string, Brand>(snapshot.brands.map((b) => [b.id, b]));
  const procMap = new Map<string, Process>(snapshot.processes.map((p) => [p.id, p]));

  const conflicts: SchedulingConflict[] = [];
  let seq = 1;

  // Index working assignments by (date|brandId|processId) -> Set<employeeId>
  const workingBySlot = new Map<string, Set<string>>();
  // Index working assignments by (date|employeeId) -> RosterAssignment[]
  const workingByEmpDate = new Map<string, RosterAssignment[]>();

  for (const a of assignments) {
    if (a.status !== "working") continue;
    if (a.brand_id && a.process_id) {
      const slotKey = `${a.work_date}|${a.brand_id}|${a.process_id}`;
      let set = workingBySlot.get(slotKey);
      if (!set) {
        set = new Set();
        workingBySlot.set(slotKey, set);
      }
      set.add(a.employee_id);
    }
    const empKey = `${a.work_date}|${a.employee_id}`;
    let list = workingByEmpDate.get(empKey);
    if (!list) {
      list = [];
      workingByEmpDate.set(empKey, list);
    }
    list.push(a);
  }

  // Approved leaves map (date|employeeId) -> Leave type
  const leaveMap = new Map<string, string>();
  for (const lv of snapshot.leaves) {
    if (lv.status !== "approved") continue;
    for (const d of dates) {
      if (d >= lv.start_date && d <= lv.end_date) {
        leaveMap.set(`${d}|${lv.employee_id}`, lv.leave_type);
      }
    }
  }

  // Unavailability map (date|employeeId) -> reason
  const unavailableMap = new Map<string, string>();
  for (const av of snapshot.employee_availability) {
    if (!av.is_available) {
      unavailableMap.set(`${av.date}|${av.employee_id}`, av.reason || "Marked unavailable");
    }
  }

  // Track brand/process coverage metrics
  const brandStats = new Map<
    string,
    { required: number; covered: number; gapDates: Set<string> }
  >();
  const procStats = new Map<string, { required: number; covered: number }>();

  let totalRequiredSlots = 0;
  let satisfiedRequiredSlots = 0;

  // 1. Validate coverage per active operating rule and date
  const activeRules = snapshot.operating_rules.filter((r) => {
    const brand = brandMap.get(r.brand_id);
    const proc = procMap.get(r.process_id);
    return r.is_active && brand?.is_active && proc?.is_active;
  });

  for (const rule of activeRules) {
    const brand = brandMap.get(rule.brand_id)!;
    const proc = procMap.get(rule.process_id)!;
    let bStat = brandStats.get(brand.id);
    if (!bStat) {
      bStat = { required: 0, covered: 0, gapDates: new Set() };
      brandStats.set(brand.id, bStat);
    }
    let pStat = procStats.get(proc.id);
    if (!pStat) {
      pStat = { required: 0, covered: 0 };
      procStats.set(proc.id, pStat);
    }

    for (const d of dates) {
      const required = getRequiredStaffing(rule, d, snapshot.public_holidays);
      if (required <= 0) continue;

      const workingSet = workingBySlot.get(`${d}|${rule.brand_id}|${rule.process_id}`);
      const actual = workingSet ? workingSet.size : 0;
      const satisfied = Math.min(actual, required);

      totalRequiredSlots += required;
      satisfiedRequiredSlots += satisfied;
      bStat.required += required;
      bStat.covered += satisfied;
      pStat.required += required;
      pStat.covered += satisfied;

      if (actual < required) {
        bStat.gapDates.add(d);
        const shortage = required - actual;
        if (actual === 0) {
          const isSingle = brand.staffing_model === "single_resource";
          conflicts.push(
            makeConflict({
              rosterId,
              seq: seq++,
              type: "brand_no_coverage",
              severity: "critical",
              date: d,
              brandId: brand.id,
              processId: proc.id,
              employeeId: null,
              description: `${brand.name} (${proc.code}) has 0 of ${required} required staff on ${d}${
                isSingle ? " — single-resource brand left completely uncovered." : "."
              }`,
              suggestedResolution: `Assign an available backup specialist with ${proc.code} competency via the Backup Recommender or approve a shift override.`,
              isMandatory: true,
            })
          );
        } else {
          conflicts.push(
            makeConflict({
              rosterId,
              seq: seq++,
              type: "process_understaffed",
              severity: "high",
              date: d,
              brandId: brand.id,
              processId: proc.id,
              employeeId: null,
              description: `${brand.name} (${proc.code}) is understaffed on ${d}: ${actual} working vs ${required} required (short by ${shortage}).`,
              suggestedResolution: `Add ${shortage} eligible backup agent${shortage > 1 ? "s" : ""} or swap a weekly off from another ${proc.code}-trained teammate.`,
              isMandatory: true,
            })
          );
        }
      }
    }
  }

  // 2. Validate individual employee assignments for hard & soft constraint violations
  for (const [empDateKey, list] of workingByEmpDate.entries()) {
    const [d, empId] = empDateKey.split("|");
    const emp = empMap.get(empId);
    if (!emp) continue;

    // Leave conflict
    const leaveType = leaveMap.get(empDateKey);
    if (leaveType) {
      const first = list[0];
      conflicts.push(
        makeConflict({
          rosterId,
          seq: seq++,
          type: "leave_conflict",
          severity: "critical",
          date: d,
          brandId: first.brand_id,
          processId: first.process_id,
          employeeId: emp.id,
          description: `${emp.full_name} (${emp.employee_code}) is scheduled as Working on ${d} despite an approved ${leaveType.replace("_", " ")} leave.`,
          suggestedResolution: `Remove ${emp.full_name} from ${d} and assign a recommended backup to cover their brand/process.`,
          isMandatory: true,
        })
      );
    }

    // Unavailability conflict
    const unavailReason = unavailableMap.get(empDateKey);
    if (unavailReason) {
      const first = list[0];
      conflicts.push(
        makeConflict({
          rosterId,
          seq: seq++,
          type: "unavailability_conflict",
          severity: "critical",
          date: d,
          brandId: first.brand_id,
          processId: first.process_id,
          employeeId: emp.id,
          description: `${emp.full_name} (${emp.employee_code}) is scheduled on ${d} while marked unavailable (${unavailReason}).`,
          suggestedResolution: `Reassign ${d}'s coverage to a backup employee and set ${emp.full_name} to Unavailable.`,
          isMandatory: true,
        })
      );
    }

    // Holiday rule conflict (working on a brand/process that does NOT operate on holiday)
    for (const item of list) {
      if (!item.brand_id || !item.process_id) continue;
      const rule = snapshot.operating_rules.find(
        (r) => r.brand_id === item.brand_id && r.process_id === item.process_id && r.is_active
      );
      if (rule && !doesRuleOperateOnDate(rule, d, snapshot.public_holidays)) {
        const brand = brandMap.get(item.brand_id);
        const proc = procMap.get(item.process_id);
        conflicts.push(
          makeConflict({
            rosterId,
            seq: seq++,
            type: "holiday_rule_conflict",
            severity: "medium",
            date: d,
            brandId: item.brand_id,
            processId: item.process_id,
            employeeId: emp.id,
            description: `${emp.full_name} is assigned to ${brand?.name ?? "Brand"} (${proc?.code ?? "Process"}) on ${d}, which is a non-operating day under the brand/process calendar (${rule.calendar_mode}).`,
            suggestedResolution: `Change shift status to Public Holiday or Weekly Off unless extra coverage was explicitly requested.`,
            isMandatory: true,
          })
        );
      }
    }

    // Incompatible shift slots (e.g., morning + evening on the same day)
    const distinctSlots = new Set(list.map((a) => a.shift_slot));
    if (
      (distinctSlots.has("morning") && distinctSlots.has("evening")) ||
      distinctSlots.size >= 3
    ) {
      conflicts.push(
        makeConflict({
          rosterId,
          seq: seq++,
          type: "overlapping_assignment",
          severity: "high",
          date: d,
          brandId: list[0].brand_id,
          processId: list[0].process_id,
          employeeId: emp.id,
          description: `${emp.full_name} has incompatible overlapping shifts (${Array.from(distinctSlots).join(", ")}) on ${d}.`,
          suggestedResolution: `Consolidate assignments into a single shift slot or reassign one brand/process to another agent.`,
          isMandatory: true,
        })
      );
    }

    // Max distinct brands per day check
    const distinctBrands = new Set(list.map((a) => a.brand_id).filter(Boolean));
    if (distinctBrands.size > emp.max_brands) {
      conflicts.push(
        makeConflict({
          rosterId,
          seq: seq++,
          type: "overlapping_assignment",
          severity: "high",
          date: d,
          brandId: list[0].brand_id,
          processId: list[0].process_id,
          employeeId: emp.id,
          description: `${emp.full_name} is covering ${distinctBrands.size} distinct brands on ${d}, exceeding their cap of ${emp.max_brands}.`,
          suggestedResolution: `Rebalance one brand assignment to a float/backup employee to prevent SLA fatigue.`,
          isMandatory: true,
        })
      );
    }

    // Preferred weekly-off override (preference, NOT mandatory failure)
    const dow = getDayOfWeek(d);
    if (dow === emp.preferred_weekly_off_day) {
      const first = list[0];
      const brand = first.brand_id ? brandMap.get(first.brand_id) : null;
      const proc = first.process_id ? procMap.get(first.process_id) : null;
      conflicts.push(
        makeConflict({
          rosterId,
          seq: seq++,
          type: "weekly_off_conflict",
          severity: "medium",
          date: d,
          brandId: first.brand_id,
          processId: first.process_id,
          employeeId: emp.id,
          description: `${emp.full_name} scheduled on preferred weekly off (${["Sun", "Mon", "Tue", "Wed", "Thu", "Fri", "Sat"][dow]}) to satisfy mandatory coverage for ${brand?.name ?? "assigned brand"}${proc ? ` (${proc.code})` : ""}.`,
          suggestedResolution: `Mandatory client coverage takes priority over preference. Assign a backup agent if you wish to honor the weekly off, or issue a comp-off credit.`,
          isMandatory: false,
        })
      );
    }
  }

  // 3. Detect employees with incompatible active master assignments (different slots across active assignments)
  const activeByEmp = new Map<string, EmployeeAssignment[]>();
  for (const ea of snapshot.employee_assignments) {
    if (ea.status !== "active") continue;
    if (!dates.some((d) => dateInRange(d, ea.start_date, ea.end_date))) continue;
    const arr = activeByEmp.get(ea.employee_id) ?? [];
    arr.push(ea);
    activeByEmp.set(ea.employee_id, arr);
  }
  for (const [empId, list] of activeByEmp.entries()) {
    const slots = new Set(list.map((a) => a.shift_slot));
    if (slots.has("morning") && slots.has("evening")) {
      const emp = empMap.get(empId);
      conflicts.push(
        makeConflict({
          rosterId,
          seq: seq++,
          type: "overlapping_assignment",
          severity: "high",
          date: dates[0],
          brandId: list[0].brand_id,
          processId: list[0].process_id,
          employeeId: empId,
          description: `${emp?.full_name ?? "Employee"} has incompatible active master assignments spanning both Morning and Evening shifts.`,
          suggestedResolution: `Align the employee's shift slots under Assignments or transfer one brand to a matching-shift teammate.`,
          isMandatory: true,
        })
      );
    }
  }

  const coveragePct =
    totalRequiredSlots === 0
      ? 100
      : Math.round((satisfiedRequiredSlots / totalRequiredSlots) * 10000) / 100;

  const brandCoverage = Array.from(brandStats.entries()).map(([brandId, stat]) => {
    const b = brandMap.get(brandId)!;
    return {
      brandId,
      brandName: b.name,
      brandCode: b.code,
      staffingModel: b.staffing_model,
      requiredSlots: stat.required,
      coveredSlots: stat.covered,
      coveragePct:
        stat.required === 0 ? 100 : Math.round((stat.covered / stat.required) * 1000) / 10,
      gapDays: stat.gapDates.size,
    };
  });

  const processCoverage = Array.from(procStats.entries()).map(([processId, stat]) => {
    const p = procMap.get(processId)!;
    return {
      processId,
      processName: p.name,
      processCode: p.code,
      requiredSlots: stat.required,
      coveredSlots: stat.covered,
      coveragePct:
        stat.required === 0 ? 100 : Math.round((stat.covered / stat.required) * 1000) / 10,
    };
  });

  const severityCounts: Record<ConflictSeverity, number> = {
    critical: 0,
    high: 0,
    medium: 0,
    low: 0,
  };
  for (const c of conflicts) {
    severityCounts[c.severity]++;
  }

  return {
    conflicts,
    coveragePct,
    totalRequiredSlots,
    satisfiedRequiredSlots,
    brandCoverage: brandCoverage.sort((a, b) => a.brandName.localeCompare(b.brandName)),
    processCoverage: processCoverage.sort((a, b) => a.processName.localeCompare(b.processName)),
    severityCounts,
  };
}
