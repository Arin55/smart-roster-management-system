import { NextRequest, NextResponse } from "next/server";
import { canManageOrg, requireRole, requireSession } from "@/lib/auth/session";
import {
  loadDb,
  logActivityPersist,
  syncTableInsert,
} from "@/lib/db/store";
import { employeeCreateSchema } from "@/lib/validations/schemas";
import { generateId } from "@/lib/utils/cn";
import type { Employee } from "@/types/domain";

export async function GET(req: NextRequest) {
  const auth = await requireSession();
  if (auth.error) return auth.error;

  const db = await loadDb();
  const url = new URL(req.url);
  const search = (url.searchParams.get("search") ?? "").trim().toLowerCase();
  const podId = url.searchParams.get("podId") ?? "";
  const brandId = url.searchParams.get("brandId") ?? "";
  const processId = url.searchParams.get("processId") ?? "";
  const status = url.searchParams.get("status") ?? "";

  const podMap = new Map(db.pods.map((p) => [p.id, p]));
  const empMap = new Map(db.employees.map((e) => [e.id, e]));
  const brandMap = new Map(db.brands.map((b) => [b.id, b]));
  const procMap = new Map(db.processes.map((p) => [p.id, p]));

  let list = db.employees.map((emp) => {
    const activeAssigns = db.employee_assignments.filter(
      (a) => a.employee_id === emp.id && a.status === "active"
    );
    const assignedBrands = Array.from(
      new Map(
        activeAssigns
          .map((a) => brandMap.get(a.brand_id))
          .filter(Boolean)
          .map((b) => [b!.id, { id: b!.id, name: b!.name, code: b!.code }])
      ).values()
    );
    const assignedProcesses = Array.from(
      new Map(
        activeAssigns
          .map((a) => procMap.get(a.process_id))
          .filter(Boolean)
          .map((p) => [p!.id, { id: p!.id, name: p!.name, code: p!.code }])
      ).values()
    );
    return {
      ...emp,
      pod_name: emp.pod_id ? podMap.get(emp.pod_id)?.name ?? "—" : "—",
      pod_lead_name: emp.pod_lead_id ? empMap.get(emp.pod_lead_id)?.full_name ?? "—" : "—",
      assigned_brands: assignedBrands,
      assigned_processes: assignedProcesses,
    };
  });

  // Pod Lead scope hint if requested or strictly keep read visibility across org for roster coordination
  if (search) {
    list = list.filter(
      (e) =>
        e.full_name.toLowerCase().includes(search) ||
        e.email.toLowerCase().includes(search) ||
        e.employee_code.toLowerCase().includes(search)
    );
  }
  if (podId) list = list.filter((e) => e.pod_id === podId);
  if (status) list = list.filter((e) => e.status === status);
  if (brandId) {
    list = list.filter((e) => e.assigned_brands.some((b) => b.id === brandId));
  }
  if (processId) {
    list = list.filter((e) => e.assigned_processes.some((p) => p.id === processId));
  }

  return NextResponse.json({
    employees: list.sort((a, b) => a.employee_code.localeCompare(b.employee_code)),
    canManage: canManageOrg(auth.session.role),
  });
}

export async function POST(req: NextRequest) {
  const auth = await requireRole(["admin", "operations_manager"]);
  if (auth.error) return auth.error;

  try {
    const body = await req.json();
    const parsed = employeeCreateSchema.safeParse(body);
    if (!parsed.success) {
      return NextResponse.json(
        { error: "Validation failed", details: parsed.error.flatten() },
        { status: 400 }
      );
    }
    const db = await loadDb();
    const emailNorm = parsed.data.email.trim().toLowerCase();
    if (db.employees.some((e) => e.email.toLowerCase() === emailNorm)) {
      return NextResponse.json(
        { error: "An employee with this email already exists." },
        { status: 409 }
      );
    }

    const nextNum = db.employees.length + 1;
    const code =
      parsed.data.employee_code?.trim().toUpperCase() ||
      `EMP-${String(nextNum).padStart(3, "0")}`;
    const now = new Date().toISOString();

    const employee: Employee = {
      id: generateId(),
      employee_code: code,
      full_name: parsed.data.full_name.trim(),
      email: emailNorm,
      phone: parsed.data.phone ?? null,
      pod_id: parsed.data.pod_id || null,
      pod_lead_id: parsed.data.pod_lead_id || null,
      role: parsed.data.role,
      status: parsed.data.status,
      joining_date: parsed.data.joining_date,
      preferred_weekly_off_day: parsed.data.preferred_weekly_off_day,
      secondary_weekly_off_day: parsed.data.secondary_weekly_off_day ?? null,
      max_brands: parsed.data.max_brands,
      max_hours_per_day: parsed.data.max_hours_per_day,
      shift_slot: parsed.data.shift_slot,
      leave_balance: parsed.data.leave_balance,
      comp_off_balance: parsed.data.comp_off_balance,
      notes: parsed.data.notes ?? null,
      created_at: now,
      updated_at: now,
    };

    db.employees.push(employee);
    await syncTableInsert("employees", employee as unknown as Record<string, unknown>, db);
    await logActivityPersist(db, {
      actor_id: auth.session.userId,
      actor_name: auth.session.fullName,
      action: "EMPLOYEE_CREATED",
      entity_type: "employee",
      entity_id: employee.id,
      details: { name: employee.full_name, code: employee.employee_code },
    });

    return NextResponse.json({ employee }, { status: 201 });
  } catch (err) {
    console.error("Create employee error:", err);
    return NextResponse.json({ error: "Failed to create employee." }, { status: 500 });
  }
}
