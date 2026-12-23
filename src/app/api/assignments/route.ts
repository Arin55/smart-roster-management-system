import { NextRequest, NextResponse } from "next/server";
import { canManageOrg, requireRole, requireSession } from "@/lib/auth/session";
import {
  loadDb,
  logActivityPersist,
  syncTableInsert,
} from "@/lib/db/store";
import { assignmentCreateSchema } from "@/lib/validations/schemas";
import { generateId } from "@/lib/utils/cn";
import type { EmployeeAssignment } from "@/types/domain";
import { revalidateRosterAndPersist } from "@/services/roster.service";

export async function GET(req: NextRequest) {
  const auth = await requireSession();
  if (auth.error) return auth.error;

  const db = await loadDb();
  const url = new URL(req.url);
  const employeeId = url.searchParams.get("employeeId") ?? "";
  const brandId = url.searchParams.get("brandId") ?? "";
  const processId = url.searchParams.get("processId") ?? "";

  const empMap = new Map(db.employees.map((e) => [e.id, e]));
  const brandMap = new Map(db.brands.map((b) => [b.id, b]));
  const procMap = new Map(db.processes.map((p) => [p.id, p]));

  let list = db.employee_assignments.map((a) => ({
    ...a,
    employee_name: empMap.get(a.employee_id)?.full_name ?? "Unknown",
    employee_code: empMap.get(a.employee_id)?.employee_code ?? "",
    brand_name: brandMap.get(a.brand_id)?.name ?? "Unknown",
    brand_code: brandMap.get(a.brand_id)?.code ?? "",
    staffing_model: brandMap.get(a.brand_id)?.staffing_model ?? "single_resource",
    process_name: procMap.get(a.process_id)?.name ?? "Unknown",
    process_code: procMap.get(a.process_id)?.code ?? "",
  }));

  if (employeeId) list = list.filter((a) => a.employee_id === employeeId);
  if (brandId) list = list.filter((a) => a.brand_id === brandId);
  if (processId) list = list.filter((a) => a.process_id === processId);

  return NextResponse.json({
    assignments: list.sort((a, b) => a.brand_name.localeCompare(b.brand_name) || a.employee_name.localeCompare(b.employee_name)),
    canManage: canManageOrg(auth.session.role),
  });
}

export async function POST(req: NextRequest) {
  const auth = await requireRole(["admin", "operations_manager"]);
  if (auth.error) return auth.error;

  const body = await req.json();
  const parsed = assignmentCreateSchema.safeParse(body);
  if (!parsed.success) {
    return NextResponse.json(
      { error: "Validation failed", details: parsed.error.flatten() },
      { status: 400 }
    );
  }
  const db = await loadDb();
  const dup = db.employee_assignments.find(
    (a) =>
      a.status === "active" &&
      a.employee_id === parsed.data.employee_id &&
      a.brand_id === parsed.data.brand_id &&
      a.process_id === parsed.data.process_id
  );
  if (dup) {
    return NextResponse.json(
      { error: "This active employee-brand-process assignment already exists." },
      { status: 409 }
    );
  }
  const now = new Date().toISOString();
  const assignment: EmployeeAssignment = {
    id: generateId(),
    employee_id: parsed.data.employee_id,
    brand_id: parsed.data.brand_id,
    process_id: parsed.data.process_id,
    is_primary: parsed.data.is_primary,
    allocation_pct: parsed.data.allocation_pct,
    shift_slot: parsed.data.shift_slot,
    start_date: parsed.data.start_date,
    end_date: parsed.data.end_date ?? null,
    status: parsed.data.status,
    created_at: now,
    updated_at: now,
  };
  db.employee_assignments.push(assignment);
  await syncTableInsert("employee_assignments", assignment as unknown as Record<string, unknown>, db);

  // Revalidate latest roster to detect incompatible/overlapping assignments immediately
  const latest = [...db.roster].sort((a, b) => b.year * 12 + b.month - (a.year * 12 + a.month))[0];
  if (latest) {
    await revalidateRosterAndPersist({ db, rosterId: latest.id });
  }

  await logActivityPersist(db, {
    actor_id: auth.session.userId,
    actor_name: auth.session.fullName,
    action: "ASSIGNMENT_CREATED",
    entity_type: "employee_assignment",
    entity_id: assignment.id,
    details: {
      employee_id: assignment.employee_id,
      brand_id: assignment.brand_id,
      process_id: assignment.process_id,
    },
  });

  return NextResponse.json({ assignment }, { status: 201 });
}
