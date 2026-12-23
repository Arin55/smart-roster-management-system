import { NextRequest, NextResponse } from "next/server";
import { canManageOrg, requireRole, requireSession } from "@/lib/auth/session";
import {
  loadDb,
  logActivityPersist,
  syncTableInsert,
} from "@/lib/db/store";
import { brandCreateSchema } from "@/lib/validations/schemas";
import { generateId } from "@/lib/utils/cn";
import { validateRoster } from "@/algorithms/coverage-validator";
import type { Brand } from "@/types/domain";

export async function GET() {
  const auth = await requireSession();
  if (auth.error) return auth.error;

  const db = await loadDb();
  const podMap = new Map(db.pods.map((p) => [p.id, p]));
  const empMap = new Map(db.employees.map((e) => [e.id, e]));
  const procMap = new Map(db.processes.map((p) => [p.id, p]));

  const latestRoster = [...db.roster].sort(
    (a, b) => b.year * 12 + b.month - (a.year * 12 + a.month)
  )[0];

  const brandCovMap = new Map<string, { coveragePct: number; gapDays: number }>();
  if (latestRoster) {
    const val = validateRoster({
      rosterId: latestRoster.id,
      month: latestRoster.month,
      year: latestRoster.year,
      assignments: db.roster_assignments.filter((a) => a.roster_id === latestRoster.id),
      snapshot: db,
    });
    val.brandCoverage.forEach((c) =>
      brandCovMap.set(c.brandId, { coveragePct: c.coveragePct, gapDays: c.gapDays })
    );
  }

  const brands = db.brands
    .map((brand) => {
      const assigns = db.employee_assignments.filter(
        (a) => a.brand_id === brand.id && a.status === "active"
      );
      const assignedEmployees = Array.from(
        new Map(
          assigns
            .map((a) => {
              const e = empMap.get(a.employee_id);
              return e
                ? [
                    e.id,
                    {
                      id: e.id,
                      full_name: e.full_name,
                      employee_code: e.employee_code,
                      is_primary: a.is_primary,
                    },
                  ]
                : null;
            })
            .filter(Boolean) as Array<[string, { id: string; full_name: string; employee_code: string; is_primary: boolean }]>
        ).values()
      );
      const rules = db.operating_rules
        .filter((r) => r.brand_id === brand.id && r.is_active)
        .map((r) => ({
          ...r,
          process_name: procMap.get(r.process_id)?.name ?? "Unknown",
          process_code: procMap.get(r.process_id)?.code ?? "",
        }));
      const cov = brandCovMap.get(brand.id);
      return {
        ...brand,
        pod_name: brand.pod_id ? podMap.get(brand.pod_id)?.name ?? "—" : "—",
        assigned_employees: assignedEmployees,
        operating_rules: rules,
        coverage_pct: cov?.coveragePct ?? 100,
        gap_days: cov?.gapDays ?? 0,
      };
    })
    .sort((a, b) => a.name.localeCompare(b.name));

  return NextResponse.json({ brands, canManage: canManageOrg(auth.session.role) });
}

export async function POST(req: NextRequest) {
  const auth = await requireRole(["admin", "operations_manager"]);
  if (auth.error) return auth.error;

  try {
    const body = await req.json();
    const parsed = brandCreateSchema.safeParse(body);
    if (!parsed.success) {
      return NextResponse.json(
        { error: "Validation failed", details: parsed.error.flatten() },
        { status: 400 }
      );
    }
    const db = await loadDb();
    if (db.brands.some((b) => b.code.toUpperCase() === parsed.data.code)) {
      return NextResponse.json(
        { error: `Brand code ${parsed.data.code} already exists.` },
        { status: 409 }
      );
    }
    const now = new Date().toISOString();
    const brand: Brand = {
      id: generateId(),
      name: parsed.data.name.trim(),
      code: parsed.data.code,
      category: parsed.data.category ?? null,
      staffing_model: parsed.data.staffing_model,
      default_calendar_mode: parsed.data.default_calendar_mode,
      min_daily_staffing: parsed.data.min_daily_staffing,
      pod_id: parsed.data.pod_id || null,
      is_active: parsed.data.is_active,
      description: parsed.data.description ?? null,
      created_at: now,
      updated_at: now,
    };

    db.brands.push(brand);
    await syncTableInsert("brands", brand as unknown as Record<string, unknown>, db);
    await logActivityPersist(db, {
      actor_id: auth.session.userId,
      actor_name: auth.session.fullName,
      action: "BRAND_CREATED",
      entity_type: "brand",
      entity_id: brand.id,
      details: { name: brand.name, code: brand.code, model: brand.staffing_model },
    });

    return NextResponse.json({ brand }, { status: 201 });
  } catch (err) {
    console.error("Create brand error:", err);
    return NextResponse.json({ error: "Failed to create brand." }, { status: 500 });
  }
}
