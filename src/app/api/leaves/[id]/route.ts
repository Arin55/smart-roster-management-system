import { NextRequest, NextResponse } from "next/server";
import { requireSession } from "@/lib/auth/session";
import {
  loadDb,
  logActivityPersist,
  syncTableUpdate,
} from "@/lib/db/store";
import { leaveReviewSchema } from "@/lib/validations/schemas";
import { applyLeaveToRostersAndRevalidate } from "@/services/roster.service";

export async function PATCH(
  req: NextRequest,
  context: { params: Promise<{ id: string }> }
) {
  const auth = await requireSession();
  if (auth.error) return auth.error;
  const { id } = await context.params;

  const body = await req.json();
  const parsed = leaveReviewSchema.safeParse(body);
  if (!parsed.success) {
    return NextResponse.json({ error: "Validation failed" }, { status: 400 });
  }

  const db = await loadDb();
  const idx = db.leaves.findIndex((l) => l.id === id);
  if (idx === -1) return NextResponse.json({ error: "Leave request not found." }, { status: 404 });
  const leave = db.leaves[idx];

  // Authorization check: employees can only cancel their own pending leave
  if (parsed.data.status === "cancelled") {
    if (
      auth.session.role === "employee" &&
      leave.employee_id !== auth.session.employeeId
    ) {
      return NextResponse.json({ error: "Forbidden." }, { status: 403 });
    }
  } else {
    // Approve / Reject requires ops/admin or pod_lead for their own pod
    if (auth.session.role === "employee") {
      return NextResponse.json(
        { error: "Only Pod Leads, Operations Managers, or Admins can review leaves." },
        { status: 403 }
      );
    }
    if (auth.session.role === "pod_lead" && auth.session.employeeId) {
      const lead = db.employees.find((e) => e.id === auth.session.employeeId);
      const targetEmp = db.employees.find((e) => e.id === leave.employee_id);
      if (!lead?.pod_id || lead.pod_id !== targetEmp?.pod_id) {
        return NextResponse.json(
          { error: "Pod Leads can only review leave requests for their assigned pod." },
          { status: 403 }
        );
      }
    }
  }

  const now = new Date().toISOString();
  const prevStatus = leave.status;
  leave.status = parsed.data.status;
  leave.reviewed_by = auth.session.userId;
  leave.reviewed_at = now;
  leave.review_notes = parsed.data.review_notes ?? leave.review_notes;
  leave.updated_at = now;

  await syncTableUpdate(
    "leaves",
    leave.id,
    {
      status: leave.status,
      reviewed_by: leave.reviewed_by,
      reviewed_at: leave.reviewed_at,
      review_notes: leave.review_notes,
      updated_at: now,
    },
    db
  );

  // Update balances & automatically revalidate existing rosters upon approval!
  let impact: { affectedRosterIds: string[]; impactedBrands: string[]; newConflicts: number } | null = null;
  const emp = db.employees.find((e) => e.id === leave.employee_id);

  if (parsed.data.status === "approved" && prevStatus !== "approved") {
    if (emp) {
      if (leave.leave_type === "comp_off") {
        emp.comp_off_balance = Math.max(0, emp.comp_off_balance - leave.total_days);
        await syncTableUpdate(
          "employees",
          emp.id,
          { comp_off_balance: emp.comp_off_balance, updated_at: now },
          db
        );
      } else {
        emp.leave_balance = Math.max(0, emp.leave_balance - leave.total_days);
        await syncTableUpdate(
          "employees",
          emp.id,
          { leave_balance: emp.leave_balance, updated_at: now },
          db
        );
      }
    }
    impact = await applyLeaveToRostersAndRevalidate({
      db,
      employeeId: leave.employee_id,
      startDate: leave.start_date,
      endDate: leave.end_date,
      leaveType: leave.leave_type,
    });
  }

  await logActivityPersist(db, {
    actor_id: auth.session.userId,
    actor_name: auth.session.fullName,
    action: `LEAVE_${parsed.data.status.toUpperCase()}`,
    entity_type: "leave",
    entity_id: leave.id,
    details: {
      employee: emp?.full_name ?? leave.employee_id,
      dates: `${leave.start_date} to ${leave.end_date}`,
      impact,
    },
  });

  return NextResponse.json({ leave, impact });
}
