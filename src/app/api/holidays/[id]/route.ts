import { NextRequest, NextResponse } from "next/server";
import { requireRole } from "@/lib/auth/session";
import {
  loadDb,
  logActivityPersist,
  syncTableDelete,
  syncTableUpdate,
} from "@/lib/db/store";
import { revalidateRosterAndPersist } from "@/services/roster.service";

export async function PATCH(
  req: NextRequest,
  context: { params: Promise<{ id: string }> }
) {
  const auth = await requireRole(["admin", "operations_manager"]);
  if (auth.error) return auth.error;
  const { id } = await context.params;
  const body = await req.json();
  const db = await loadDb();
  const idx = db.public_holidays.findIndex((h) => h.id === id);
  if (idx === -1) return NextResponse.json({ error: "Holiday not found." }, { status: 404 });

  const patch = {
    name: body.name ?? db.public_holidays[idx].name,
    holiday_date: body.holiday_date ?? db.public_holidays[idx].holiday_date,
    is_national: body.is_national ?? db.public_holidays[idx].is_national,
    brand_ids: body.brand_ids ?? db.public_holidays[idx].brand_ids,
    description: body.description ?? db.public_holidays[idx].description,
    updated_at: new Date().toISOString(),
  };
  db.public_holidays[idx] = { ...db.public_holidays[idx], ...patch };
  await syncTableUpdate("public_holidays", id, patch, db);
  const latest = [...db.roster].sort((a, b) => b.year * 12 + b.month - (a.year * 12 + a.month))[0];
  if (latest) await revalidateRosterAndPersist({ db, rosterId: latest.id });
  return NextResponse.json({ holiday: db.public_holidays[idx] });
}

export async function DELETE(
  _req: NextRequest,
  context: { params: Promise<{ id: string }> }
) {
  const auth = await requireRole(["admin", "operations_manager"]);
  if (auth.error) return auth.error;
  const { id } = await context.params;
  const db = await loadDb();
  const idx = db.public_holidays.findIndex((h) => h.id === id);
  if (idx === -1) return NextResponse.json({ error: "Holiday not found." }, { status: 404 });
  const removed = db.public_holidays[idx];
  db.public_holidays.splice(idx, 1);
  await syncTableDelete("public_holidays", id, db);
  const latest = [...db.roster].sort((a, b) => b.year * 12 + b.month - (a.year * 12 + a.month))[0];
  if (latest) await revalidateRosterAndPersist({ db, rosterId: latest.id });
  await logActivityPersist(db, {
    actor_id: auth.session.userId,
    actor_name: auth.session.fullName,
    action: "HOLIDAY_DELETED",
    entity_type: "public_holiday",
    entity_id: id,
    details: { name: removed.name, date: removed.holiday_date },
  });
  return NextResponse.json({ ok: true });
}
