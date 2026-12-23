import type {
  AuthSession,
  DatabaseSnapshot,
  Roster,
  RosterAssignment,
  SchedulingConflict,
} from "@/types/domain";
import { generateMonthlyRoster } from "@/algorithms/roster-generator";
import { validateRoster } from "@/algorithms/coverage-validator";
import { analyzeUnavailabilityImpact, recommendBackups } from "@/algorithms/backup-recommender";
import {
  logActivityPersist,
  syncTableDeleteByColumn,
  syncTableInsert,
  syncTableUpdate,
  syncTableUpsertMany,
} from "@/lib/db/store";
import { generateId } from "@/lib/utils/cn";
import { getMonthTitle } from "@/lib/utils/dates";

export async function generateAndPersistRoster(params: {
  db: DatabaseSnapshot;
  month: number;
  year: number;
  title?: string;
  actor: AuthSession;
}): Promise<{
  roster: Roster;
  assignments: RosterAssignment[];
  conflicts: SchedulingConflict[];
  summary: Record<string, unknown>;
}> {
  const { db, month, year, title, actor } = params;
  const existing = db.roster.find((r) => r.month === month && r.year === year);
  const rosterId = existing ? existing.id : generateId();
  const now = new Date().toISOString();

  const generated = generateMonthlyRoster({
    rosterId,
    month,
    year,
    snapshot: db,
  });

  const rosterRecord: Roster = {
    id: rosterId,
    month,
    year,
    title: title?.trim() || `${getMonthTitle(year, month)} Operations Roster`,
    status: existing?.status === "published" ? "in_review" : existing?.status ?? "draft",
    generated_by: actor.userId,
    published_by: existing?.published_by ?? null,
    published_at: existing?.published_at ?? null,
    coverage_pct: generated.validation.coveragePct,
    conflict_count: generated.conflicts.length,
    summary: generated.summary,
    created_at: existing?.created_at ?? now,
    updated_at: now,
  };

  if (existing) {
    const idx = db.roster.findIndex((r) => r.id === rosterId);
    db.roster[idx] = rosterRecord;
    db.roster_assignments = db.roster_assignments.filter((a) => a.roster_id !== rosterId);
    db.scheduling_conflicts = db.scheduling_conflicts.filter((c) => c.roster_id !== rosterId);
    await syncTableDeleteByColumn("roster_assignments", "roster_id", rosterId, db);
    await syncTableDeleteByColumn("scheduling_conflicts", "roster_id", rosterId, db);
    await syncTableUpdate("roster", rosterId, rosterRecord as unknown as Partial<Roster>, db);
  } else {
    db.roster.unshift(rosterRecord);
    await syncTableInsert("roster", rosterRecord as unknown as Record<string, unknown>, db);
  }

  db.roster_assignments.push(...generated.assignments);
  db.scheduling_conflicts.push(...generated.conflicts);

  await syncTableUpsertMany(
    "roster_assignments",
    generated.assignments as unknown as Record<string, unknown>[],
    db
  );
  await syncTableUpsertMany(
    "scheduling_conflicts",
    generated.conflicts as unknown as Record<string, unknown>[],
    db
  );

  await logActivityPersist(db, {
    actor_id: actor.userId,
    actor_name: actor.fullName,
    action: existing ? "ROSTER_REGENERATED" : "ROSTER_GENERATED",
    entity_type: "roster",
    entity_id: rosterId,
    details: {
      month,
      year,
      coverage_pct: generated.validation.coveragePct,
      total_conflicts: generated.conflicts.length,
      mandatory_conflicts: generated.summary.mandatoryConflicts,
    },
  });

  return {
    roster: rosterRecord,
    assignments: generated.assignments,
    conflicts: generated.conflicts,
    summary: generated.summary,
  };
}

