import { NextRequest, NextResponse } from "next/server";
import * as XLSX from "xlsx";
import { requireSession } from "@/lib/auth/session";
import { loadDb } from "@/lib/db/store";
import { validateRoster } from "@/algorithms/coverage-validator";
import { csvEscape } from "@/lib/utils/cn";

export async function GET(req: NextRequest) {
  const auth = await requireSession();
  if (auth.error) return auth.error;

  const url = new URL(req.url);
  const type = url.searchParams.get("type") ?? "monthly_roster";
  const format = url.searchParams.get("format") ?? "json"; // json | csv | xlsx
  const rosterIdParam = url.searchParams.get("rosterId");

  const db = await loadDb();
  const sortedRosters = [...db.roster].sort(
    (a, b) => b.year * 12 + b.month - (a.year * 12 + a.month)
  );
  const roster = rosterIdParam
    ? sortedRosters.find((r) => r.id === rosterIdParam) ?? sortedRosters[0]
    : sortedRosters[0];

  const empMap = new Map(db.employees.map((e) => [e.id, e]));
  const brandMap = new Map(db.brands.map((b) => [b.id, b]));
  const procMap = new Map(db.processes.map((p) => [p.id, p]));
  const podMap = new Map(db.pods.map((p) => [p.id, p]));

  let rows: Array<Record<string, string | number>> = [];
  let filename = `smart-roster-${type}`;

  if (type === "monthly_roster" && roster) {
    filename = `roster-${roster.year}-${String(roster.month).padStart(2, "0")}`;
    rows = db.roster_assignments
      .filter((a) => a.roster_id === roster.id)
      .sort((a, b) => a.work_date.localeCompare(b.work_date))
      .map((a) => {
        const emp = empMap.get(a.employee_id);
        return {
          Date: a.work_date,
          EmployeeCode: emp?.employee_code ?? "",
          EmployeeName: emp?.full_name ?? "Unknown",
          Pod: emp?.pod_id ? podMap.get(emp.pod_id)?.name ?? "" : "",
          Brand: a.brand_id ? brandMap.get(a.brand_id)?.name ?? "" : "",
          Process: a.process_id ? procMap.get(a.process_id)?.code ?? "" : "",
          Status: a.status,
          ShiftSlot: a.shift_slot,
          IsBackup: a.is_backup ? "Yes" : "No",
          Notes: a.notes ?? "",
        };
      });
  } else if (type === "employee" && roster) {
    filename = `employee-summary-${roster.year}-${String(roster.month).padStart(2, "0")}`;
    const rAssign = db.roster_assignments.filter((a) => a.roster_id === roster.id);
    rows = db.employees.map((emp) => {
      const empRows = rAssign.filter((a) => a.employee_id === emp.id);
      const workDays = new Set(empRows.filter((a) => a.status === "working").map((a) => a.work_date)).size;
      const offs = new Set(empRows.filter((a) => a.status === "weekly_off").map((a) => a.work_date)).size;
      const leaves = new Set(empRows.filter((a) => a.status === "leave").map((a) => a.work_date)).size;
      const compOffs = new Set(empRows.filter((a) => a.status === "comp_off").map((a) => a.work_date)).size;
      const holidays = new Set(empRows.filter((a) => a.status === "public_holiday").map((a) => a.work_date)).size;
      return {
        EmployeeCode: emp.employee_code,
        FullName: emp.full_name,
        Pod: emp.pod_id ? podMap.get(emp.pod_id)?.name ?? "" : "",
        WorkingDays: workDays,
        WeeklyOffs: offs,
        Leaves: leaves,
        CompOffs: compOffs,
        PublicHolidays: holidays,
        LeaveBalance: emp.leave_balance,
        CompOffBalance: emp.comp_off_balance,
      };
    });
  } else if ((type === "brand" || type === "process") && roster) {
    const val = validateRoster({
      rosterId: roster.id,
      month: roster.month,
      year: roster.year,
      assignments: db.roster_assignments.filter((a) => a.roster_id === roster.id),
      snapshot: db,
    });
    if (type === "brand") {
      filename = `brand-coverage-${roster.year}-${String(roster.month).padStart(2, "0")}`;
      rows = val.brandCoverage.map((b) => ({
        BrandCode: b.brandCode,
        BrandName: b.brandName,
        StaffingModel: b.staffingModel,
        RequiredSlots: b.requiredSlots,
        CoveredSlots: b.coveredSlots,
        CoveragePct: b.coveragePct,
        GapDays: b.gapDays,
      }));
    } else {
      filename = `process-coverage-${roster.year}-${String(roster.month).padStart(2, "0")}`;
      rows = val.processCoverage.map((p) => ({
        ProcessCode: p.processCode,
        ProcessName: p.processName,
        RequiredSlots: p.requiredSlots,
        CoveredSlots: p.coveredSlots,
        CoveragePct: p.coveragePct,
      }));
    }
  } else if (type === "pod") {
    filename = "pod-report";
    rows = db.pods.map((pod) => {
      const members = db.employees.filter((e) => e.pod_id === pod.id && e.status === "active");
      const brands = db.brands.filter((b) => b.pod_id === pod.id && b.is_active);
      const lead = pod.lead_employee_id ? empMap.get(pod.lead_employee_id)?.full_name ?? "" : "";
      return {
        PodCode: pod.code,
        PodName: pod.name,
        PodLead: lead,
        ActiveEmployees: members.length,
        AssignedBrands: brands.length,
        SingleResourceBrands: brands.filter((b) => b.staffing_model === "single_resource").length,
        MultiResourceBrands: brands.filter((b) => b.staffing_model === "multi_resource").length,
      };
    });
  } else if (type === "leaves") {
    filename = "leave-report";
    rows = db.leaves.map((lv) => ({
      EmployeeCode: empMap.get(lv.employee_id)?.employee_code ?? "",
      EmployeeName: empMap.get(lv.employee_id)?.full_name ?? "",
      LeaveType: lv.leave_type,
      StartDate: lv.start_date,
      EndDate: lv.end_date,
      TotalDays: lv.total_days,
      Status: lv.status,
      Reason: lv.reason,
    }));
  } else if (type === "conflicts" && roster) {
    filename = `conflicts-${roster.year}-${String(roster.month).padStart(2, "0")}`;
    rows = db.scheduling_conflicts
      .filter((c) => c.roster_id === roster.id)
      .map((c) => ({
        ConflictCode: c.conflict_code,
        Severity: c.severity,
        Mandatory: c.is_mandatory ? "Yes" : "Preference",
        Type: c.type,
        Date: c.conflict_date,
        Brand: c.brand_id ? brandMap.get(c.brand_id)?.name ?? "" : "",
        Process: c.process_id ? procMap.get(c.process_id)?.code ?? "" : "",
        Employee: c.employee_id ? empMap.get(c.employee_id)?.full_name ?? "" : "",
        Status: c.status,
        Description: c.description,
        SuggestedResolution: c.suggested_resolution,
      }));
  }

  if (format === "csv") {
    const headers = rows.length > 0 ? Object.keys(rows[0]) : ["Message"];
    const lines = [
      headers.join(","),
      ...rows.map((r) => headers.map((h) => csvEscape(r[h])).join(",")),
    ];
    return new NextResponse(lines.join("\n"), {
      status: 200,
      headers: {
        "Content-Type": "text/csv; charset=utf-8",
        "Content-Disposition": `attachment; filename="${filename}.csv"`,
      },
    });
  }

  if (format === "xlsx") {
    const wb = XLSX.utils.book_new();
    const ws = XLSX.utils.json_to_sheet(rows.length > 0 ? rows : [{ Message: "No records" }]);
    XLSX.utils.book_append_sheet(wb, ws, "Report");
    const buffer = XLSX.write(wb, { type: "buffer", bookType: "xlsx" }) as Buffer;
    return new NextResponse(new Uint8Array(buffer), {
      status: 200,
      headers: {
        "Content-Type": "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet",
        "Content-Disposition": `attachment; filename="${filename}.xlsx"`,
      },
    });
  }

  return NextResponse.json({
    type,
    roster: roster ? { id: roster.id, title: roster.title, month: roster.month, year: roster.year } : null,
    rows,
    total: rows.length,
  });
}
