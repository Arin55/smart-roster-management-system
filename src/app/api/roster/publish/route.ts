import { NextRequest, NextResponse } from "next/server";
import { requireRole } from "@/lib/auth/session";
import {
  loadDb,
  logActivityPersist,
  syncTableInsert,
  syncTableUpdate,
} from "@/lib/db/store";
import { generateId } from "@/lib/utils/cn";
import { revalidateRosterAndPersist } from "@/services/roster.service";

export async function POST(req: NextRequest) {
  const auth = await requireRole(["admin", "operations_manager", "pod_lead"]);
  if (auth.error) return auth.error;

  const { rosterId, action, comments, force } = await req.json();
  const db = await loadDb();
  const roster = db.roster.find((r) => r.id === rosterId);
  if (!roster) return NextResponse.json({ error: "Roster not found." }, { status: 404 });

  const now = new Date().toISOString();

  if (action === "approve_pod") {
    const approval = {
      id: generateId(),
      roster_id: rosterId,
      pod_id: auth.session.employeeId
        ? db.employees.find((e) => e.id === auth.session.employeeId)?.pod_id ?? null
        : null,
      approver_id: auth.session.userId,
      role: auth.session.role,
      status: "approved" as const,
      comments: comments || "Pod roster reviewed and approved.",
      decided_at: now,
      created_at: now,
      updated_at: now,
    };
    db.roster_approvals.push(approval);
    await syncTableInsert("roster_approvals", approval as unknown as Record<string, unknown>, db);
    await logActivityPersist(db, {
      actor_id: auth.session.userId,
      actor_name: auth.session.fullName,
      action: "ROSTER_POD_APPROVED",
      entity_type: "roster",
      entity_id: rosterId,
      details: { comments },
    });
    return NextResponse.json({ ok: true, approval });
  }

  // Publish requires admin or operations_manager
  if (auth.session.role === "pod_lead") {
    return NextResponse.json(
      { error: "Only Operations Managers or Admins can publish the final roster." },
      { status: 403 }
    );
  }

  // Revalidate before publishing so we never silently publish an invalid roster!
  const val = await revalidateRosterAndPersist({ db, rosterId });
  const criticalCount = val.conflicts.filter((c) => c.severity === "critical").length;
  if (criticalCount > 0 && !force) {
    return NextResponse.json(
      {
        error: `Cannot publish roster with ${criticalCount} critical unresolved conflict(s). Resolve gaps or confirm override publish.`,
        criticalCount,
        coveragePct: val.coveragePct,
      },
      { status: 409 }
    );
  }

  roster.status = "published";
  roster.published_by = auth.session.userId;
  roster.published_at = now;
  roster.updated_at = now;
  await syncTableUpdate(
    "roster",
    rosterId,
    {
      status: "published",
      published_by: roster.published_by,
      published_at: now,
      updated_at: now,
    },
    db
  );

  await logActivityPersist(db, {
    actor_id: auth.session.userId,
    actor_name: auth.session.fullName,
    action: "ROSTER_PUBLISHED",
    entity_type: "roster",
    entity_id: rosterId,
    details: { coverage_pct: val.coveragePct, critical_conflicts: criticalCount, forced: Boolean(force) },
  });

  return NextResponse.json({ ok: true, roster });
}
