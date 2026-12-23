import { NextRequest, NextResponse } from "next/server";
import { canManageOrg, requireRole, requireSession } from "@/lib/auth/session";
import {
  loadDb,
  logActivityPersist,
  syncTableInsert,
} from "@/lib/db/store";
import { holidayCreateSchema } from "@/lib/validations/schemas";
import { generateId } from "@/lib/utils/cn";
import { revalidateRosterAndPersist } from "@/services/roster.service";
import type { PublicHoliday } from "@/types/domain";

export async function GET() {
  const auth = await requireSession();
  if (auth.error) return auth.error;
  const db = await loadDb();
  const brandMap = new Map(db.brands.map((b) => [b.id, b.name]));
  const holidays = [...db.public_holidays]
    .sort((a, b) => a.holiday_date.localeCompare(b.holiday_date))
    .map((h) => ({
      ...h,
      brand_names: h.brand_ids.map((id) => brandMap.get(id) ?? "Unknown"),
    }));
  return NextResponse.json({ holidays, canManage: canManageOrg(auth.session.role) });
}

export async function POST(req: NextRequest) {
  const auth = await requireRole(["admin", "operations_manager"]);
  if (auth.error) return auth.error;

  const body = await req.json();
  const parsed = holidayCreateSchema.safeParse(body);
  if (!parsed.success) {
    return NextResponse.json({ error: "Validation failed" }, { status: 400 });
  }
  const db = await loadDb();
  const now = new Date().toISOString();
  const holiday: PublicHoliday = {
    id: generateId(),
    name: parsed.data.name.trim(),
    holiday_date: parsed.data.holiday_date,
    is_national: parsed.data.is_national,
    brand_ids: parsed.data.brand_ids,
    description: parsed.data.description ?? null,
    created_at: now,
    updated_at: now,
  };
  db.public_holidays.push(holiday);
  await syncTableInsert("public_holidays", holiday as unknown as Record<string, unknown>, db);

  const latest = [...db.roster].sort((a, b) => b.year * 12 + b.month - (a.year * 12 + a.month))[0];
  if (latest) await revalidateRosterAndPersist({ db, rosterId: latest.id });

  await logActivityPersist(db, {
    actor_id: auth.session.userId,
    actor_name: auth.session.fullName,
    action: "HOLIDAY_CREATED",
    entity_type: "public_holiday",
    entity_id: holiday.id,
    details: { name: holiday.name, date: holiday.holiday_date },
  });
  return NextResponse.json({ holiday }, { status: 201 });
}
