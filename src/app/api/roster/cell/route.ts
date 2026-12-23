import { NextRequest, NextResponse } from "next/server";
import { requireRole } from "@/lib/auth/session";
import {
  loadDb,
  logActivityPersist,
  syncTableDeleteByColumn,
  syncTableInsert,
  syncTableUpdate,
} from "@/lib/db/store";
import { rosterEditCellSchema } from "@/lib/validations/schemas";
import { generateId } from "@/lib/utils/cn";
import { revalidateRosterAndPersist } from "@/services/roster.service";
import type { RosterAssignment } from "@/types/domain";

export async function PATCH(req: NextRequest) {
  const auth = await requireRole(["admin", "operations_manager", "pod_lead"]);
  if (auth.error) return auth.error;

  try {
    const body = await req.json();
    const parsed = rosterEditCellSchema.safeParse(body);
    if (!parsed.success) {
      return NextResponse.json(
        { error: "Validation failed", details: parsed.error.flatten() },
        { status: 400 }
      );
    }

    const db = await loadDb();
    const {
      roster_id,
      work_date,
      employee_id,
      brand_id,
      process_id,
      status,
      shift_slot,
      notes,
      is_backup,
      replaced_employee_id,
    } = parsed.data;

    const roster = db.roster.find((r) => r.id === roster_id);
    if (!roster) return NextResponse.json({ error: "Roster not found." }, { status: 404 });

    const emp = db.employees.find((e) => e.id === employee_id);
    if (!emp) return NextResponse.json({ error: "Employee not found." }, { status: 404 });

    // Pod Lead scope enforcement
    if (auth.session.role === "pod_lead" && auth.session.employeeId) {
      const lead = db.employees.find((e) => e.id === auth.session.employeeId);
      if (!lead?.pod_id || lead.pod_id !== emp.pod_id) {
        return NextResponse.json(
          { error: "Pod Leads can only edit schedules for their assigned pod." },
          { status: 403 }
        );
      }
    }

    const now = new Date().toISOString();

    if (status === "working") {
      // Remove any non-working placeholder row for this employee & date
      const placeholders = db.roster_assignments.filter(
        (a) =>
          a.roster_id === roster_id &&
          a.employee_id === employee_id &&
          a.work_date === work_date &&
          a.status !== "working"
      );
      for (const ph of placeholders) {
        db.roster_assignments = db.roster_assignments.filter((x) => x.id !== ph.id);
        await syncTableDeleteByColumn("roster_assignments", "id", ph.id, db);
      }

      const existingSame = db.roster_assignments.find(
        (a) =>
          a.roster_id === roster_id &&
          a.employee_id === employee_id &&
          a.work_date === work_date &&
          a.brand_id === (brand_id ?? null) &&
          a.process_id === (process_id ?? null)
      );

      if (existingSame) {
        existingSame.status = "working";
        existingSame.shift_slot = shift_slot ?? existingSame.shift_slot;
        existingSame.is_override = true;
        existingSame.is_backup = is_backup ?? existingSame.is_backup;
        existingSame.replaced_employee_id = replaced_employee_id ?? existingSame.replaced_employee_id;
        existingSame.notes = notes ?? existingSame.notes;
        existingSame.updated_at = now;
        await syncTableUpdate("roster_assignments", existingSame.id, existingSame as unknown as Partial<RosterAssignment>, db);
      } else {
        const created: RosterAssignment = {
          id: generateId(),
          roster_id,
          work_date,
          employee_id,
          brand_id: brand_id ?? null,
          process_id: process_id ?? null,
          status: "working",
          shift_slot: shift_slot ?? emp.shift_slot,
          is_override: true,
          is_backup: Boolean(is_backup),
          replaced_employee_id: replaced_employee_id ?? null,
          notes: notes ?? (is_backup ? "Approved backup assignment" : "Manual schedule edit"),
          created_at: now,
          updated_at: now,
        };
        db.roster_assignments.push(created);
        await syncTableInsert("roster_assignments", created as unknown as Record<string, unknown>, db);
      }
    } else {
      // Switching employee to non-working status (weekly_off, leave, public_holiday, comp_off, unavailable)
      const matching = db.roster_assignments.filter(
        (a) =>
          a.roster_id === roster_id &&
          a.employee_id === employee_id &&
          a.work_date === work_date
      );
      if (matching.length > 0) {
        // Keep the first row updated to the new status, remove extra working rows for the same day
        const [keep, ...extras] = matching;
        keep.status = status;
        keep.process_id = null;
        keep.is_override = true;
        keep.notes = notes ?? `Manually set to ${status.replace("_", " ")}`;
        keep.updated_at = now;
        await syncTableUpdate(
          "roster_assignments",
          keep.id,
          { status, process_id: null, is_override: true, notes: keep.notes, updated_at: now },
          db
        );
        for (const ex of extras) {
          db.roster_assignments = db.roster_assignments.filter((x) => x.id !== ex.id);
          await syncTableDeleteByColumn("roster_assignments", "id", ex.id, db);
        }
      } else {
        const created: RosterAssignment = {
          id: generateId(),
          roster_id,
          work_date,
          employee_id,
          brand_id: brand_id ?? null,
          process_id: null,
          status,
          shift_slot: emp.shift_slot,
          is_override: true,
          is_backup: false,
          replaced_employee_id: null,
          notes: notes ?? `Manually set to ${status.replace("_", " ")}`,
          created_at: now,
          updated_at: now,
        };
        db.roster_assignments.push(created);
        await syncTableInsert("roster_assignments", created as unknown as Record<string, unknown>, db);
      }
    }

    // Revalidate the entire roster immediately to report any newly created/resolved conflicts!
    const validation = await revalidateRosterAndPersist({ db, rosterId: roster_id });
    const relatedConflicts = validation.conflicts.filter(
      (c) =>
        c.conflict_date === work_date &&
        (c.employee_id === employee_id || (brand_id && c.brand_id === brand_id))
    );

    await logActivityPersist(db, {
      actor_id: auth.session.userId,
      actor_name: auth.session.fullName,
      action: is_backup ? "BACKUP_ASSIGNED" : "ROSTER_CELL_EDITED",
      entity_type: "roster_assignment",
      entity_id: roster_id,
      details: {
        employee: emp.full_name,
        date: work_date,
        status,
        brand_id,
        process_id,
        coverage_pct: validation.coveragePct,
      },
    });

    return NextResponse.json({
      ok: true,
      coveragePct: validation.coveragePct,
      totalConflicts: validation.conflicts.length,
      relatedConflicts,
    });
  } catch (err) {
    console.error("Roster cell edit error:", err);
    return NextResponse.json({ error: "Failed to update roster cell." }, { status: 500 });
  }
}
