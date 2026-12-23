import fs from "fs";
import path from "path";
import type { ActivityLog, DatabaseSnapshot, Roster } from "@/types/domain";
import { buildSeedSnapshot } from "@/lib/db/seed-data";
import { generateMonthlyRoster } from "@/algorithms/roster-generator";
import { generateId } from "@/lib/utils/cn";
import { getMonthTitle } from "@/lib/utils/dates";
import { createAdminSupabaseClient, isSupabaseAdminConfigured } from "@/lib/supabase/server";

const DATA_DIR = path.join(process.cwd(), "data");
const DB_FILE = path.join(DATA_DIR, "local-db.json");

// In-memory cache shared across route handlers in the same Node process, synced to disk
let memoryCache: DatabaseSnapshot | null = null;

export function getDatabaseMode(): "supabase" | "local" {
  return isSupabaseAdminConfigured() ? "supabase" : "local";
}

function bootstrapLocalSnapshot(): DatabaseSnapshot {
  const snapshot = buildSeedSnapshot();
  // Generate a real initial roster for December 2026 using the deterministic scheduling engine
  const rosterId = "c0000000-0000-4000-8000-000000000001";
  const result = generateMonthlyRoster({
    rosterId,
    month: 12,
    year: 2026,
    snapshot,
  });
  const now = new Date().toISOString();
  const rosterRecord: Roster = {
    id: rosterId,
    month: 12,
    year: 2026,
    title: `${getMonthTitle(2026, 12)} Operations Roster`,
    status: "in_review",
    generated_by: snapshot.profiles[1]?.id ?? null,
    published_by: null,
    published_at: null,
    coverage_pct: result.validation.coveragePct,
    conflict_count: result.conflicts.length,
    summary: result.summary,
    created_at: now,
    updated_at: now,
  };
  snapshot.roster.push(rosterRecord);
  snapshot.roster_assignments.push(...result.assignments);
  snapshot.scheduling_conflicts.push(...result.conflicts);
  snapshot.activity_logs.unshift({
    id: generateId(),
    actor_id: snapshot.profiles[1]?.id ?? null,
    actor_name: "Nisha Verma (Ops Manager)",
    action: "ROSTER_GENERATED",
    entity_type: "roster",
    entity_id: rosterId,
    details: {
      month: 12,
      year: 2026,
      coverage_pct: result.validation.coveragePct,
      conflicts: result.conflicts.length,
      mandatory_conflicts: result.summary.mandatoryConflicts,
    },
    created_at: now,
  });
  return snapshot;
}

function persistLocal(snapshot: DatabaseSnapshot): void {
  try {
    if (!fs.existsSync(DATA_DIR)) {
      fs.mkdirSync(DATA_DIR, { recursive: true });
    }
    const tmp = `${DB_FILE}.tmp`;
    fs.writeFileSync(tmp, JSON.stringify(snapshot), "utf-8");
    fs.renameSync(tmp, DB_FILE);
  } catch (err) {
    console.error("Failed to persist local DB snapshot:", err);
  }
}

export function loadLocalDb(): DatabaseSnapshot {
  if (memoryCache) return memoryCache;
  try {
    if (fs.existsSync(DB_FILE)) {
      const raw = fs.readFileSync(DB_FILE, "utf-8");
      const parsed = JSON.parse(raw) as DatabaseSnapshot;
      if (parsed && Array.isArray(parsed.employees) && parsed.employees.length > 0) {
        memoryCache = parsed;
        return memoryCache;
      }
    }
  } catch (err) {
    console.error("Failed to read local DB, re-bootstrapping:", err);
  }
  const fresh = bootstrapLocalSnapshot();
  memoryCache = fresh;
  persistLocal(fresh);
  return fresh;
}

export function saveLocalDb(snapshot: DatabaseSnapshot): void {
  memoryCache = snapshot;
  persistLocal(snapshot);
}

export function resetLocalDb(): DatabaseSnapshot {
  const fresh = bootstrapLocalSnapshot();
  saveLocalDb(fresh);
  return fresh;
}

const SUPABASE_TABLES = [
  "profiles",
  "pods",
  "employees",
  "brands",
  "processes",
  "employee_assignments",
  "operating_rules",
  "employee_availability",
  "leaves",
  "public_holidays",
  "roster",
  "roster_assignments",
  "scheduling_conflicts",
  "roster_approvals",
  "activity_logs",
] as const;

