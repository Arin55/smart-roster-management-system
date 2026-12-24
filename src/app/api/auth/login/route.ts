import { NextRequest, NextResponse } from "next/server";
import { loginSchema } from "@/lib/validations/schemas";
import { loadDb } from "@/lib/db/store";
import { verifyPassword } from "@/lib/auth/password";
import {
  createSessionToken,
  SESSION_COOKIE_NAME,
} from "@/lib/auth/session";
import {
  createAdminSupabaseClient,
  createServerSupabaseClient,
  isSupabaseAdminConfigured,
  isSupabaseServerConfigured,
} from "@/lib/supabase/server";
import { DEMO_ACCOUNTS } from "@/lib/db/seed-data";

export async function POST(req: NextRequest) {
  try {
    const body = await req.json();
    const parsed = loginSchema.safeParse(body);
    if (!parsed.success) {
      return NextResponse.json(
        { error: "Valid email and password are required." },
        { status: 400 }
      );
    }

    const email = parsed.data.email.trim().toLowerCase();
    const password = parsed.data.password;

    // 1. Supabase Auth path when configured
    if (isSupabaseServerConfigured()) {
      const supabase = await createServerSupabaseClient();
      if (supabase) {
        let { data, error } = await supabase.auth.signInWithPassword({
          email,
          password,
        });

        // Auto-provision seeded evaluation account into Supabase Auth on first login
        // only when email + password match DEMO_ACCOUNTS verbatim and service role key is set.
        if ((error || !data.user) && process.env.ALLOW_DEMO_AUTO_PROVISION !== "false") {
          const matchedDemo = DEMO_ACCOUNTS.find(
            (acc) => acc.email.toLowerCase() === email && acc.password === password
          );
          if (matchedDemo && isSupabaseAdminConfigured()) {
            const adminClient = createAdminSupabaseClient();
            if (adminClient) {
              const { error: createErr } = await adminClient.auth.admin.createUser({
                email: matchedDemo.email,
                password: matchedDemo.password,
                email_confirm: true,
                user_metadata: {
                  full_name: matchedDemo.label,
                  role: matchedDemo.role,
                },
              });
              if (createErr && !createErr.message.toLowerCase().includes("already")) {
                console.error("Demo auth auto-provision error:", createErr.message);
              } else {
                const retry = await supabase.auth.signInWithPassword({
                  email,
                  password,
                });
                data = retry.data;
                error = retry.error;
              }
            }
          }
        }

        if (error || !data.user) {
          return NextResponse.json(
            { error: error?.message || "Invalid email or password." },
            { status: 401 }
          );
        }
        // Fast direct lookup on profiles instead of loading all 15 tables during login
        const adminDb = createAdminSupabaseClient();
        const reader = adminDb ?? supabase;
        const { data: profileRow, error: profileErr } = await reader
          .from("profiles")
          .select("*")
          .or(`id.eq.${data.user.id},email.ilike.${email}`)
          .limit(1)
          .maybeSingle();

        if (profileErr) {
          console.error("Supabase profiles query error:", profileErr.message);
          return NextResponse.json(
            {
              error: `Supabase database error: ${profileErr.message}`,
              hint: "Check that SUPABASE_SERVICE_ROLE_KEY is valid and supabase/migrations/001_initial_schema.sql + supabase/seed.sql have been run in Supabase SQL Editor.",
            },
            { status: 500 }
          );
        }

        let profile = profileRow as
          | {
              id: string;
              email: string;
              full_name: string;
              role: string;
              employee_id: string | null;
              is_active: boolean;
            }
          | null;

        if (!profile) {
          // Fallback read if profiles table is empty / missing row
          const db = await loadDb();
          profile =
            db.profiles.find(
              (p) => p.id === data.user.id || p.email.toLowerCase() === email
            ) ?? null;
        }

        if (!profile || !profile.is_active) {
          return NextResponse.json(
            {
              error:
                "User profile is missing in Supabase public.profiles. Please run supabase/migrations/001_initial_schema.sql and supabase/seed.sql.",
            },
            { status: 403 }
          );
        }
        return NextResponse.json({
          user: {
            userId: profile.id,
            email: profile.email,
            fullName: profile.full_name,
            role: profile.role,
            employeeId: profile.employee_id,
            authMode: "supabase",
          },
        });
      }
    }

    // 2. Local Persistent Mode: verify against PBKDF2 hashed credentials in local DB
    const db = await loadDb();
    const cred = db.credentials.find((c) => c.email.toLowerCase() === email);
    if (!cred || !verifyPassword(password, cred.password_hash)) {
      return NextResponse.json(
        { error: "Invalid email or password." },
        { status: 401 }
      );
    }
    const profile = db.profiles.find((p) => p.id === cred.profile_id);
    if (!profile || !profile.is_active) {
      return NextResponse.json(
        { error: "Account is deactivated." },
        { status: 403 }
      );
    }

    const sessionPayload = {
      userId: profile.id,
      email: profile.email,
      fullName: profile.full_name,
      role: profile.role,
      employeeId: profile.employee_id,
      authMode: "local" as const,
    };

    const isHttps =
      req.headers.get("x-forwarded-proto") === "https" ||
      req.url.startsWith("https://");
    const token = createSessionToken(sessionPayload);
    const res = NextResponse.json({ user: sessionPayload });
    res.cookies.set(SESSION_COOKIE_NAME, token, {
      httpOnly: true,
      sameSite: "lax",
      secure: isHttps,
      path: "/",
      maxAge: 60 * 60 * 24 * 7,
    });
    return res;
  } catch (err) {
    console.error("Login error:", err);
    return NextResponse.json(
      {
        error:
          err instanceof Error
            ? `Login failed: ${err.message}`
            : "Unable to process login request.",
      },
      { status: 500 }
    );
  }
}

export async function GET() {
  const showDemo = process.env.NEXT_PUBLIC_ENABLE_DEMO_LOGIN !== "false";
  return NextResponse.json({
    supabaseConfigured: isSupabaseServerConfigured(),
    demoAccounts: showDemo
      ? DEMO_ACCOUNTS.map(({ email, role, label, description, password }) => ({
          email,
          password,
          role,
          label,
          description,
        }))
      : [],
  });
}
