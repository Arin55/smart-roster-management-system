import { NextRequest, NextResponse } from "next/server";
import { requireRole } from "@/lib/auth/session";
import { loadDb } from "@/lib/db/store";
import { rosterGenerateSchema } from "@/lib/validations/schemas";
import { generateAndPersistRoster } from "@/services/roster.service";

export async function POST(req: NextRequest) {
  const auth = await requireRole(["admin", "operations_manager"]);
  if (auth.error) return auth.error;

  try {
    const body = await req.json();
    const parsed = rosterGenerateSchema.safeParse(body);
    if (!parsed.success) {
      return NextResponse.json(
        { error: "Valid month (1-12) and year are required." },
        { status: 400 }
      );
    }
    const db = await loadDb();
    const result = await generateAndPersistRoster({
      db,
      month: parsed.data.month,
      year: parsed.data.year,
      title: parsed.data.title,
      actor: auth.session,
    });
    return NextResponse.json({
      roster: result.roster,
      conflictCount: result.conflicts.length,
      mandatoryConflicts: result.conflicts.filter((c) => c.is_mandatory).length,
      coveragePct: result.roster.coverage_pct,
      summary: result.summary,
    });
  } catch (err) {
    console.error("Roster generation error:", err);
    return NextResponse.json(
      { error: "Failed to generate monthly roster." },
      { status: 500 }
    );
  }
}
