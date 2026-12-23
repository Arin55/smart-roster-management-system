import { NextRequest, NextResponse } from "next/server";
import { requireRole, requireSession } from "@/lib/auth/session";
import {
  getDatabaseMode,
  loadDb,
  logActivityPersist,
  resetLocalDb,
  syncTableUpdate,
} from "@/lib/db/store";

export async function GET() {
  const auth = await requireSession();
  if (auth.error) return auth.error;

  const db = await loadDb();
  const isAdmin = auth.session.role === "admin";

  return NextResponse.json({
    databaseMode: getDatabaseMode(),
    supabaseUrlConfigured: Boolean(
      process.env.NEXT_PUBLIC_SUPABASE_URL &&
        !process.env.NEXT_PUBLIC_SUPABASE_URL.includes("your-project-ref")
    ),
    stats: {
      employees: db.employees.length,
      brands: db.brands.length,
      pods: db.pods.length,
      processes: db.processes.length,
      rosters: db.roster.length,
      conflicts: db.scheduling_conflicts.length,
    },
    users: isAdmin
      ? db.profiles.map((p) => ({
          id: p.id,
          email: p.email,
          full_name: p.full_name,
          role: p.role,
          is_active: p.is_active,
        }))
      : [],
    currentUser: auth.session,
  });
}

export async function POST(req: NextRequest) {
  const auth = await requireRole(["admin"]);
  if (auth.error) return auth.error;

  const body = await req.json();
  if (body.action === "reset_demo_data") {
    if (getDatabaseMode() === "supabase") {
      return NextResponse.json(
        { error: "Run supabase/seed.sql in Supabase SQL Editor to reset PostgreSQL demo data." },
        { status: 400 }
      );
    }
    resetLocalDb();
    return NextResponse.json({ ok: true, message: "Local demo database reset and Dec 2026 roster regenerated." });
  }

  if (body.action === "update_user_role") {
    const { userId, role } = body;
    if (!["admin", "operations_manager", "pod_lead", "employee"].includes(role)) {
      return NextResponse.json({ error: "Invalid role." }, { status: 400 });
    }
    const db = await loadDb();
    const profile = db.profiles.find((p) => p.id === userId);
    if (!profile) return NextResponse.json({ error: "User not found." }, { status: 404 });
    profile.role = role;
    profile.updated_at = new Date().toISOString();
    await syncTableUpdate("profiles", userId, { role, updated_at: profile.updated_at }, db);
    await logActivityPersist(db, {
      actor_id: auth.session.userId,
      actor_name: auth.session.fullName,
      action: "USER_ROLE_UPDATED",
      entity_type: "profile",
      entity_id: userId,
      details: { email: profile.email, role },
    });
    return NextResponse.json({ profile });
  }

  return NextResponse.json({ error: "Unsupported action." }, { status: 400 });
}
