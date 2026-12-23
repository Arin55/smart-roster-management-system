import { NextRequest, NextResponse } from "next/server";
import { requireRole } from "@/lib/auth/session";
import { loadDb, logActivityPersist, syncTableUpdate } from "@/lib/db/store";

export async function PATCH(req: NextRequest) {
  const auth = await requireRole(["admin", "operations_manager", "pod_lead"]);
  if (auth.error) return auth.error;

  const { id, status } = await req.json();
  if (!id || !["open", "acknowledged", "resolved", "ignored"].includes(status)) {
    return NextResponse.json({ error: "Invalid conflict update payload." }, { status: 400 });
  }

  const db = await loadDb();
  const conflict = db.scheduling_conflicts.find((c) => c.id === id);
  if (!conflict) return NextResponse.json({ error: "Conflict not found." }, { status: 404 });

  const now = new Date().toISOString();
  conflict.status = status;
  conflict.resolved_by = status === "resolved" ? auth.session.userId : null;
  conflict.resolved_at = status === "resolved" ? now : null;
  conflict.updated_at = now;

  await syncTableUpdate(
    "scheduling_conflicts",
    id,
    {
      status: conflict.status,
      resolved_by: conflict.resolved_by,
      resolved_at: conflict.resolved_at,
      updated_at: now,
    },
    db
  );

  await logActivityPersist(db, {
    actor_id: auth.session.userId,
    actor_name: auth.session.fullName,
    action: `CONFLICT_${status.toUpperCase()}`,
    entity_type: "scheduling_conflict",
    entity_id: id,
    details: { code: conflict.conflict_code, date: conflict.conflict_date },
  });

  return NextResponse.json({ conflict });
}
