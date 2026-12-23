import { NextRequest, NextResponse } from "next/server";
import { requireRole } from "@/lib/auth/session";
import {
  loadDb,
  logActivityPersist,
  syncTableDelete,
  syncTableUpdate,
} from "@/lib/db/store";
import { processUpdateSchema } from "@/lib/validations/schemas";

export async function PATCH(
  req: NextRequest,
  context: { params: Promise<{ id: string }> }
) {
  const auth = await requireRole(["admin", "operations_manager"]);
  if (auth.error) return auth.error;
  const { id } = await context.params;
  const body = await req.json();
  const parsed = processUpdateSchema.safeParse(body);
  if (!parsed.success) {
    return NextResponse.json({ error: "Validation failed" }, { status: 400 });
  }
  const db = await loadDb();
  const idx = db.processes.findIndex((p) => p.id === id);
  if (idx === -1) return NextResponse.json({ error: "Process not found." }, { status: 404 });
  const patch = { ...parsed.data, updated_at: new Date().toISOString() };
  db.processes[idx] = { ...db.processes[idx], ...patch };
  await syncTableUpdate("processes", id, patch, db);
  await logActivityPersist(db, {
    actor_id: auth.session.userId,
    actor_name: auth.session.fullName,
    action: "PROCESS_UPDATED",
    entity_type: "process",
    entity_id: id,
    details: { name: db.processes[idx].name },
  });
  return NextResponse.json({ process: db.processes[idx] });
}

export async function DELETE(
  _req: NextRequest,
  context: { params: Promise<{ id: string }> }
) {
  const auth = await requireRole(["admin", "operations_manager"]);
  if (auth.error) return auth.error;
  const { id } = await context.params;
  const db = await loadDb();
  const idx = db.processes.findIndex((p) => p.id === id);
  if (idx === -1) return NextResponse.json({ error: "Process not found." }, { status: 404 });
  const removed = db.processes[idx];
  db.processes.splice(idx, 1);
  await syncTableDelete("processes", id, db);
  await logActivityPersist(db, {
    actor_id: auth.session.userId,
    actor_name: auth.session.fullName,
    action: "PROCESS_DELETED",
    entity_type: "process",
    entity_id: id,
    details: { name: removed.name, code: removed.code },
  });
  return NextResponse.json({ ok: true });
}
