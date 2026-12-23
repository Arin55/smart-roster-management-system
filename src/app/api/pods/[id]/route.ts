import { NextRequest, NextResponse } from "next/server";
import { requireRole } from "@/lib/auth/session";
import {
  loadDb,
  logActivityPersist,
  syncTableDelete,
  syncTableUpdate,
} from "@/lib/db/store";
import { podUpdateSchema } from "@/lib/validations/schemas";

export async function PATCH(
  req: NextRequest,
  context: { params: Promise<{ id: string }> }
) {
  const auth = await requireRole(["admin", "operations_manager"]);
  if (auth.error) return auth.error;
  const { id } = await context.params;
  const body = await req.json();
  const parsed = podUpdateSchema.safeParse(body);
  if (!parsed.success) {
    return NextResponse.json({ error: "Validation failed" }, { status: 400 });
  }
  const db = await loadDb();
  const idx = db.pods.findIndex((p) => p.id === id);
  if (idx === -1) return NextResponse.json({ error: "Pod not found." }, { status: 404 });
  const patch = { ...parsed.data, updated_at: new Date().toISOString() };
  db.pods[idx] = { ...db.pods[idx], ...patch };
  await syncTableUpdate("pods", id, patch, db);
  await logActivityPersist(db, {
    actor_id: auth.session.userId,
    actor_name: auth.session.fullName,
    action: "POD_UPDATED",
    entity_type: "pod",
    entity_id: id,
    details: { name: db.pods[idx].name },
  });
  return NextResponse.json({ pod: db.pods[idx] });
}

export async function DELETE(
  _req: NextRequest,
  context: { params: Promise<{ id: string }> }
) {
  const auth = await requireRole(["admin", "operations_manager"]);
  if (auth.error) return auth.error;
  const { id } = await context.params;
  const db = await loadDb();
  const idx = db.pods.findIndex((p) => p.id === id);
  if (idx === -1) return NextResponse.json({ error: "Pod not found." }, { status: 404 });
  db.pods.splice(idx, 1);
  await syncTableDelete("pods", id, db);
  return NextResponse.json({ ok: true });
}
