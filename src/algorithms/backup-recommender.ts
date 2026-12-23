import type {
  BackupRecommendation,
  DatabaseSnapshot,
  RosterAssignment,
} from "@/types/domain";
import { dateInRange, getDayOfWeek } from "@/lib/utils/dates";
import { getRequiredStaffing } from "@/algorithms/coverage-validator";

export interface UnavailabilityImpact {
  employeeId: string;
  employeeName: string;
  employeeCode: string;
  date: string;
  affectedSlots: Array<{
    brandId: string;
    brandName: string;
    brandCode: string;
    staffingModel: "single_resource" | "multi_resource";
    processId: string;
    processName: string;
    processCode: string;
    required: number;
    currentWorking: number;
    afterRemovalWorking: number;
    createsGap: boolean;
    recommendations: BackupRecommendation[];
  }>;
  totalGapsCreated: number;
}

export function recommendBackups(params: {
  date: string;
  brandId: string;
  processId: string;
  excludeEmployeeId: string;
  rosterAssignments: RosterAssignment[];
  snapshot: Pick<
    DatabaseSnapshot,
    | "employees"
    | "pods"
    | "brands"
    | "processes"
    | "employee_assignments"
    | "employee_availability"
    | "leaves"
  >;
  limit?: number;
}): BackupRecommendation[] {
  const { date, brandId, processId, excludeEmployeeId, rosterAssignments, snapshot, limit = 6 } =
    params;

  const targetBrand = snapshot.brands.find((b) => b.id === brandId);
  const podMap = new Map(snapshot.pods.map((p) => [p.id, p.name]));
  const dow = getDayOfWeek(date);

  const candidates: BackupRecommendation[] = [];

  for (const emp of snapshot.employees) {
    if (emp.status !== "active" || emp.id === excludeEmployeeId) continue;

    // Check hard unavailability
    const onApprovedLeave = snapshot.leaves.some(
      (lv) =>
        lv.employee_id === emp.id &&
        lv.status === "approved" &&
        date >= lv.start_date &&
        date <= lv.end_date
    );
    const markedUnavailable = snapshot.employee_availability.some(
      (av) => av.employee_id === emp.id && av.date === date && !av.is_available
    );
    const isAvailableOnDate = !onApprovedLeave && !markedUnavailable;

    const empAssignments = snapshot.employee_assignments.filter(
      (ea) =>
        ea.employee_id === emp.id &&
        ea.status === "active" &&
        dateInRange(date, ea.start_date, ea.end_date)
    );
    const hasSameBrand = empAssignments.some((ea) => ea.brand_id === brandId);
    const hasSameProcess = empAssignments.some((ea) => ea.process_id === processId);
    const samePod = Boolean(targetBrand?.pod_id && emp.pod_id === targetBrand.pod_id);

    const todayWorking = rosterAssignments.filter(
      (ra) => ra.employee_id === emp.id && ra.work_date === date && ra.status === "working"
    );
    const alreadyOnTarget = todayWorking.some(
      (ra) => ra.brand_id === brandId && ra.process_id === processId
    );
    if (alreadyOnTarget) continue;

    const distinctBrandsToday = new Set(todayWorking.map((ra) => ra.brand_id).filter(Boolean));
    const onPreferredOff = dow === emp.preferred_weekly_off_day;
    const isFloat = empAssignments.every((ea) => !ea.is_primary);
    const isPodLead = emp.role === "pod_lead";

    let score = 0;
    const reasons: string[] = [];
    const conflicts: string[] = [];

    if (!isAvailableOnDate) {
      conflicts.push(onApprovedLeave ? "On approved leave" : "Marked unavailable on this date");
      score -= 100;
    } else {
      score += 20;
    }

    if (hasSameBrand && hasSameProcess) {
      score += 55;
      reasons.push("Already certified on this exact brand & process");
    } else {
      if (hasSameBrand) {
        score += 32;
        reasons.push("Already assigned to this brand");
      }
      if (hasSameProcess) {
        score += 28;
        reasons.push("Trained on the required process");
      }
    }

    if (samePod) {
      score += 14;
      reasons.push(`Same pod (${podMap.get(emp.pod_id ?? "") ?? "Pod"})`);
    }

    if (isPodLead) {
      score += 10;
      reasons.push("Pod Lead (escalation & backup capable)");
    } else if (isFloat) {
      score += 10;
      reasons.push("Cross-trained float backup");
    }

    if (todayWorking.length === 0) {
      score += 10;
      reasons.push("No conflicting shifts scheduled today");
    } else if (distinctBrandsToday.size < emp.max_brands || distinctBrandsToday.has(brandId)) {
      score += 4;
      reasons.push(`Has capacity (${distinctBrandsToday.size}/${emp.max_brands} brands today)`);
    } else {
      score -= 20;
      conflicts.push(`At max daily brand capacity (${distinctBrandsToday.size}/${emp.max_brands})`);
    }

    if (onPreferredOff) {
      score -= 12;
      conflicts.push("Falls on preferred weekly off (requires override/comp-off)");
    } else {
      score += 8;
      reasons.push("Within normal working week");
    }

    // Clamp display score to 0..100
    const normalizedScore = Math.max(0, Math.min(100, score));

    candidates.push({
      employee_id: emp.id,
      employee_code: emp.employee_code,
      full_name: emp.full_name,
      pod_id: emp.pod_id,
      pod_name: emp.pod_id ? podMap.get(emp.pod_id) ?? "Unassigned" : "Unassigned",
      score: normalizedScore,
      reasons,
      has_same_brand: hasSameBrand,
      has_same_process: hasSameProcess,
      is_available_on_date: isAvailableOnDate,
      current_daily_assignments: todayWorking.length,
      conflicts_if_assigned: conflicts,
    });
  }

  return candidates
    .sort((a, b) => {
      if (a.is_available_on_date !== b.is_available_on_date) {
        return a.is_available_on_date ? -1 : 1;
      }
      if (b.score !== a.score) return b.score - a.score;
      return a.employee_code.localeCompare(b.employee_code);
    })
    .slice(0, limit);
}

