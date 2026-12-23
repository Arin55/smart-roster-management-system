import { NextResponse } from "next/server";
import { requireSession } from "@/lib/auth/session";
import { getDatabaseMode, loadDb } from "@/lib/db/store";
import { validateRoster } from "@/algorithms/coverage-validator";

export async function GET() {
  const auth = await requireSession();
  if (auth.error) return auth.error;

  try {
    const db = await loadDb();
    const activeEmployees = db.employees.filter((e) => e.status === "active");
    const activeBrands = db.brands.filter((b) => b.is_active);
    const activeProcesses = db.processes.filter((p) => p.is_active);
    const activePods = db.pods.filter((p) => p.is_active);
    const pendingLeaves = db.leaves.filter((l) => l.status === "pending");

    // Pick most recent roster (preferring Dec 2026 if multiple)
    const sortedRosters = [...db.roster].sort(
      (a, b) => b.year * 12 + b.month - (a.year * 12 + a.month)
    );
    const latestRoster = sortedRosters[0] ?? null;
    const latestConflicts = latestRoster
      ? db.scheduling_conflicts.filter(
          (c) => c.roster_id === latestRoster.id && c.status === "open"
        )
      : [];

    let brandCoverage: Array<{
      brandId: string;
      brandName: string;
      brandCode: string;
      staffingModel: string;
      requiredSlots: number;
      coveredSlots: number;
      coveragePct: number;
      gapDays: number;
    }> = [];
    let processCoverage: Array<{
      processId: string;
      processName: string;
      processCode: string;
      requiredSlots: number;
      coveredSlots: number;
      coveragePct: number;
    }> = [];

    if (latestRoster) {
      const assignments = db.roster_assignments.filter((a) => a.roster_id === latestRoster.id);
      const val = validateRoster({
        rosterId: latestRoster.id,
        month: latestRoster.month,
        year: latestRoster.year,
        assignments,
        snapshot: db,
      });
      brandCoverage = val.brandCoverage;
      processCoverage = val.processCoverage;
    }

    // Pod-wise workforce chart
    const podDistribution = activePods.map((pod) => {
      const empCount = activeEmployees.filter((e) => e.pod_id === pod.id).length;
      const brandCount = activeBrands.filter((b) => b.pod_id === pod.id).length;
      const lead = db.employees.find((e) => e.id === pod.lead_employee_id);
      return {
        id: pod.id,
        name: pod.name,
        code: pod.code,
        leadName: lead?.full_name ?? "Unassigned",
        employees: empCount,
        brands: brandCount,
      };
    });

    // Process assignment distribution chart
    const processDistribution = activeProcesses.map((proc) => {
      const empSet = new Set(
        db.employee_assignments
          .filter((a) => a.status === "active" && a.process_id === proc.id)
          .map((a) => a.employee_id)
      );
      const brandSet = new Set(
        db.operating_rules
          .filter((r) => r.is_active && r.process_id === proc.id)
          .map((r) => r.brand_id)
      );
      const cov = processCoverage.find((p) => p.processId === proc.id);
      return {
        code: proc.code,
        name: proc.name,
        employees: empSet.size,
        brands: brandSet.size,
        coveragePct: cov?.coveragePct ?? 100,
      };
    });

    // Brand staffing model distribution
    const singleCount = activeBrands.filter((b) => b.staffing_model === "single_resource").length;
    const multiCount = activeBrands.filter((b) => b.staffing_model === "multi_resource").length;

    // Brand-wise staffing chart (employees assigned per brand)
    const brandStaffing = activeBrands.map((brand) => {
      const assignedEmpSet = new Set(
        db.employee_assignments
          .filter((a) => a.status === "active" && a.brand_id === brand.id)
          .map((a) => a.employee_id)
      );
      const cov = brandCoverage.find((c) => c.brandId === brand.id);
      return {
        brandId: brand.id,
        name: brand.code,
        fullName: brand.name,
        model: brand.staffing_model,
        assignedEmployees: assignedEmpSet.size,
        minStaffing: brand.min_daily_staffing,
        coveragePct: cov?.coveragePct ?? 100,
        gapDays: cov?.gapDays ?? 0,
      };
    });

    // Monthly daily coverage trend for latest roster
    const dailyTrend: Array<{ day: string; working: number; off: number; leave: number; conflict: number }> = [];
    if (latestRoster) {
      const rAssignments = db.roster_assignments.filter((a) => a.roster_id === latestRoster.id);
      const byDay = new Map<string, { working: Set<string>; off: Set<string>; leave: Set<string> }>();
      for (const ra of rAssignments) {
        let entry = byDay.get(ra.work_date);
        if (!entry) {
          entry = { working: new Set(), off: new Set(), leave: new Set() };
          byDay.set(ra.work_date, entry);
        }
        if (ra.status === "working") entry.working.add(ra.employee_id);
        else if (ra.status === "leave" || ra.status === "comp_off" || ra.status === "unavailable")
          entry.leave.add(ra.employee_id);
        else entry.off.add(ra.employee_id);
      }
      const conflictByDay = new Map<string, number>();
      for (const c of latestConflicts) {
        if (c.is_mandatory) {
          conflictByDay.set(c.conflict_date, (conflictByDay.get(c.conflict_date) ?? 0) + 1);
        }
      }
      for (const dateStr of Array.from(byDay.keys()).sort()) {
        const d = byDay.get(dateStr)!;
        dailyTrend.push({
          day: dateStr.slice(8),
          working: d.working.size,
          off: d.off.size,
          leave: d.leave.size,
          conflict: conflictByDay.get(dateStr) ?? 0,
        });
      }
    }

    // Upcoming public holidays
    const todayStr = new Date().toISOString().slice(0, 10);
    const upcomingHolidays = [...db.public_holidays]
      .filter((h) => h.holiday_date >= todayStr || h.holiday_date.startsWith("2026-12"))
      .sort((a, b) => a.holiday_date.localeCompare(b.holiday_date))
      .slice(0, 6);

    // Pending approvals with employee names
    const empMap = new Map(db.employees.map((e) => [e.id, e]));
    const pendingApprovals = pendingLeaves
      .map((lv) => ({
        ...lv,
        employee_name: empMap.get(lv.employee_id)?.full_name ?? "Unknown",
        employee_code: empMap.get(lv.employee_id)?.employee_code ?? "",
      }))
      .slice(0, 8);

    const rosterCompletion =
      latestRoster && activeEmployees.length > 0
        ? Math.min(
            100,
            Math.round(
              (new Set(
                db.roster_assignments
                  .filter((a) => a.roster_id === latestRoster.id)
                  .map((a) => a.employee_id)
              ).size /
                activeEmployees.length) *
                100
            )
          )
        : 0;

    return NextResponse.json({
      databaseMode: getDatabaseMode(),
      kpis: {
        totalEmployees: db.employees.length,
        activeEmployees: activeEmployees.length,
        totalBrands: activeBrands.length,
        singleResourceBrands: singleCount,
        multiResourceBrands: multiCount,
        totalProcesses: activeProcesses.length,
        totalPods: activePods.length,
        rosterCompletion,
        coveragePct: latestRoster?.coverage_pct ?? 0,
        pendingLeaves: pendingLeaves.length,
        openConflicts: latestConflicts.length,
        mandatoryConflicts: latestConflicts.filter((c) => c.is_mandatory).length,
      },
      latestRoster: latestRoster
        ? {
            id: latestRoster.id,
            title: latestRoster.title,
            month: latestRoster.month,
            year: latestRoster.year,
            status: latestRoster.status,
            coverage_pct: latestRoster.coverage_pct,
          }
        : null,
      charts: {
        podDistribution,
        processDistribution,
        brandStaffing,
        staffingModel: [
          { name: "Single-Resource", value: singleCount },
          { name: "Multi-Resource", value: multiCount },
        ],
        dailyTrend,
      },
      recentActivities: db.activity_logs.slice(0, 10),
      upcomingHolidays,
      pendingApprovals,
    });
  } catch (err) {
    console.error("Dashboard error:", err);
    return NextResponse.json({ error: "Failed to load dashboard metrics." }, { status: 500 });
  }
}
