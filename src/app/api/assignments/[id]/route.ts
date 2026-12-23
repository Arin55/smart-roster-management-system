import { NextRequest, NextResponse } from "next/server";
import { requireRole } from "@/lib/auth/session";
import {
  loadDb,
  logActivityPersist,
  syncTableDelete,
  syncTableUpdate,
} from "@/lib/db/store";
import { revalidateRosterAndPersist } from "@/services/roster.service";

export async function PATCH(
  req: NextRequest,
  context: { params: Promise<{ id: string }> }
) {
  const auth = await requireRole(["admin", "operations_manager"]);
  if (auth.error) return auth.error;
  const { id } = await context.params;
  const body = await req.json();
  const db = await loadDb();
  const idx = db.employee_assignments.findIndex((a) => a.id === id);
  if (idx === -1) return NextResponse.json({ error: "Assignment not found." }, { status: 404 });

  const patch = {
    status: body.status ?? db.employee_assignments[idx].status,
    is_primary: body.is_primary ?? db.employee_assignments[idx].is_primary,
    allocation_pct: body.allocation_pct ?? db.employee_assignments[idx].allocation_pct,
    shift_slot: body.shift_slot ?? db.employee_assignments[idx].shift_slot,
    end_date: body.end_date !== undefined ? body.end_date : db.employee_assignments[idx].end_date,
    updated_at: new Date().toISOString(),
  };
  db.employee_assignments[idx] = { ...db.employee_assignments[idx], ...patch };
  await syncTableUpdate("employee_assignments", id, patch, db);

  const latest = [...db.roster].sort((a, b) => b.year * 12 + b.month - (a.year * 12 + a.month))[0];
  if (latest) await revalidateRosterAndPersist({ db, rosterId: latest.id });

  await logActivityPersist(db, {
    actor_id: auth.session.userId,
    actor_name: auth.session.fullName,
    action: "ASSIGNMENT_UPDATED",
    entity_type: "employee_assignment",
    entity_id: id,
    details: patch,
  });
  return NextResponse.json({ assignment: db.employee_assignments[idx] });
}

export async function DELETE(
  _req: NextRequest,
  context: { params: Promise<{ id: string }> }
) {
  const auth = await requireRole(["admin", "operations_manager"]);
  if (auth.error) return auth.error;
  const { id } = await context.params;
  const db = await loadDb();
  const idx = db.employee_assignments.findIndex((a) => a.id === id);
  if (idx === -1) return NextResponse.json({ error: "Assignment not found." }, { status: 404 });
  db.employee_assignments.splice(idx, 1);
  await syncTableDelete("employee_assignments", id, db);

  const latest = [...db.roster].sort((a, b) => b.year * 12 + b.month - (a.year * 12 + a.month))[0];
  if (latest) await revalidateRosterAndPersist({ db, rosterId: latest.id });

  await logActivityPersist(db, {
    actor_id: auth.session.userId,
    actor_name: auth.session.fullName,
    action: "ASSIGNMENT_DELETED",
    entity_type: "employee_assignment",
    entity_id: id,
    details: null,
  });
  return NextResponse.json({ ok: true });
}
