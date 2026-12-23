import { NextRequest, NextResponse } from "next/server";
import { canManageOrg, requireRole, requireSession } from "@/lib/auth/session";
import {
  loadDb,
  logActivityPersist,
  syncTableInsert,
} from "@/lib/db/store";
import { processCreateSchema } from "@/lib/validations/schemas";
import { generateId } from "@/lib/utils/cn";
import type { Process } from "@/types/domain";

export async function GET() {
  const auth = await requireSession();
  if (auth.error) return auth.error;

  const db = await loadDb();
  const processes = db.processes
    .map((p) => {
      const assignedEmpCount = new Set(
        db.employee_assignments
          .filter((a) => a.process_id === p.id && a.status === "active")
          .map((a) => a.employee_id)
      ).size;
      const brandCount = new Set(
        db.operating_rules
          .filter((r) => r.process_id === p.id && r.is_active)
          .map((r) => r.brand_id)
      ).size;
      return {
        ...p,
        assigned_employee_count: assignedEmpCount,
        brand_count: brandCount,
      };
    })
    .sort((a, b) => a.code.localeCompare(b.code));

  return NextResponse.json({ processes, canManage: canManageOrg(auth.session.role) });
}

export async function POST(req: NextRequest) {
  const auth = await requireRole(["admin", "operations_manager"]);
  if (auth.error) return auth.error;

  const body = await req.json();
  const parsed = processCreateSchema.safeParse(body);
  if (!parsed.success) {
    return NextResponse.json(
      { error: "Validation failed", details: parsed.error.flatten() },
      { status: 400 }
    );
  }
  const db = await loadDb();
  if (db.processes.some((p) => p.code.toUpperCase() === parsed.data.code)) {
    return NextResponse.json(
      { error: `Process code ${parsed.data.code} already exists.` },
      { status: 409 }
    );
  }
  const now = new Date().toISOString();
  const proc: Process = {
    id: generateId(),
    name: parsed.data.name.trim(),
    code: parsed.data.code,
    description: parsed.data.description ?? null,
    default_calendar_mode: parsed.data.default_calendar_mode,
    default_min_staffing: parsed.data.default_min_staffing,
    is_system: false,
    is_active: parsed.data.is_active,
    created_at: now,
    updated_at: now,
  };
  db.processes.push(proc);
  await syncTableInsert("processes", proc as unknown as Record<string, unknown>, db);
  await logActivityPersist(db, {
    actor_id: auth.session.userId,
    actor_name: auth.session.fullName,
    action: "PROCESS_CREATED",
    entity_type: "process",
    entity_id: proc.id,
    details: { name: proc.name, code: proc.code },
  });
  return NextResponse.json({ process: proc }, { status: 201 });
}