export async function revalidateRosterAndPersist(params: {
  db: DatabaseSnapshot;
  rosterId: string;
}): Promise<{
  roster: Roster;
  conflicts: SchedulingConflict[];
  coveragePct: number;
}> {
  const { db, rosterId } = params;
  const roster = db.roster.find((r) => r.id === rosterId);
  if (!roster) throw new Error("Roster not found");

  const assignments = db.roster_assignments.filter((a) => a.roster_id === rosterId);
  const validation = validateRoster({
    rosterId,
    month: roster.month,
    year: roster.year,
    assignments,
    snapshot: db,
  });

  roster.coverage_pct = validation.coveragePct;
  roster.conflict_count = validation.conflicts.length;
  roster.updated_at = new Date().toISOString();

  db.scheduling_conflicts = db.scheduling_conflicts.filter((c) => c.roster_id !== rosterId);
  db.scheduling_conflicts.push(...validation.conflicts);

  await syncTableDeleteByColumn("scheduling_conflicts", "roster_id", rosterId, db);
  await syncTableUpsertMany(
    "scheduling_conflicts",
    validation.conflicts as unknown as Record<string, unknown>[],
    db
  );
  await syncTableUpdate(
    "roster",
    rosterId,
    {
      coverage_pct: roster.coverage_pct,
      conflict_count: roster.conflict_count,
      updated_at: roster.updated_at,
    },
    db
  );

  return { roster, conflicts: validation.conflicts, coveragePct: validation.coveragePct };
}

export async function applyLeaveToRostersAndRevalidate(params: {
  db: DatabaseSnapshot;
  employeeId: string;
  startDate: string;
  endDate: string;
  leaveType: string;
}): Promise<{ affectedRosterIds: string[]; impactedBrands: string[]; newConflicts: number }> {
  const { db, employeeId, startDate, endDate, leaveType } = params;
  const affectedRosterIds = new Set<string>();
  const impactedBrands = new Set<string>();
  let newConflicts = 0;

  const newStatus = leaveType === "comp_off" ? "comp_off" : "leave";
  const now = new Date().toISOString();

  for (const ra of db.roster_assignments) {
    if (
      ra.employee_id === employeeId &&
      ra.work_date >= startDate &&
      ra.work_date <= endDate &&
      ra.status === "working"
    ) {
      if (ra.brand_id) impactedBrands.add(ra.brand_id);
      affectedRosterIds.add(ra.roster_id);
      ra.status = newStatus;
      ra.notes = `Auto-updated after approved ${leaveType.replace("_", " ")} leave`;
      ra.is_override = true;
      ra.updated_at = now;
      await syncTableUpdate(
        "roster_assignments",
        ra.id,
        { status: ra.status, notes: ra.notes, is_override: true, updated_at: now },
        db
      );
    }
  }

  // Also check if any roster spans those dates even if employee wasn't working on one day
  for (const r of db.roster) {
    const startMonth = Number(startDate.slice(5, 7));
    const startYear = Number(startDate.slice(0, 4));
    const endMonth = Number(endDate.slice(5, 7));
    const endYear = Number(endDate.slice(0, 4));
    const rVal = r.year * 12 + r.month;
    if (rVal >= startYear * 12 + startMonth && rVal <= endYear * 12 + endMonth) {
      affectedRosterIds.add(r.id);
    }
  }

  for (const rid of affectedRosterIds) {
    const result = await revalidateRosterAndPersist({ db, rosterId: rid });
    newConflicts += result.conflicts.filter((c) => c.is_mandatory).length;
  }

  return {
    affectedRosterIds: Array.from(affectedRosterIds),
    impactedBrands: Array.from(impactedBrands),
    newConflicts,
  };
}

export function getRosterBackupSuggestions(params: {
  db: DatabaseSnapshot;
  rosterId: string;
  date: string;
  employeeId: string;
  brandId?: string;
  processId?: string;
}) {
  const { db, rosterId, date, employeeId, brandId, processId } = params;
  const rosterAssignments = db.roster_assignments.filter((a) => a.roster_id === rosterId);

  if (brandId && processId) {
    return {
      recommendations: recommendBackups({
        date,
        brandId,
        processId,
        excludeEmployeeId: employeeId,
        rosterAssignments,
        snapshot: db,
      }),
    };
  }

  return analyzeUnavailabilityImpact({
    employeeId,
    date,
    rosterAssignments,
    snapshot: db,
  });
}