export function analyzeUnavailabilityImpact(params: {
  employeeId: string;
  date: string;
  rosterAssignments: RosterAssignment[];
  snapshot: DatabaseSnapshot;
}): UnavailabilityImpact {
  const { employeeId, date, rosterAssignments, snapshot } = params;
  const emp = snapshot.employees.find((e) => e.id === employeeId);
  if (!emp) {
    throw new Error("Employee not found");
  }

  const brandMap = new Map(snapshot.brands.map((b) => [b.id, b]));
  const procMap = new Map(snapshot.processes.map((p) => [p.id, p]));

  // Find all brand/process slots this employee is assigned to on this date (from roster OR active master assignments)
  const slotKeys = new Set<string>();
  for (const ra of rosterAssignments) {
    if (
      ra.employee_id === employeeId &&
      ra.work_date === date &&
      ra.status === "working" &&
      ra.brand_id &&
      ra.process_id
    ) {
      slotKeys.add(`${ra.brand_id}|${ra.process_id}`);
    }
  }
  if (slotKeys.size === 0) {
    for (const ea of snapshot.employee_assignments) {
      if (
        ea.employee_id === employeeId &&
        ea.status === "active" &&
        dateInRange(date, ea.start_date, ea.end_date)
      ) {
        slotKeys.add(`${ea.brand_id}|${ea.process_id}`);
      }
    }
  }

  const affectedSlots: UnavailabilityImpact["affectedSlots"] = [];
  let totalGapsCreated = 0;

  for (const key of slotKeys) {
    const [brandId, processId] = key.split("|");
    const brand = brandMap.get(brandId);
    const proc = procMap.get(processId);
    if (!brand || !proc) continue;

    const rule = snapshot.operating_rules.find(
      (r) => r.brand_id === brandId && r.process_id === processId && r.is_active
    );
    const required = rule ? getRequiredStaffing(rule, date, snapshot.public_holidays) : 1;
    if (required <= 0) continue;

    const currentWorkingEmps = new Set(
      rosterAssignments
        .filter(
          (ra) =>
            ra.work_date === date &&
            ra.brand_id === brandId &&
            ra.process_id === processId &&
            ra.status === "working"
        )
        .map((ra) => ra.employee_id)
    );
    const currentWorking = currentWorkingEmps.size;
    const afterRemoval = currentWorkingEmps.has(employeeId)
      ? Math.max(0, currentWorking - 1)
      : currentWorking;
    const createsGap = afterRemoval < required;
    if (createsGap) totalGapsCreated++;

    const recommendations = recommendBackups({
      date,
      brandId,
      processId,
      excludeEmployeeId: employeeId,
      rosterAssignments,
      snapshot,
      limit: 5,
    });

    affectedSlots.push({
      brandId,
      brandName: brand.name,
      brandCode: brand.code,
      staffingModel: brand.staffing_model,
      processId,
      processName: proc.name,
      processCode: proc.code,
      required,
      currentWorking,
      afterRemovalWorking: afterRemoval,
      createsGap,
      recommendations,
    });
  }

  return {
    employeeId: emp.id,
    employeeName: emp.full_name,
    employeeCode: emp.employee_code,
    date,
    affectedSlots,
    totalGapsCreated,
  };
}
