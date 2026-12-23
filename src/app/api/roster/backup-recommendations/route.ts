import { NextRequest, NextResponse } from "next/server";
import { requireSession } from "@/lib/auth/session";
import { loadDb } from "@/lib/db/store";
import { getRosterBackupSuggestions } from "@/services/roster.service";

export async function GET(req: NextRequest) {
  const auth = await requireSession();
  if (auth.error) return auth.error;

  const url = new URL(req.url);
  const rosterId = url.searchParams.get("rosterId") ?? "";
  const date = url.searchParams.get("date") ?? "";
  const employeeId = url.searchParams.get("employeeId") ?? "";
  const brandId = url.searchParams.get("brandId") ?? undefined;
  const processId = url.searchParams.get("processId") ?? undefined;

  if (!rosterId || !date) {
    return NextResponse.json(
      { error: "rosterId and date are required." },
      { status: 400 }
    );
  }

  try {
    const db = await loadDb();
    const result = getRosterBackupSuggestions({
      db,
      rosterId,
      date,
      employeeId,
      brandId,
      processId,
    });
    return NextResponse.json(result);
  } catch (err) {
    return NextResponse.json(
      { error: err instanceof Error ? err.message : "Failed to compute backup recommendations." },
      { status: 400 }
    );
  }
}
