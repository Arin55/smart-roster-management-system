import { NextRequest, NextResponse } from "next/server";
import type { Roster } from "@/types/domain";
import { canManageOrg, requireSession } from "@/lib/auth/session";
import { loadDb } from "@/lib/db/store";
import { validateRoster } from "@/algorithms/coverage-validator";
import { getMonthDates } from "@/lib/utils/dates";

export async function GET(req: NextRequest) {
  const auth = await requireSession();
  if (auth.error) return auth.error;

  const db = await loadDb();
  const url = new URL(req.url);
  const monthParam = url.searchParams.get("month");
  const yearParam = url.searchParams.get("year");

  const rosters = [...db.roster].sort(
    (a, b) => b.year * 12 + b.month - (a.year * 12 + a.month)
  );

  let activeRoster: Roster | null = rosters[0] ?? null;
  if (monthParam && yearParam) {
    activeRoster =
      rosters.find(
        (r) => r.month === Number(monthParam) && r.year === Number(yearParam)
      ) ?? null;
  }

  if (!activeRoster) {
    return NextResponse.json({
      rosters,
      roster: null,
      dates: monthParam && yearParam ? getMonthDates(Number(yearParam), Number(monthParam)) : [],
      assignments: [],
      conflicts: [],
      employees: db.employees,
      brands: db.brands,
      processes: db.processes,
      pods: db.pods,
      holidays: db.public_holidays,
      operatingRules: db.operating_rules,
      brandCoverage: [],
      processCoverage: [],
      canManage: canManageOrg(auth.session.role),
    });
  }

  const dates = getMonthDates(activeRoster.year, activeRoster.month);
  let assignments = db.roster_assignments.filter((a) => a.roster_id === activeRoster!.id);
  const conflicts = db.scheduling_conflicts.filter((c) => c.roster_id === activeRoster!.id);
  const approvals = db.roster_approvals.filter((a) => a.roster_id === activeRoster!.id);

  // Role scoping for employee view
  let visibleEmployees = [...db.employees].sort((a, b) =>
    a.employee_code.localeCompare(b.employee_code)
  );
  if (auth.session.role === "employee" && auth.session.employeeId) {
    visibleEmployees = visibleEmployees.filter((e) => e.id === auth.session.employeeId);
    assignments = assignments.filter((a) => a.employee_id === auth.session.employeeId);
  }

  const validation = validateRoster({
    rosterId: activeRoster.id,
    month: activeRoster.month,
    year: activeRoster.year,
    assignments: db.roster_assignments.filter((a) => a.roster_id === activeRoster!.id),
    snapshot: db,
  });

  const brandMap = new Map(db.brands.map((b) => [b.id, b]));
  const procMap = new Map(db.processes.map((p) => [p.id, p]));
  const empMap = new Map(db.employees.map((e) => [e.id, e]));

  const enrichedConflicts = conflicts
    .map((c) => ({
      ...c,
      brand_name: c.brand_id ? brandMap.get(c.brand_id)?.name ?? "—" : "—",
      brand_code: c.brand_id ? brandMap.get(c.brand_id)?.code ?? "" : "",
      process_name: c.process_id ? procMap.get(c.process_id)?.name ?? "—" : "—",
      process_code: c.process_id ? procMap.get(c.process_id)?.code ?? "" : "",
      employee_name: c.employee_id ? empMap.get(c.employee_id)?.full_name ?? "—" : "—",
      employee_code: c.employee_id ? empMap.get(c.employee_id)?.employee_code ?? "" : "",
    }))
    .sort((a, b) => {
      const rank = { critical: 0, high: 1, medium: 2, low: 3 };
      if (rank[a.severity] !== rank[b.severity]) return rank[a.severity] - rank[b.severity];
      return a.conflict_date.localeCompare(b.conflict_date);
    });

  return NextResponse.json({
    rosters,
    roster: activeRoster,
    dates,
    assignments,
    conflicts: enrichedConflicts,
    approvals,
    employees: visibleEmployees,
    brands: db.brands,
    processes: db.processes,
    pods: db.pods,
    holidays: db.public_holidays.filter((h) => h.holiday_date.startsWith(`${activeRoster!.year}-${String(activeRoster!.month).padStart(2, "0")}`)),
    operatingRules: db.operating_rules,
    brandCoverage: validation.brandCoverage,
    processCoverage: validation.processCoverage,
    severityCounts: validation.severityCounts,
    canManage: canManageOrg(auth.session.role),
    currentEmployeeId: auth.session.employeeId,
    role: auth.session.role,
  });
}
