import { NextRequest, NextResponse } from "next/server";
import { canManageOrg, requireRole, requireSession } from "@/lib/auth/session";
import {
  loadDb,
  logActivityPersist,
  syncTableInsert,
} from "@/lib/db/store";
import { podCreateSchema } from "@/lib/validations/schemas";
import { generateId } from "@/lib/utils/cn";
import type { Pod } from "@/types/domain";

export async function GET() {
  const auth = await requireSession();
  if (auth.error) return auth.error;
  const db = await loadDb();
  const empMap = new Map(db.employees.map((e) => [e.id, e]));

  const latestRoster = [...db.roster].sort(
    (a, b) => b.year * 12 + b.month - (a.year * 12 + a.month)
  )[0];

  const pods = db.pods
    .map((pod) => {
      const members = db.employees.filter((e) => e.pod_id === pod.id && e.status === "active");
      const podBrands = db.brands.filter((b) => b.pod_id === pod.id && b.is_active);
      const lead = pod.lead_employee_id ? empMap.get(pod.lead_employee_id) : null;
      const openConflicts = latestRoster
        ? db.scheduling_conflicts.filter(
            (c) =>
              c.roster_id === latestRoster.id &&
              c.status === "open" &&
              c.is_mandatory &&
              (podBrands.some((b) => b.id === c.brand_id) ||
                members.some((m) => m.id === c.employee_id))
          ).length
        : 0;
      return {
        ...pod,
        lead_name: lead?.full_name ?? "Unassigned",
        lead_email: lead?.email ?? "",
        member_count: members.length,
        brand_count: podBrands.length,
        open_conflicts: openConflicts,
        brands: podBrands.map((b) => ({ id: b.id, name: b.name, code: b.code, staffing_model: b.staffing_model })),
        members: members.map((m) => ({ id: m.id, full_name: m.full_name, employee_code: m.employee_code, role: m.role })),
      };
    })
    .sort((a, b) => a.name.localeCompare(b.name));

  return NextResponse.json({ pods, canManage: canManageOrg(auth.session.role) });
}

export async function POST(req: NextRequest) {
  const auth = await requireRole(["admin", "operations_manager"]);
  if (auth.error) return auth.error;
  const body = await req.json();
  const parsed = podCreateSchema.safeParse(body);
  if (!parsed.success) {
    return NextResponse.json({ error: "Validation failed" }, { status: 400 });
  }
  const db = await loadDb();
  const now = new Date().toISOString();
  const pod: Pod = {
    id: generateId(),
    name: parsed.data.name.trim(),
    code: parsed.data.code,
    description: parsed.data.description ?? null,
    lead_employee_id: parsed.data.lead_employee_id || null,
    is_active: parsed.data.is_active,
    created_at: now,
    updated_at: now,
  };
  db.pods.push(pod);
  await syncTableInsert("pods", pod as unknown as Record<string, unknown>, db);
  await logActivityPersist(db, {
    actor_id: auth.session.userId,
    actor_name: auth.session.fullName,
    action: "POD_CREATED",
    entity_type: "pod",
    entity_id: pod.id,
    details: { name: pod.name, code: pod.code },
  });
  return NextResponse.json({ pod }, { status: 201 });
}
