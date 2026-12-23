import { NextResponse } from "next/server";
import { getSession } from "@/lib/auth/session";
import { getDatabaseMode } from "@/lib/db/store";

export async function GET() {
  const session = await getSession();
  if (!session) {
    return NextResponse.json({ user: null, databaseMode: getDatabaseMode() }, { status: 200 });
  }
  return NextResponse.json({ user: session, databaseMode: getDatabaseMode() });
}
