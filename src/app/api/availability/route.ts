import { NextRequest, NextResponse } from "next/server";
import { canManageOrg, requireSession } from "@/lib/auth/session";
import {
  loadDb,
  logActivityPersist,
  syncTableInsert,
  syncTableUpdate,
} from "@/lib/db/store";
import { availabilityCreateSchema } from "@/lib/validations/schemas";
import { generateId } from "@/lib/utils/cn";
import { revalidateRosterAndPersist } from "@/services/roster.service";
import type { EmployeeAvailability } from "@/types/domain";

export async function GET(req: NextRequest) {
  const auth = await requireSession();
  if (auth.error) return auth.error;
  const db = await loadDb();
  const employeeId = new URL(req.url).searchParams.get("employeeId") ?? "";
  const empMap = new Map(db.employees.map((e) => [e.id, e]));

  let list = db.employee_availability.map((a) => ({
    ...a,
    employee_name: empMap.get(a.employee_id)?.full_name ?? "Unknown",
    employee_code: empMap.get(a.employee_id)?.employee_code ?? "",
  }));
  if (employeeId) list = list.filter((a) => a.employee_id === employeeId);
  return NextResponse.json({
    availability: list.sort((a, b) => b.date.localeCompare(a.date)),
  });
}

export async function POST(req: NextRequest) {
  const auth = await requireSession();
  if (auth.error) return auth.error;
  const body = await req.json();
  const parsed = availabilityCreateSchema.safeParse(body);
  if (!parsed.success) {
    return NextResponse.json({ error: "Validation failed" }, { status: 400 });
  }

  // Employees can only update their own availability
  if (!canManageOrg(auth.session.role) && auth.session.employeeId !== parsed.data.employee_id) {
    return NextResponse.json({ error: "Forbidden." }, { status: 403 });
  }

  const db = await loadDb();
  const now = new Date().toISOString();
  const existingIdx = db.employee_availability.findIndex(
    (a) => a.employee_id === parsed.data.employee_id && a.date === parsed.data.date
  );
  let record: EmployeeAvailability;
  if (existingIdx !== -1) {
    const patch = {
      is_available: parsed.data.is_available,
      reason: parsed.data.reason ?? null,
      updated_at: now,
    };
    db.employee_availability[existingIdx] = {
      ...db.employee_availability[existingIdx],
      ...patch,
    };
    record = db.employee_availability[existingIdx];
    await syncTableUpdate("employee_availability", record.id, patch, db);
  } else {
    record = {
      id: generateId(),
      employee_id: parsed.data.employee_id,
      date: parsed.data.date,
      is_available: parsed.data.is_available,
      reason: parsed.data.reason ?? null,
      available_from: null,
      available_to: null,
      created_at: now,
      updated_at: now,
    };
    db.employee_availability.push(record);
    await syncTableInsert("employee_availability", record as unknown as Record<string, unknown>, db);
  }

  // Update roster cell to unavailable if marked unavailable and revalidate
  for (const ra of db.roster_assignments) {
    if (
      ra.employee_id === record.employee_id &&
      ra.work_date === record.date &&
      !record.is_available &&
      ra.status === "working"
    ) {
      ra.status = "unavailable";
      ra.notes = record.reason || "Marked unavailable";
      ra.is_override = true;
      ra.updated_at = now;
      await syncTableUpdate(
        "roster_assignments",
        ra.id,
        { status: "unavailable", notes: ra.notes, is_override: true, updated_at: now },
        db
      );
    }
  }
  const latest = [...db.roster].sort((a, b) => b.year * 12 + b.month - (a.year * 12 + a.month))[0];
  if (latest) await revalidateRosterAndPersist({ db, rosterId: latest.id });

  await logActivityPersist(db, {
    actor_id: auth.session.userId,
    actor_name: auth.session.fullName,
    action: "AVAILABILITY_UPDATED",
    entity_type: "employee_availability",
    entity_id: record.id,
    details: { date: record.date, is_available: record.is_available, reason: record.reason },
  });

  return NextResponse.json({ availability: record });
}
