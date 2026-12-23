import type {
  Brand,
  DatabaseSnapshot,
  Employee,
  EmployeeAssignment,
  OperatingRule,
  Process,
  RosterAssignment,
  SchedulingConflict,
  ShiftStatus,
} from "@/types/domain";
import { dateInRange, getDayOfWeek, getMonthDates } from "@/lib/utils/dates";
import { generateId } from "@/lib/utils/cn";
import {
  getRequiredStaffing,
  isHolidayForBrand,
  validateRoster,
  type ValidationResult,
} from "@/algorithms/coverage-validator";

export interface GeneratedRosterOutput {
  assignments: RosterAssignment[];
  conflicts: SchedulingConflict[];
  validation: ValidationResult;
  summary: {
    month: number;
    year: number;
    totalEmployees: number;
    totalDays: number;
    totalRequiredSlots: number;
    satisfiedRequiredSlots: number;
    coveragePct: number;
    mandatoryConflicts: number;
    preferenceOverrides: number;
    workingDaysByEmployee: Record<string, number>;
    weeklyOffsByEmployee: Record<string, number>;
    algorithm: string;
    generatedAt: string;
  };
}

function calendarPriority(mode: OperatingRule["calendar_mode"]): number {
  if (mode === "365_days") return 0;
  if (mode === "daily_excl_holidays") return 1;
  return 2;
}

function shiftsCompatible(
  existingSlots: Set<RosterAssignment["shift_slot"]>,
  candidateSlot: RosterAssignment["shift_slot"]
): boolean {
  if (existingSlots.size === 0) return true;
  if (existingSlots.has(candidateSlot)) return true;
  if (existingSlots.has("morning") && candidateSlot === "evening") return false;
  if (existingSlots.has("evening") && candidateSlot === "morning") return false;
  if (existingSlots.size >= 2) return false;
  return true;
}

