import fs from "fs";
import path from "path";
import { buildSeedSnapshot } from "../src/lib/db/seed-data";

function sqlVal(v: unknown): string {
  if (v === null || v === undefined) return "NULL";
  if (typeof v === "boolean") return v ? "TRUE" : "FALSE";
  if (typeof v === "number") return String(v);
  if (Array.isArray(v)) {
    if (v.length === 0) return "'{}'::uuid[]";
    return `ARRAY[${v.map((x) => `'${String(x)}'`).join(", ")}]::uuid[]`;
  }
  if (typeof v === "object") {
    return `'${JSON.stringify(v).replace(/'/g, "''")}'::jsonb`;
  }
  return `'${String(v).replace(/'/g, "''")}'`;
}

function insertBlock(table: string, rows: Array<Record<string, unknown>>): string {
  if (rows.length === 0) return "";
  const cols = Object.keys(rows[0]);
  const lines = rows.map(
    (r) =>
      `INSERT INTO public.${table} (${cols.join(", ")}) VALUES (${cols
        .map((c) => sqlVal(r[c]))
        .join(", ")}) ON CONFLICT DO NOTHING;`
  );
  return `-- ${table} (${rows.length} rows)\n${lines.join("\n")}\n`;
}

const snap = buildSeedSnapshot();
const podsNoLead = snap.pods.map((p) => ({ ...p, lead_employee_id: null }));
const podLeadUpdates = snap.pods
  .filter((p) => p.lead_employee_id)
  .map(
    (p) =>
      `UPDATE public.pods SET lead_employee_id = ${sqlVal(p.lead_employee_id)} WHERE id = ${sqlVal(p.id)};`
  )
  .join("\n");

const out = [
  "-- =============================================================================",
  "-- Smart Roster Management System - Seed Data (Supabase PostgreSQL)",
  "-- 32 Employees, 15 Brands (12 Single-Resource [80%], 3 Multi-Resource [20%]),",
  "-- 4 Pods, 4 Core Processes, Operating Rules, Holidays, Leaves & Availability",
  "-- =============================================================================",
  "BEGIN;",
  "",
  insertBlock("pods", podsNoLead as unknown as Array<Record<string, unknown>>),
  insertBlock("employees", snap.employees as unknown as Array<Record<string, unknown>>),
  "-- Link pod leads after employees exist\n" + podLeadUpdates + "\n",
  insertBlock("profiles", snap.profiles as unknown as Array<Record<string, unknown>>),
  insertBlock("brands", snap.brands as unknown as Array<Record<string, unknown>>),
  insertBlock("processes", snap.processes as unknown as Array<Record<string, unknown>>),
  insertBlock("operating_rules", snap.operating_rules as unknown as Array<Record<string, unknown>>),
  insertBlock("employee_assignments", snap.employee_assignments as unknown as Array<Record<string, unknown>>),
  insertBlock("public_holidays", snap.public_holidays as unknown as Array<Record<string, unknown>>),
  insertBlock("leaves", snap.leaves as unknown as Array<Record<string, unknown>>),
  insertBlock("employee_availability", snap.employee_availability as unknown as Array<Record<string, unknown>>),
  insertBlock("activity_logs", snap.activity_logs as unknown as Array<Record<string, unknown>>),
  "COMMIT;",
  "",
].join("\n");

const target = path.join(process.cwd(), "supabase", "seed.sql");
fs.mkdirSync(path.dirname(target), { recursive: true });
fs.writeFileSync(target, out, "utf-8");
console.log(`Generated ${target} (${Math.round(out.length / 1024)} KB)`);
