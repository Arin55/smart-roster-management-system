import { NextRequest, NextResponse } from "next/server";
import { requireRole, requireSession } from "@/lib/auth/session";
import {
  loadDb,
  logActivityPersist,
  syncTableDelete,
  syncTableUpdate,
} from "@/lib/db/store";
import { employeeUpdateSchema } from "@/lib/validations/schemas";

export async function GET(
  _req: NextRequest,
  context: { params: Promise<{ id: string }> }
) {
  const auth = await requireSession();
  if (auth.error) return auth.error;
  const { id } = await context.params;
  const db = await loadDb();
  const employee = db.employees.find((e) => e.id === id);
  if (!employee) {
    return NextResponse.json({ error: "Employee not found." }, { status: 404 });
  }
  const brandMap = new Map(db.brands.map((b) => [b.id, b]));
  const procMap = new Map(db.processes.map((p) => [p.id, p]));
  const pod = db.pods.find((p) => p.id === employee.pod_id) ?? null;
  const lead = db.employees.find((e) => e.id === employee.pod_lead_id) ?? null;
  const assignments = db.employee_assignments
    .filter((a) => a.employee_id === id)
    .map((a) => ({
      ...a,
      brand_name: brandMap.get(a.brand_id)?.name ?? "Unknown",
      brand_code: brandMap.get(a.brand_id)?.code ?? "",
      process_name: procMap.get(a.process_id)?.name ?? "Unknown",
      process_code: procMap.get(a.process_id)?.code ?? "",
    }));
  const leaves = db.leaves
    .filter((l) => l.employee_id === id)
    .sort((a, b) => b.start_date.localeCompare(a.start_date));
  const availability = db.employee_availability
    .filter((a) => a.employee_id === id)
    .sort((a, b) => b.date.localeCompare(a.date));
  const rosterHistory = db.roster_assignments
    .filter((ra) => ra.employee_id === id)
    .sort((a, b) => b.work_date.localeCompare(a.work_date))
    .slice(0, 62)
    .map((ra) => ({
      ...ra,
      brand_code: ra.brand_id ? brandMap.get(ra.brand_id)?.code ?? "" : "",
      process_code: ra.process_id ? procMap.get(ra.process_id)?.code ?? "" : "",
    }));

  return NextResponse.json({
    employee,
    pod,
    lead,
    assignments,
    leaves,
    availability,
    rosterHistory,
  });
}

export async function PATCH(
  req: NextRequest,
  context: { params: Promise<{ id: string }> }
) {
  const auth = await requireRole(["admin", "operations_manager"]);
  if (auth.error) return auth.error;
  const { id } = await context.params;

  try {
    const body = await req.json();
    const parsed = employeeUpdateSchema.safeParse(body);
    if (!parsed.success) {
      return NextResponse.json(
        { error: "Validation failed", details: parsed.error.flatten() },
        { status: 400 }
      );
    }

    const db = await loadDb();
    const idx = db.employees.findIndex((e) => e.id === id);
    if (idx === -1) {
      return NextResponse.json({ error: "Employee not found." }, { status: 404 });
    }

    const patch = {
      ...parsed.data,
      updated_at: new Date().toISOString(),
    };
    db.employees[idx] = { ...db.employees[idx], ...patch };
    await syncTableUpdate("employees", id, patch, db);
    await logActivityPersist(db, {
      actor_id: auth.session.userId,
      actor_name: auth.session.fullName,
      action: "EMPLOYEE_UPDATED",
      entity_type: "employee",
      entity_id: id,
      details: { fields: Object.keys(parsed.data), name: db.employees[idx].full_name },
    });

    return NextResponse.json({ employee: db.employees[idx] });
  } catch (err) {
    console.error("Update employee error:", err);
    return NextResponse.json({ error: "Failed to update employee." }, { status: 500 });
  }
}

export async function DELETE(
  _req: NextRequest,
  context: { params: Promise<{ id: string }> }
) {
  const auth = await requireRole(["admin", "operations_manager"]);
  if (auth.error) return auth.error;
  const { id } = await context.params;

  const db = await loadDb();
  const idx = db.employees.findIndex((e) => e.id === id);
  if (idx === -1) {
    return NextResponse.json({ error: "Employee not found." }, { status: 404 });
  }
  const removed = db.employees[idx];
  db.employees.splice(idx, 1);
  db.employee_assignments = db.employee_assignments.filter((a) => a.employee_id !== id);
  await syncTableDelete("employees", id, db);
  await logActivityPersist(db, {
    actor_id: auth.session.userId,
    actor_name: auth.session.fullName,
    action: "EMPLOYEE_DELETED",
    entity_type: "employee",
    entity_id: id,
    details: { name: removed.full_name, code: removed.employee_code },
  });

  return NextResponse.json({ ok: true });
}
