import { NextRequest, NextResponse } from "next/server";
import { canManageOrg, requireRole, requireSession } from "@/lib/auth/session";
import {
  loadDb,
  logActivityPersist,
  syncTableInsert,
  syncTableUpdate,
} from "@/lib/db/store";
import { operatingRuleSchema } from "@/lib/validations/schemas";
import { generateId } from "@/lib/utils/cn";
import { revalidateRosterAndPersist } from "@/services/roster.service";
import type { OperatingRule } from "@/types/domain";

export async function GET(req: NextRequest) {
  const auth = await requireSession();
  if (auth.error) return auth.error;
  const db = await loadDb();
  const brandId = new URL(req.url).searchParams.get("brandId") ?? "";
  const brandMap = new Map(db.brands.map((b) => [b.id, b]));
  const procMap = new Map(db.processes.map((p) => [p.id, p]));

  let rules = db.operating_rules.map((r) => ({
    ...r,
    brand_name: brandMap.get(r.brand_id)?.name ?? "Unknown",
    brand_code: brandMap.get(r.brand_id)?.code ?? "",
    process_name: procMap.get(r.process_id)?.name ?? "Unknown",
    process_code: procMap.get(r.process_id)?.code ?? "",
  }));
  if (brandId) rules = rules.filter((r) => r.brand_id === brandId);

  return NextResponse.json({
    rules: rules.sort((a, b) => a.brand_name.localeCompare(b.brand_name) || a.process_code.localeCompare(b.process_code)),
    canManage: canManageOrg(auth.session.role),
  });
}

export async function POST(req: NextRequest) {
  const auth = await requireRole(["admin", "operations_manager"]);
  if (auth.error) return auth.error;

  const body = await req.json();
  const parsed = operatingRuleSchema.safeParse(body);
  if (!parsed.success) {
    return NextResponse.json(
      { error: "Validation failed", details: parsed.error.flatten() },
      { status: 400 }
    );
  }
  const db = await loadDb();
  const now = new Date().toISOString();
  const existingIdx = db.operating_rules.findIndex(
    (r) => r.brand_id === parsed.data.brand_id && r.process_id === parsed.data.process_id
  );

  let saved: OperatingRule;
  if (existingIdx !== -1) {
    const patch = {
      calendar_mode: parsed.data.calendar_mode,
      min_staffing: parsed.data.min_staffing,
      sunday_min_staffing: parsed.data.sunday_min_staffing ?? null,
      holiday_min_staffing: parsed.data.holiday_min_staffing ?? null,
      notes: parsed.data.notes ?? null,
      is_active: parsed.data.is_active,
      updated_at: now,
    };
    db.operating_rules[existingIdx] = { ...db.operating_rules[existingIdx], ...patch };
    saved = db.operating_rules[existingIdx];
    await syncTableUpdate("operating_rules", saved.id, patch, db);
  } else {
    saved = {
      id: generateId(),
      brand_id: parsed.data.brand_id,
      process_id: parsed.data.process_id,
      calendar_mode: parsed.data.calendar_mode,
      min_staffing: parsed.data.min_staffing,
      sunday_min_staffing: parsed.data.sunday_min_staffing ?? null,
      holiday_min_staffing: parsed.data.holiday_min_staffing ?? null,
      day_overrides: null,
      notes: parsed.data.notes ?? null,
      is_active: parsed.data.is_active,
      created_at: now,
      updated_at: now,
    };
    db.operating_rules.push(saved);
    await syncTableInsert("operating_rules", saved as unknown as Record<string, unknown>, db);
  }

  // Changing brand operating rules automatically revalidates active rosters
  const latest = [...db.roster].sort((a, b) => b.year * 12 + b.month - (a.year * 12 + a.month))[0];
  if (latest) {
    await revalidateRosterAndPersist({ db, rosterId: latest.id });
  }

  await logActivityPersist(db, {
    actor_id: auth.session.userId,
    actor_name: auth.session.fullName,
    action: "OPERATING_RULE_SAVED",
    entity_type: "operating_rule",
    entity_id: saved.id,
    details: { calendar_mode: saved.calendar_mode, min_staffing: saved.min_staffing },
  });

  return NextResponse.json({ rule: saved });
}
