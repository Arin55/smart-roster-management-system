"use client";

import * as React from "react";
import { useRouter } from "next/navigation";
import { CalendarClock, ShieldCheck, ArrowRight, Loader2 } from "lucide-react";
import { Button, Card, Input, Label, Badge } from "@/components/ui/primitives";
import { useAuth, useToast } from "@/components/providers/app-providers";

interface DemoAccount {
  email: string;
  password: string;
  role: string;
  label: string;
  description: string;
}

export default function LoginPage() {
  const router = useRouter();
  const { refresh, user } = useAuth();
  const { toast } = useToast();

  const [email, setEmail] = React.useState("ops@datastraw.demo");
  const [password, setPassword] = React.useState("Ops@123");
  const [submitting, setSubmitting] = React.useState(false);
  const [demoAccounts, setDemoAccounts] = React.useState<DemoAccount[]>([]);
  const [supabaseConfigured, setSupabaseConfigured] = React.useState(false);

  React.useEffect(() => {
    if (user) router.replace("/dashboard");
  }, [user, router]);

  React.useEffect(() => {
    fetch("/api/auth/login")
      .then((r) => r.json())
      .then((d) => {
        setDemoAccounts(d.demoAccounts ?? []);
        setSupabaseConfigured(Boolean(d.supabaseConfigured));
      })
      .catch(() => {});
  }, []);

  async function handleLogin(e: React.FormEvent) {
    e.preventDefault();
    setSubmitting(true);
    try {
      const res = await fetch("/api/auth/login", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ email, password }),
      });
      const data = await res.json();
      if (!res.ok) {
        toast({
          type: "error",
          title: "Sign in failed",
          description: data.error || "Invalid credentials.",
        });
        return;
      }
      await refresh();
      toast({
        type: "success",
        title: `Welcome, ${data.user.fullName}`,
        description: "Signed in to Smart Roster Management System.",
      });
      router.push("/dashboard");
    } catch {
      toast({
        type: "error",
        title: "Network error",
        description: "Could not reach authentication service.",
      });
    } finally {
      setSubmitting(false);
    }
  }

  return (
    <div className="flex min-h-screen flex-col items-center justify-center bg-background px-4 py-10">
      <div className="grid w-full max-w-4xl grid-cols-1 gap-6 lg:grid-cols-5">
        {/* Left brand panel */}
        <div className="flex flex-col justify-between rounded-xl border border-border bg-card p-7 lg:col-span-2">
          <div>
            <div className="mb-5 flex items-center gap-2.5">
              <div className="flex h-9 w-9 items-center justify-center rounded-lg bg-primary text-primary-foreground">
                <CalendarClock className="h-5 w-5" />
              </div>
              <div>
                <p className="text-base font-semibold leading-tight tracking-tight">
                  SmartRoster
                </p>
                <p className="text-[11px] text-muted-foreground">
                  Workforce Operations Platform
                </p>
              </div>
            </div>
            <h1 className="text-xl font-semibold tracking-tight">
              Constraint-based scheduling for multi-brand D2C ops.
            </h1>
            <p className="mt-2.5 text-xs leading-relaxed text-muted-foreground">
              Manage 30+ employees across single-resource and multi-resource brands,
              operational pods, process calendars, leaves, and automated monthly roster
              generation with real-time conflict detection.
            </p>
          </div>
          <div className="mt-6 space-y-2 border-t border-border pt-4 text-xs text-muted-foreground">
            <div className="flex items-center gap-2">
              <ShieldCheck className="h-3.5 w-3.5 text-emerald-500" />
              <span>Deterministic MCF greedy + repair scheduling engine</span>
            </div>
            <div className="flex items-center gap-2">
              <ShieldCheck className="h-3.5 w-3.5 text-emerald-500" />
              <span>RBAC authorization enforced on all backend APIs</span>
            </div>
            <div className="flex items-center gap-2">
              <ShieldCheck className="h-3.5 w-3.5 text-emerald-500" />
              <span>
                Mode:{" "}
                <strong className="text-foreground">
                  {supabaseConfigured ? "Supabase Auth + Postgres" : "Local Persistent Mode"}
                </strong>
              </span>
            </div>
          </div>
        </div>

        {/* Right sign-in panel */}
        <Card className="p-7 lg:col-span-3">
          <div className="mb-5">
            <h2 className="text-lg font-semibold tracking-tight">Sign in</h2>
            <p className="mt-0.5 text-xs text-muted-foreground">
              Access your workforce dashboard using your role account.
            </p>
          </div>

          <form onSubmit={handleLogin} className="space-y-4">
            <div>
              <Label>Email address</Label>
              <Input
                type="email"
                value={email}
                onChange={(e) => setEmail(e.target.value)}
                placeholder="ops@datastraw.demo"
                required
              />
            </div>
            <div>
              <Label>Password</Label>
              <Input
                type="password"
                value={password}
                onChange={(e) => setPassword(e.target.value)}
                placeholder="Enter password"
                required
              />
            </div>
            <Button type="submit" className="w-full" disabled={submitting}>
              {submitting ? (
                <>
                  <Loader2 className="h-4 w-4 animate-spin" /> Signing in...
                </>
              ) : (
                <>
                  Sign in <ArrowRight className="h-4 w-4" />
                </>
              )}
            </Button>
          </form>

          {demoAccounts.length > 0 && (
            <div className="mt-6 border-t border-border pt-5">
              <p className="mb-2.5 text-[11px] font-semibold uppercase tracking-wider text-muted-foreground">
                Evaluation role accounts (click to fill)
              </p>
              <div className="grid grid-cols-1 gap-2 sm:grid-cols-2">
                {demoAccounts.map((acc) => (
                  <button
                    key={acc.email}
                    type="button"
                    onClick={() => {
                      setEmail(acc.email);
                      setPassword(acc.password);
                    }}
                    className="rounded-lg border border-border bg-muted/30 p-2.5 text-left transition-colors hover:border-primary/40 hover:bg-accent"
                  >
                    <div className="flex items-center justify-between gap-2">
                      <span className="text-xs font-semibold">{acc.label}</span>
                      <Badge variant="muted">{acc.role === "operations_manager" ? "ops" : acc.role}</Badge>
                    </div>
                    <p className="mt-1 truncate text-[11px] text-muted-foreground">
                      {acc.email}
                    </p>
                    <p className="mt-0.5 text-[10px] text-muted-foreground">
                      {acc.description}
                    </p>
                  </button>
                ))}
              </div>
            </div>
          )}
        </Card>
      </div>
    </div>
  );
}
