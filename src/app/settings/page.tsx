"use client";

import * as React from "react";
import { Database, RefreshCw, ShieldCheck } from "lucide-react";
import { AppShell } from "@/components/layout/app-shell";
import {
  Badge,
  Button,
  Card,
  CardHeader,
  PageHeader,
  Select,
  Skeleton,
} from "@/components/ui/primitives";
import { useToast } from "@/components/providers/app-providers";
import type { UserRole } from "@/types/domain";

interface SettingsPayload {
  databaseMode: "supabase" | "local";
  supabaseUrlConfigured: boolean;
  stats: {
    employees: number;
    brands: number;
    pods: number;
    processes: number;
    rosters: number;
    conflicts: number;
  };
  users: Array<{ id: string; email: string; full_name: string; role: UserRole; is_active: boolean }>;
  currentUser: { email: string; fullName: string; role: UserRole; authMode: string };
}

export default function SettingsPage() {
  const { toast } = useToast();
  const [data, setData] = React.useState<SettingsPayload | null>(null);
  const [loading, setLoading] = React.useState(true);

  const load = React.useCallback(async () => {
    setLoading(true);
    try {
      const res = await fetch("/api/settings", { cache: "no-store" });
      setData(await res.json());
    } finally {
      setLoading(false);
    }
  }, []);

  React.useEffect(() => {
    load();
  }, [load]);

  async function handleResetDemo() {
    if (!window.confirm("Reset local database back to initial seed data and regenerate Dec 2026 roster?")) return;
    const res = await fetch("/api/settings", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ action: "reset_demo_data" }),
    });
    const d = await res.json();
    if (res.ok) {
      toast({ type: "success", title: "Demo data reset", description: d.message });
      load();
    } else {
      toast({ type: "error", title: "Reset failed", description: d.error });
    }
  }

  async function handleRoleChange(userId: string, role: UserRole) {
    const res = await fetch("/api/settings", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ action: "update_user_role", userId, role }),
    });
    if (res.ok) {
      toast({ type: "success", title: "User role updated" });
      load();
    } else {
      toast({ type: "error", title: "Role update failed" });
    }
  }

  return (
    <AppShell>
      <PageHeader
        title="Settings & System Configuration"
        description="Inspect database connectivity, manage RBAC user roles, and configure environment options"
      />

      {loading || !data ? (
        <Skeleton className="h-64 rounded-xl" />
      ) : (
        <div className="space-y-5">
          <div className="grid grid-cols-1 gap-4 lg:grid-cols-2">
            <Card>
              <CardHeader
                title="Database & Persistence"
                description="Active storage engine and record counts"
                action={
                  <Badge variant={data.databaseMode === "supabase" ? "success" : "info"}>
                    {data.databaseMode === "supabase" ? "Supabase PostgreSQL" : "Local Persistent Mode"}
                  </Badge>
                }
              />
              <div className="space-y-3 p-5 text-xs">
                <div className="flex items-start gap-2.5 rounded-lg border border-border bg-muted/30 p-3">
                  <Database className="mt-0.5 h-4 w-4 shrink-0 text-primary" />
                  <p className="leading-relaxed text-muted-foreground">
                    {data.databaseMode === "supabase"
                      ? "Connected to Supabase PostgreSQL with Row Level Security policies."
                      : "Running in zero-config Local Persistent Mode backed by data/local-db.json with PBKDF2 password hashing and HMAC-SHA256 HttpOnly cookies. Set NEXT_PUBLIC_SUPABASE_URL, NEXT_PUBLIC_SUPABASE_ANON_KEY, and SUPABASE_SERVICE_ROLE_KEY in .env.local to switch seamlessly to Supabase PostgreSQL + Supabase Auth."}
                  </p>
                </div>
                <div className="grid grid-cols-3 gap-2">
                  {Object.entries(data.stats).map(([k, v]) => (
                    <div key={k} className="rounded-md border border-border px-3 py-2">
                      <p className="text-[10px] uppercase text-muted-foreground">{k}</p>
                      <p className="text-base font-semibold">{v}</p>
                    </div>
                  ))}
                </div>
                {data.currentUser.role === "admin" && data.databaseMode === "local" && (
                  <Button variant="outline" size="sm" onClick={handleResetDemo}>
                    <RefreshCw className="h-3.5 w-3.5" /> Reset Local Demo Data
                  </Button>
                )}
              </div>
            </Card>

            <Card>
              <CardHeader
                title="Current Session"
                description="Verified backend authentication & RBAC context"
              />
              <div className="space-y-3 p-5 text-xs">
                <div className="flex items-center gap-2">
                  <ShieldCheck className="h-4 w-4 text-emerald-500" />
                  <span className="font-semibold">{data.currentUser.fullName}</span>
                  <Badge variant="violet">{data.currentUser.role}</Badge>
                </div>
                <p className="text-muted-foreground">Email: {data.currentUser.email}</p>
                <p className="text-muted-foreground">Auth provider: {data.currentUser.authMode}</p>
                <div className="border-t border-border pt-3 text-[11px] text-muted-foreground">
                  <p className="font-semibold text-foreground mb-1">Role Access Matrix:</p>
                  <ul className="space-y-0.5 list-disc pl-4">
                    <li><strong>Admin:</strong> Full access, user role config & system reset.</li>
                    <li><strong>Operations Manager:</strong> Org CRUD, leave review, roster generation & publishing.</li>
                    <li><strong>Pod Lead:</strong> View pod rosters, edit pod schedules & approve pod leaves.</li>
                    <li><strong>Employee:</strong> View personal roster, apply for leave & view offs.</li>
                  </ul>
                </div>
              </div>
            </Card>
          </div>

          {data.currentUser.role === "admin" && data.users.length > 0 && (
            <Card className="overflow-hidden">
              <CardHeader title="User Role Management (Admin)" description="Manage role-based permissions across accounts" />
              <div className="overflow-x-auto">
                <table className="w-full text-left text-xs">
                  <thead className="border-b border-border bg-muted/40 text-[11px] uppercase text-muted-foreground">
                    <tr>
                      <th className="px-4 py-2.5">User</th>
                      <th className="px-4 py-2.5">Email</th>
                      <th className="px-4 py-2.5">Role</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-border">
                    {data.users.map((u) => (
                      <tr key={u.id}>
                        <td className="px-4 py-2.5 font-medium">{u.full_name}</td>
                        <td className="px-4 py-2.5 text-muted-foreground">{u.email}</td>
                        <td className="px-4 py-2.5">
                          <Select
                            className="h-8 w-44 text-xs"
                            value={u.role}
                            onChange={(e) => handleRoleChange(u.id, e.target.value as UserRole)}
                          >
                            <option value="admin">Admin</option>
                            <option value="operations_manager">Operations Manager</option>
                            <option value="pod_lead">Pod Lead</option>
                            <option value="employee">Employee</option>
                          </Select>
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            </Card>
          )}
        </div>
      )}
    </AppShell>
  );
}
