import { NextRequest, NextResponse } from "next/server";
import { canManageOrg, canReviewLeaves, requireSession } from "@/lib/auth/session";
import {
  loadDb,
  logActivityPersist,
  syncTableInsert,
} from "@/lib/db/store";
import { leaveCreateSchema } from "@/lib/validations/schemas";
import { generateId } from "@/lib/utils/cn";
import { countDaysInclusive } from "@/lib/utils/dates";
import type { LeaveRequest } from "@/types/domain";

export async function GET(req: NextRequest) {
  const auth = await requireSession();
  if (auth.error) return auth.error;

  const db = await loadDb();
  const statusFilter = new URL(req.url).searchParams.get("status") ?? "";
  const empMap = new Map(db.employees.map((e) => [e.id, e]));
  const brandMap = new Map(db.brands.map((b) => [b.id, b]));

  let list = db.leaves;
  // Role-based scoping on leaves!
  if (auth.session.role === "employee" && auth.session.employeeId) {
    list = list.filter((l) => l.employee_id === auth.session.employeeId);
  } else if (auth.session.role === "pod_lead" && auth.session.employeeId) {
    const leadEmp = empMap.get(auth.session.employeeId);
    if (leadEmp?.pod_id) {
      list = list.filter((l) => {
        const emp = empMap.get(l.employee_id);
        return emp?.pod_id === leadEmp.pod_id || l.employee_id === leadEmp.id;
      });
    }
  }
  if (statusFilter) list = list.filter((l) => l.status === statusFilter);

  const enriched = list
    .map((lv) => {
      const emp = empMap.get(lv.employee_id);
      const impactedBrandIds = Array.from(
        new Set(
          db.employee_assignments
            .filter((a) => a.employee_id === lv.employee_id && a.status === "active")
            .map((a) => a.brand_id)
        )
      );
      const impactedBrands = impactedBrandIds
        .map((id) => brandMap.get(id))
        .filter(Boolean)
        .map((b) => ({
          id: b!.id,
          name: b!.name,
          code: b!.code,
          staffing_model: b!.staffing_model,
        }));
      return {
        ...lv,
        employee_name: emp?.full_name ?? "Unknown",
        employee_code: emp?.employee_code ?? "",
        leave_balance: emp?.leave_balance ?? 0,
        comp_off_balance: emp?.comp_off_balance ?? 0,
        impacted_brands: impactedBrands,
      };
    })
    .sort((a, b) => b.created_at.localeCompare(a.created_at));

  return NextResponse.json({
    leaves: enriched,
    canReview: canReviewLeaves(auth.session.role),
    canManageAll: canManageOrg(auth.session.role),
  });
}

export async function POST(req: NextRequest) {
  const auth = await requireSession();
  if (auth.error) return auth.error;

  const body = await req.json();
  const parsed = leaveCreateSchema.safeParse(body);
  if (!parsed.success) {
    return NextResponse.json(
      { error: "Validation failed", details: parsed.error.flatten() },
      { status: 400 }
    );
  }
  if (parsed.data.end_date < parsed.data.start_date) {
    return NextResponse.json(
      { error: "End date must be on or after start date." },
      { status: 400 }
    );
  }

  // Employees can only apply for their own leave
  if (auth.session.role === "employee" && auth.session.employeeId !== parsed.data.employee_id) {
    return NextResponse.json(
      { error: "Employees can only submit leave requests for themselves." },
      { status: 403 }
    );
  }

  const db = await loadDb();
  const emp = db.employees.find((e) => e.id === parsed.data.employee_id);
  if (!emp) return NextResponse.json({ error: "Employee not found." }, { status: 404 });

  const totalDays = countDaysInclusive(parsed.data.start_date, parsed.data.end_date);
  const now = new Date().toISOString();
  const leave: LeaveRequest = {
    id: generateId(),
    employee_id: parsed.data.employee_id,
    leave_type: parsed.data.leave_type,
    start_date: parsed.data.start_date,
    end_date: parsed.data.end_date,
    total_days: totalDays,
    reason: parsed.data.reason.trim(),
    status: "pending",
    reviewed_by: null,
    reviewed_at: null,
    review_notes: null,
    created_at: now,
    updated_at: now,
  };

  db.leaves.unshift(leave);
  await syncTableInsert("leaves", leave as unknown as Record<string, unknown>, db);
  await logActivityPersist(db, {
    actor_id: auth.session.userId,
    actor_name: auth.session.fullName,
    action: "LEAVE_APPLIED",
    entity_type: "leave",
    entity_id: leave.id,
    details: {
      employee: emp.full_name,
      type: leave.leave_type,
      dates: `${leave.start_date} to ${leave.end_date}`,
      total_days: totalDays,
    },
  });

  return NextResponse.json({ leave }, { status: 201 });
}