export function generateMonthlyRoster(params: {
  rosterId: string;
  month: number;
  year: number;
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
}): GeneratedRosterOutput {
  const { rosterId, month, year, snapshot } = params;
  const dates = getMonthDates(year, month);
  const now = new Date().toISOString();

  const activeEmployees = snapshot.employees
    .filter((e) => e.status === "active")
    .sort((a, b) => a.employee_code.localeCompare(b.employee_code));
  const empMap = new Map<string, Employee>(activeEmployees.map((e) => [e.id, e]));
  const brandMap = new Map<string, Brand>(snapshot.brands.map((b) => [b.id, b]));
  const procMap = new Map<string, Process>(snapshot.processes.map((p) => [p.id, p]));

  // Approved leaves & comp-offs index: `${date}|${empId}` -> "leave" | "comp_off"
  const hardLeaveMap = new Map<string, ShiftStatus>();
  for (const lv of snapshot.leaves) {
    if (lv.status !== "approved") continue;
    for (const d of dates) {
      if (d >= lv.start_date && d <= lv.end_date) {
        hardLeaveMap.set(`${d}|${lv.employee_id}`, lv.leave_type === "comp_off" ? "comp_off" : "leave");
      }
    }
  }

  // Unavailability index: `${date}|${empId}` -> true
  const unavailableSet = new Set<string>();
  for (const av of snapshot.employee_availability) {
    if (!av.is_available) {
      unavailableSet.add(`${av.date}|${av.employee_id}`);
    }
  }

  // Active employee assignments grouped by `${brandId}|${processId}`
  const eligibleByRule = new Map<string, EmployeeAssignment[]>();
  const assignmentsByEmp = new Map<string, EmployeeAssignment[]>();

  for (const ea of snapshot.employee_assignments) {
    if (ea.status !== "active") continue;
    if (!empMap.has(ea.employee_id)) continue;
    const key = `${ea.brand_id}|${ea.process_id}`;
    const list = eligibleByRule.get(key) ?? [];
    list.push(ea);
    eligibleByRule.set(key, list);

    const empList = assignmentsByEmp.get(ea.employee_id) ?? [];
    empList.push(ea);
    assignmentsByEmp.set(ea.employee_id, empList);
  }

  // Active operating rules
  const activeRules = snapshot.operating_rules
    .filter((r) => {
      const b = brandMap.get(r.brand_id);
      const p = procMap.get(r.process_id);
      return r.is_active && b?.is_active && p?.is_active;
    })
    .sort((a, b) => {
      const ba = brandMap.get(a.brand_id)!;
      const bb = brandMap.get(b.brand_id)!;
      const pa = procMap.get(a.process_id)!;
      const pb = procMap.get(b.process_id)!;
      const calDiff = calendarPriority(a.calendar_mode) - calendarPriority(b.calendar_mode);
      if (calDiff !== 0) return calDiff;
      const codeDiff = ba.code.localeCompare(bb.code);
      if (codeDiff !== 0) return codeDiff;
      return pa.code.localeCompare(pb.code);
    });

  // Track cumulative fairness metrics per employee
  const shiftsWorkedCount = new Map<string, number>();
  const weeklyOffCount = new Map<string, number>();
  const consecutiveWorkDays = new Map<string, number>();
  const lastWorkedDate = new Map<string, string>();
  const preferenceOverrides = new Map<string, number>();

  for (const emp of activeEmployees) {
    shiftsWorkedCount.set(emp.id, 0);
    weeklyOffCount.set(emp.id, 0);
    consecutiveWorkDays.set(emp.id, 0);
  }

  const generated: RosterAssignment[] = [];

  // Process each day deterministically
  for (const workDate of dates) {
    const dow = getDayOfWeek(workDate);
    // Track per-employee daily assignments, brands, and shift slots
    const dailyEmpAssignments = new Map<string, RosterAssignment[]>();
    const dailyEmpBrands = new Map<string, Set<string>>();
    const dailyEmpSlots = new Map<string, Set<RosterAssignment["shift_slot"]>>();

    const isHardOff = (empId: string): ShiftStatus | null => {
      const key = `${workDate}|${empId}`;
      const lv = hardLeaveMap.get(key);
      if (lv) return lv;
      if (unavailableSet.has(key)) return "unavailable";
      return null;
    };

    const canTakeSlot = (
      emp: Employee,
      brandId: string,
      processId: string,
      slot: RosterAssignment["shift_slot"]
    ): boolean => {
      if (isHardOff(emp.id)) return false;
      const existing = dailyEmpAssignments.get(emp.id) ?? [];
      // Already assigned to this exact brand+process today
      if (existing.some((x) => x.brand_id === brandId && x.process_id === processId)) {
        return false;
      }
      const brandsSet = dailyEmpBrands.get(emp.id) ?? new Set();
      if (!brandsSet.has(brandId) && brandsSet.size >= emp.max_brands) {
        return false;
      }
      const slotsSet = dailyEmpSlots.get(emp.id) ?? new Set();
      if (!shiftsCompatible(slotsSet, slot)) {
        return false;
      }
      return true;
    };

    const assignEmployee = (
      emp: Employee,
      brandId: string,
      processId: string,
      slot: RosterAssignment["shift_slot"],
      isBackup: boolean,
      notes: string | null
    ) => {
      const entry: RosterAssignment = {
        id: generateId(),
        roster_id: rosterId,
        work_date: workDate,
        employee_id: emp.id,
        brand_id: brandId,
        process_id: processId,
        status: "working",
        shift_slot: slot,
        is_override: false,
        is_backup: isBackup,
        replaced_employee_id: null,
        notes,
        created_at: now,
        updated_at: now,
      };
      generated.push(entry);

      const list = dailyEmpAssignments.get(emp.id) ?? [];
      list.push(entry);
      dailyEmpAssignments.set(emp.id, list);

      const brandsSet = dailyEmpBrands.get(emp.id) ?? new Set();
      brandsSet.add(brandId);
      dailyEmpBrands.set(emp.id, brandsSet);

      const slotsSet = dailyEmpSlots.get(emp.id) ?? new Set();
      slotsSet.add(slot);
      dailyEmpSlots.set(emp.id, slotsSet);
    };

    // Build daily required slots & sort by Most-Constrained-First (MCF)
    const dailyDemand = activeRules
      .map((rule) => {
        const required = getRequiredStaffing(rule, workDate, snapshot.public_holidays);
        const candidates = (eligibleByRule.get(`${rule.brand_id}|${rule.process_id}`) ?? []).filter(
          (ea) =>
            dateInRange(workDate, ea.start_date, ea.end_date) &&
            !isHardOff(ea.employee_id)
        );
        return { rule, required, candidates };
      })
      .filter((d) => d.required > 0)
      .sort((a, b) => {
        // Fewest available candidates relative to demand first (tightest constraint!)
        const slackA = a.candidates.length - a.required;
        const slackB = b.candidates.length - b.required;
        if (slackA !== slackB) return slackA - slackB;
        // Single-resource brands first
        const brandA = brandMap.get(a.rule.brand_id)!;
        const brandB = brandMap.get(b.rule.brand_id)!;
        if (brandA.staffing_model !== brandB.staffing_model) {
          return brandA.staffing_model === "single_resource" ? -1 : 1;
        }
        // Higher calendar strictness first
        const calDiff = calendarPriority(a.rule.calendar_mode) - calendarPriority(b.rule.calendar_mode);
        if (calDiff !== 0) return calDiff;
        // Deterministic code tie-break
        const codeDiff = brandA.code.localeCompare(brandB.code);
        if (codeDiff !== 0) return codeDiff;
        return procMap.get(a.rule.process_id)!.code.localeCompare(procMap.get(b.rule.process_id)!.code);
      });

    // Pass 1: Greedy constraint-based allocation honoring weekly offs when possible
    const unfilled: Array<{ rule: OperatingRule; missing: number; candidates: EmployeeAssignment[] }> = [];

    for (const item of dailyDemand) {
      const { rule, required, candidates } = item;
      let assignedCount = 0;

      // Score candidates deterministically: prefer non-weekly-off, primary, lower workload, fewer consecutive days
      const rankCandidate = (ea: EmployeeAssignment): number => {
        const emp = empMap.get(ea.employee_id)!;
        const isPrefOff = dow === emp.preferred_weekly_off_day;
        const workedSoFar = shiftsWorkedCount.get(emp.id) ?? 0;
        const consec = consecutiveWorkDays.get(emp.id) ?? 0;
        const alreadyToday = (dailyEmpAssignments.get(emp.id) ?? []).length;

        let score = 0;
        if (!isPrefOff) score += 100; // strongly prefer respecting weekly off preference
        if (ea.is_primary) score += 45; // prefer primary dedicated owner
        if (alreadyToday === 0) score += 12; // gently spread load before double-booking
        score += Math.max(0, 30 - workedSoFar); // fairness load balancing
        if (consec >= 6) score -= 25; // avoid burnout > 6 consecutive days
        else score += Math.max(0, 6 - consec) * 2;
        score -= (preferenceOverrides.get(emp.id) ?? 0) * 15; // fair override distribution
        return score;
      };

      const ranked = [...candidates].sort((a, b) => {
        const diff = rankCandidate(b) - rankCandidate(a);
        if (diff !== 0) return diff;
        const empA = empMap.get(a.employee_id)!;
        const empB = empMap.get(b.employee_id)!;
        return empA.employee_code.localeCompare(empB.employee_code);
      });

      // Phase 1A: Try strictly candidates NOT on preferred weekly off
      for (const ea of ranked) {
        if (assignedCount >= required) break;
        const emp = empMap.get(ea.employee_id)!;
        if (dow === emp.preferred_weekly_off_day) continue;
        if (!canTakeSlot(emp, rule.brand_id, rule.process_id, ea.shift_slot)) continue;
        assignEmployee(
          emp,
          rule.brand_id,
          rule.process_id,
          ea.shift_slot,
          !ea.is_primary,
          ea.is_primary ? null : "Assigned as backup coverage"
        );
        assignedCount++;
      }

      // Phase 1B: Mandatory coverage overrides preferred weekly-off if still short
      if (assignedCount < required) {
        for (const ea of ranked) {
          if (assignedCount >= required) break;
          const emp = empMap.get(ea.employee_id)!;
          if (dow !== emp.preferred_weekly_off_day) continue;
          if (!canTakeSlot(emp, rule.brand_id, rule.process_id, ea.shift_slot)) continue;
          assignEmployee(
            emp,
            rule.brand_id,
            rule.process_id,
            ea.shift_slot,
            !ea.is_primary,
            "Mandatory coverage override on preferred weekly off"
          );
          preferenceOverrides.set(emp.id, (preferenceOverrides.get(emp.id) ?? 0) + 1);
          assignedCount++;
        }
      }

      if (assignedCount < required) {
        unfilled.push({ rule, missing: required - assignedCount, candidates });
      }
    }

    // Pass 2: Soft-backtracking repair pass for any unfilled slot
    // Look for an already-assigned employee who isn't on this rule yet but shares the same process & brand's pod
    for (const gap of unfilled) {
      const { rule, missing } = gap;
      let stillNeeded = missing;
      const targetBrand = brandMap.get(rule.brand_id)!;

      // Cross-trained eligible agents working same process elsewhere (fallback only if strictly unblocked)
      const fallbackCandidates = activeEmployees
        .filter((emp) => {
          if (isHardOff(emp.id)) return false;
          const empAssigns = assignmentsByEmp.get(emp.id) ?? [];
          const hasProcess = empAssigns.some(
            (ea) => ea.process_id === rule.process_id && dateInRange(workDate, ea.start_date, ea.end_date)
          );
          if (!hasProcess) return false;
          const alreadyOnRule = (dailyEmpAssignments.get(emp.id) ?? []).some(
            (a) => a.brand_id === rule.brand_id && a.process_id === rule.process_id
          );
          if (alreadyOnRule) return false;
          // Do not auto-override if it requires pulling from a single-resource brand or exceeds capacity
          return canTakeSlot(emp, rule.brand_id, rule.process_id, emp.shift_slot);
        })
        .sort((a, b) => {
          const samePodA = a.pod_id === targetBrand.pod_id ? 1 : 0;
          const samePodB = b.pod_id === targetBrand.pod_id ? 1 : 0;
          if (samePodA !== samePodB) return samePodB - samePodA;
          const offA = dow === a.preferred_weekly_off_day ? 1 : 0;
          const offB = dow === b.preferred_weekly_off_day ? 1 : 0;
          if (offA !== offB) return offA - offB;
          const leadA = a.role === "pod_lead" ? 1 : 0;
          const leadB = b.role === "pod_lead" ? 1 : 0;
          if (leadA !== leadB) return leadB - leadA;
          const workedA = shiftsWorkedCount.get(a.id) ?? 0;
          const workedB = shiftsWorkedCount.get(b.id) ?? 0;
          if (workedA !== workedB) return workedA - workedB;
          return a.employee_code.localeCompare(b.employee_code);
        });

      for (const emp of fallbackCandidates) {
        if (stillNeeded <= 0) break;
        // Only auto-assign backup if the candidate already has an active assignment to this brand OR is a Pod Lead/float with < 2 active primary locks
        const empAssigns = assignmentsByEmp.get(emp.id) ?? [];
        const isFloatOrLead =
          emp.role === "pod_lead" ||
          empAssigns.every((ea) => !ea.is_primary) ||
          empAssigns.some((ea) => ea.brand_id === rule.brand_id);
        if (!isFloatOrLead) continue;

        assignEmployee(
          emp,
          rule.brand_id,
          rule.process_id,
          emp.shift_slot,
          true,
          `Auto-repaired coverage gap for ${targetBrand.name} (cross-trained backup)`
        );
        if (dow === emp.preferred_weekly_off_day) {
          preferenceOverrides.set(emp.id, (preferenceOverrides.get(emp.id) ?? 0) + 1);
        }
        stillNeeded--;
      }
    }

    // Pass 3: Assign non-working status rows for every active employee not scheduled to work today
    for (const emp of activeEmployees) {
      const workedToday = (dailyEmpAssignments.get(emp.id) ?? []).length > 0;
      if (workedToday) {
        shiftsWorkedCount.set(emp.id, (shiftsWorkedCount.get(emp.id) ?? 0) + 1);
        consecutiveWorkDays.set(emp.id, (consecutiveWorkDays.get(emp.id) ?? 0) + 1);
        lastWorkedDate.set(emp.id, workDate);
        continue;
      }

      consecutiveWorkDays.set(emp.id, 0);
      const hardStatus = isHardOff(emp.id);
      const empAssigns = assignmentsByEmp.get(emp.id) ?? [];
      const primaryBrandId = empAssigns.find((a) => a.is_primary)?.brand_id ?? empAssigns[0]?.brand_id ?? null;

      let status: ShiftStatus = "weekly_off";
      let notes: string | null = null;

      if (hardStatus) {
        status = hardStatus;
        notes =
          hardStatus === "leave"
            ? "Approved leave"
            : hardStatus === "comp_off"
              ? "Approved comp-off"
              : "Marked unavailable";
      } else if (
        primaryBrandId &&
        isHolidayForBrand(workDate, primaryBrandId, snapshot.public_holidays)
      ) {
        const hol = isHolidayForBrand(workDate, primaryBrandId, snapshot.public_holidays)!;
        status = "public_holiday";
        notes = hol.name;
      } else if (dow === emp.preferred_weekly_off_day) {
        status = "weekly_off";
        notes = "Preferred weekly off";
        weeklyOffCount.set(emp.id, (weeklyOffCount.get(emp.id) ?? 0) + 1);
      } else {
        status = "weekly_off";
        notes = "Scheduled rest / standby";
        weeklyOffCount.set(emp.id, (weeklyOffCount.get(emp.id) ?? 0) + 1);
      }

      generated.push({
        id: generateId(),
        roster_id: rosterId,
        work_date: workDate,
        employee_id: emp.id,
        brand_id: primaryBrandId,
        process_id: null,
        status,
        shift_slot: emp.shift_slot,
        is_override: false,
        is_backup: false,
        replaced_employee_id: null,
        notes,
        created_at: now,
        updated_at: now,
      });
    }
  }

  // Final strict validation pass — never silently emit an invalid roster!
  const validation = validateRoster({
    rosterId,
    month,
    year,
    assignments: generated,
    snapshot,
  });

  const workingDaysByEmployee: Record<string, number> = {};
  const weeklyOffsByEmployee: Record<string, number> = {};
  for (const emp of activeEmployees) {
    workingDaysByEmployee[emp.id] = shiftsWorkedCount.get(emp.id) ?? 0;
    weeklyOffsByEmployee[emp.id] = weeklyOffCount.get(emp.id) ?? 0;
  }

  return {
    assignments: generated,
    conflicts: validation.conflicts,
    validation,
    summary: {
      month,
      year,
      totalEmployees: activeEmployees.length,
      totalDays: dates.length,
      totalRequiredSlots: validation.totalRequiredSlots,
      satisfiedRequiredSlots: validation.satisfiedRequiredSlots,
      coveragePct: validation.coveragePct,
      mandatoryConflicts: validation.conflicts.filter((c) => c.is_mandatory).length,
      preferenceOverrides: validation.conflicts.filter((c) => !c.is_mandatory).length,
      workingDaysByEmployee,
      weeklyOffsByEmployee,
      algorithm: "Deterministic Most-Constrained-First Greedy + Repair Pass",
      generatedAt: now,
    },
  };
}