export async function loadDb(): Promise<DatabaseSnapshot> {
  if (getDatabaseMode() === "supabase") {
    const supabase = createAdminSupabaseClient()!;
    const results = await Promise.all(
      SUPABASE_TABLES.map((t) => supabase.from(t).select("*"))
    );
    const map: Record<string, unknown[]> = {};
    SUPABASE_TABLES.forEach((t, idx) => {
      if (results[idx].error) {
        throw new Error(`Supabase error reading ${t}: ${results[idx].error!.message}`);
      }
      map[t] = results[idx].data ?? [];
    });
    return {
      ...(map as unknown as Omit<DatabaseSnapshot, "credentials">),
      credentials: [],
    };
  }
  return loadLocalDb();
}

export function appendActivity(
  db: DatabaseSnapshot,
  entry: Omit<ActivityLog, "id" | "created_at">
): ActivityLog {
  const log: ActivityLog = {
    id: generateId(),
    created_at: new Date().toISOString(),
    ...entry,
  };
  db.activity_logs.unshift(log);
  if (db.activity_logs.length > 250) {
    db.activity_logs = db.activity_logs.slice(0, 250);
  }
  return log;
}

/**
 * Persists a single table mutation to Supabase if configured, or saves the local snapshot.
 */
export async function syncTableInsert<T extends Record<string, unknown>>(
  table: (typeof SUPABASE_TABLES)[number],
  row: T,
  db: DatabaseSnapshot
): Promise<void> {
  if (getDatabaseMode() === "supabase") {
    const supabase = createAdminSupabaseClient()!;
    const { error } = await supabase.from(table).insert(row);
    if (error) throw new Error(`Supabase insert ${table}: ${error.message}`);
    return;
  }
  saveLocalDb(db);
}

export async function syncTableUpsertMany<T extends Record<string, unknown>>(
  table: (typeof SUPABASE_TABLES)[number],
  rows: T[],
  db: DatabaseSnapshot
): Promise<void> {
  if (getDatabaseMode() === "supabase") {
    if (rows.length === 0) return;
    const supabase = createAdminSupabaseClient()!;
    const chunkSize = 500;
    for (let i = 0; i < rows.length; i += chunkSize) {
      const chunk = rows.slice(i, i + chunkSize) as Record<string, unknown>[];
      const { error } = await supabase.from(table).upsert(chunk as never);
      if (error) throw new Error(`Supabase upsert ${table}: ${error.message}`);
    }
    return;
  }
  saveLocalDb(db);
}

export async function syncTableUpdate<T extends Record<string, unknown>>(
  table: (typeof SUPABASE_TABLES)[number],
  id: string,
  patch: Partial<T>,
  db: DatabaseSnapshot
): Promise<void> {
  if (getDatabaseMode() === "supabase") {
    const supabase = createAdminSupabaseClient()!;
    const { error } = await supabase.from(table).update(patch as never).eq("id", id);
    if (error) throw new Error(`Supabase update ${table}: ${error.message}`);
    return;
  }
  saveLocalDb(db);
}

export async function syncTableDelete(
  table: (typeof SUPABASE_TABLES)[number],
  id: string,
  db: DatabaseSnapshot
): Promise<void> {
  if (getDatabaseMode() === "supabase") {
    const supabase = createAdminSupabaseClient()!;
    const { error } = await supabase.from(table).delete().eq("id", id);
    if (error) throw new Error(`Supabase delete ${table}: ${error.message}`);
    return;
  }
  saveLocalDb(db);
}

export async function syncTableDeleteByColumn(
  table: (typeof SUPABASE_TABLES)[number],
  column: string,
  value: string,
  db: DatabaseSnapshot
): Promise<void> {
  if (getDatabaseMode() === "supabase") {
    const supabase = createAdminSupabaseClient()!;
    const { error } = await supabase.from(table).delete().eq(column, value);
    if (error) throw new Error(`Supabase delete ${table}.${column}: ${error.message}`);
    return;
  }
  saveLocalDb(db);
}

export async function logActivityPersist(
  db: DatabaseSnapshot,
  entry: Omit<ActivityLog, "id" | "created_at">
): Promise<ActivityLog> {
  const log = appendActivity(db, entry);
  await syncTableInsert("activity_logs", log as unknown as Record<string, unknown>, db);
  return log;
}
