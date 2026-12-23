import { NextRequest, NextResponse } from "next/server";
import { requireRole } from "@/lib/auth/session";
import {
  loadDb,
  logActivityPersist,
  syncTableDelete,
  syncTableUpdate,
} from "@/lib/db/store";
import { brandUpdateSchema } from "@/lib/validations/schemas";

export async function PATCH(
  req: NextRequest,
  context: { params: Promise<{ id: string }> }
) {
  const auth = await requireRole(["admin", "operations_manager"]);
  if (auth.error) return auth.error;
  const { id } = await context.params;

  const body = await req.json();
  const parsed = brandUpdateSchema.safeParse(body);
  if (!parsed.success) {
    return NextResponse.json(
      { error: "Validation failed", details: parsed.error.flatten() },
      { status: 400 }
    );
  }
  const db = await loadDb();
  const idx = db.brands.findIndex((b) => b.id === id);
  if (idx === -1) return NextResponse.json({ error: "Brand not found." }, { status: 404 });

  const patch = { ...parsed.data, updated_at: new Date().toISOString() };
  db.brands[idx] = { ...db.brands[idx], ...patch };
  await syncTableUpdate("brands", id, patch, db);
  await logActivityPersist(db, {
    actor_id: auth.session.userId,
    actor_name: auth.session.fullName,
    action: "BRAND_UPDATED",
    entity_type: "brand",
    entity_id: id,
    details: { name: db.brands[idx].name, fields: Object.keys(parsed.data) },
  });

  return NextResponse.json({ brand: db.brands[idx] });
}

export async function DELETE(
  _req: NextRequest,
  context: { params: Promise<{ id: string }> }
) {
  const auth = await requireRole(["admin", "operations_manager"]);
  if (auth.error) return auth.error;
  const { id } = await context.params;

  const db = await loadDb();
  const idx = db.brands.findIndex((b) => b.id === id);
  if (idx === -1) return NextResponse.json({ error: "Brand not found." }, { status: 404 });
  const removed = db.brands[idx];
  db.brands.splice(idx, 1);
  db.operating_rules = db.operating_rules.filter((r) => r.brand_id !== id);
  db.employee_assignments = db.employee_assignments.filter((a) => a.brand_id !== id);
  await syncTableDelete("brands", id, db);
  await logActivityPersist(db, {
    actor_id: auth.session.userId,
    actor_name: auth.session.fullName,
    action: "BRAND_DELETED",
    entity_type: "brand",
    entity_id: id,
    details: { name: removed.name, code: removed.code },
  });
  return NextResponse.json({ ok: true });
}
