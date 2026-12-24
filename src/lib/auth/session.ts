import crypto from "crypto";
import { cookies } from "next/headers";
import { NextResponse } from "next/server";
import type { AuthSession, UserRole } from "@/types/domain";
import {
  createAdminSupabaseClient,
  createServerSupabaseClient,
  isSupabaseServerConfigured,
} from "@/lib/supabase/server";

export const SESSION_COOKIE_NAME = "srms_session";
const SESSION_TTL_SECONDS = 60 * 60 * 24 * 7; // 7 days

function getSigningSecret(): string {
  return (
    process.env.SESSION_SECRET ||
    "datastraw-smart-roster-local-dev-secret-change-in-production"
  );
}

function signPayload(payloadB64: string): string {
  return crypto
    .createHmac("sha256", getSigningSecret())
    .update(payloadB64)
    .digest("base64url");
}

export function createSessionToken(session: AuthSession): string {
  const payload = {
    ...session,
    exp: Math.floor(Date.now() / 1000) + SESSION_TTL_SECONDS,
  };
  const b64 = Buffer.from(JSON.stringify(payload), "utf-8").toString("base64url");
  const sig = signPayload(b64);
  return `${b64}.${sig}`;
}

export function verifySessionToken(token: string): AuthSession | null {
  try {
    const parts = token.split(".");
    if (parts.length !== 2) return null;
    const [b64, sig] = parts;
    const expected = signPayload(b64);
    const sigBuf = Buffer.from(sig);
    const expBuf = Buffer.from(expected);
    if (sigBuf.length !== expBuf.length) return null;
    if (!crypto.timingSafeEqual(sigBuf, expBuf)) return null;
    const decoded = JSON.parse(Buffer.from(b64, "base64url").toString("utf-8")) as AuthSession & {
      exp?: number;
    };
    if (decoded.exp && decoded.exp < Math.floor(Date.now() / 1000)) {
      return null;
    }
    return {
      userId: decoded.userId,
      email: decoded.email,
      fullName: decoded.fullName,
      role: decoded.role,
      employeeId: decoded.employeeId,
      authMode: decoded.authMode,
    };
  } catch {
    return null;
  }
}

export async function getSession(): Promise<AuthSession | null> {
  // 1. Check Supabase Auth when configured
  if (isSupabaseServerConfigured()) {
    const supabase = await createServerSupabaseClient();
    if (supabase) {
      const {
        data: { user },
      } = await supabase.auth.getUser();
      if (user) {
        const reader = createAdminSupabaseClient() ?? supabase;
        const { data: profile } = await reader
          .from("profiles")
          .select("id, email, full_name, role, employee_id, is_active")
          .or(`id.eq.${user.id},email.ilike.${user.email ?? ""}`)
          .limit(1)
          .maybeSingle();
        if (profile && profile.is_active) {
          return {
            userId: profile.id,
            email: profile.email,
            fullName: profile.full_name,
            role: profile.role as UserRole,
            employeeId: profile.employee_id,
            authMode: "supabase",
          };
        }
      }
    }
  }

  // 2. Check signed HttpOnly local session cookie
  const cookieStore = await cookies();
  const token = cookieStore.get(SESSION_COOKIE_NAME)?.value;
  if (!token) return null;
  return verifySessionToken(token);
}

export async function requireSession(): Promise<
  { session: AuthSession; error?: never } | { session?: never; error: NextResponse }
> {
  const session = await getSession();
  if (!session) {
    return {
      error: NextResponse.json(
        { error: "Authentication required. Please sign in." },
        { status: 401 }
      ),
    };
  }
  return { session };
}

export async function requireRole(
  allowedRoles: UserRole[]
): Promise<
  { session: AuthSession; error?: never } | { session?: never; error: NextResponse }
> {
  const res = await requireSession();
  if (res.error) return res;
  if (!allowedRoles.includes(res.session.role)) {
    return {
      error: NextResponse.json(
        {
          error: `Forbidden: requires role ${allowedRoles.join(" or ")} (current: ${res.session.role}).`,
        },
        { status: 403 }
      ),
    };
  }
  return res;
}

export function canManageOrg(role: UserRole): boolean {
  return role === "admin" || role === "operations_manager";
}

export function canReviewLeaves(role: UserRole): boolean {
  return role === "admin" || role === "operations_manager" || role === "pod_lead";
}
