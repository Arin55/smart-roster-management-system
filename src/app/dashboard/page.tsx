"use client";

import * as React from "react";
import Link from "next/link";
import {
  AlertTriangle,
  ArrowRight,
  Building2,
  CalendarClock,
  CalendarDays,
  CalendarOff,
  CheckCircle2,
  Layers,
  ShieldAlert,
  TrendingUp,
  Users,
  Workflow,
} from "lucide-react";
import {
  Area,
  AreaChart,
  Bar,
  BarChart,
  CartesianGrid,
  Cell,
  Legend,
  Pie,
  PieChart,
  ResponsiveContainer,
  Tooltip,
  XAxis,
  YAxis,
} from "recharts";
import { AppShell } from "@/components/layout/app-shell";
import {
  Badge,
  Button,
  Card,
  CardHeader,
  PageHeader,
  Skeleton,
} from "@/components/ui/primitives";
import { formatPct } from "@/lib/utils/cn";
import { formatShortDate } from "@/lib/utils/dates";

interface DashboardData {
  databaseMode: "supabase" | "local";
  kpis: {
    totalEmployees: number;
    activeEmployees: number;
    totalBrands: number;
    singleResourceBrands: number;
    multiResourceBrands: number;
    totalProcesses: number;
    totalPods: number;
    rosterCompletion: number;
    coveragePct: number;
    pendingLeaves: number;
    openConflicts: number;
    mandatoryConflicts: number;
  };
  latestRoster: {
    id: string;
    title: string;
    month: number;
    year: number;
    status: string;
    coverage_pct: number;
  } | null;
  charts: {
    podDistribution: Array<{ id: string; name: string; code: string; leadName: string; employees: number; brands: number }>;
    processDistribution: Array<{ code: string; name: string; employees: number; brands: number; coveragePct: number }>;
    brandStaffing: Array<{ brandId: string; name: string; fullName: string; model: string; assignedEmployees: number; minStaffing: number; coveragePct: number; gapDays: number }>;
    staffingModel: Array<{ name: string; value: number }>;
    dailyTrend: Array<{ day: string; working: number; off: number; leave: number; conflict: number }>;
  };
  recentActivities: Array<{
    id: string;
    actor_name: string;
    action: string;
    entity_type: string;
    details: Record<string, unknown> | null;
    created_at: string;
  }>;
  upcomingHolidays: Array<{
    id: string;
    name: string;
    holiday_date: string;
    is_national: boolean;
  }>;
  pendingApprovals: Array<{
    id: string;
    employee_name: string;
    employee_code: string;
    leave_type: string;
    start_date: string;
    end_date: string;
    total_days: number;
    reason: string;
  }>;
}

const PIE_COLORS = ["#2563eb", "#7c3aed"];

function formatActionLabel(action: string): string {
  return action
    .replace(/_/g, " ")
    .toLowerCase()
    .replace(/^\w/, (c) => c.toUpperCase());
}

export default function DashboardPage() {
  const [data, setData] = React.useState<DashboardData | null>(null);
  const [loading, setLoading] = React.useState(true);
  const [error, setError] = React.useState<string | null>(null);

  React.useEffect(() => {
    fetch("/api/dashboard", { cache: "no-store" })
      .then(async (res) => {
        if (!res.ok) throw new Error("Failed to load dashboard");
        return res.json();
      })
      .then((d) => setData(d))
      .catch((e) => setError(e.message))
      .finally(() => setLoading(false));
  }, []);

  return (
    <AppShell>
      <PageHeader
        title="Operations Dashboard"
        description={
          data?.latestRoster
            ? `Live metrics synced from database — active cycle: ${data.latestRoster.title}`
            : "Live workforce coverage, staffing distribution, and scheduling alerts"
        }
        actions={
          <>
            <Link href="/leaves">
              <Button variant="outline" size="sm">
                <CalendarOff className="h-3.5 w-3.5" /> Leave Queue
              </Button>
            </Link>
            <Link href="/roster">
              <Button size="sm">
                <CalendarClock className="h-3.5 w-3.5" /> Open Smart Roster
              </Button>
            </Link>
          </>
        }
      />

      {loading ? (
        <div className="space-y-4">
          <div className="grid grid-cols-2 gap-4 lg:grid-cols-4">
            {Array.from({ length: 8 }).map((_, i) => (
              <Skeleton key={i} className="h-24 w-full rounded-xl" />
            ))}
          </div>
          <div className="grid grid-cols-1 gap-4 lg:grid-cols-2">
            <Skeleton className="h-72 rounded-xl" />
            <Skeleton className="h-72 rounded-xl" />
          </div>
        </div>
      ) : error || !data ? (
        <Card className="p-8 text-center">
          <AlertTriangle className="mx-auto mb-2 h-6 w-6 text-rose-500" />
          <p className="text-sm font-medium">{error || "Unable to load dashboard data."}</p>
        </Card>
      ) : (
        <div className="space-y-6">
          {/* KPI Grid */}
          <div className="grid grid-cols-2 gap-3.5 lg:grid-cols-4">
            <KpiCard
              label="Total Employees"
              value={String(data.kpis.totalEmployees)}
              sub={`${data.kpis.activeEmployees} active across ${data.kpis.totalPods} pods`}
              icon={<Users className="h-4 w-4 text-blue-600 dark:text-blue-400" />}
            />
            <KpiCard
              label="Active Brands"
              value={String(data.kpis.totalBrands)}
              sub={`${data.kpis.singleResourceBrands} single · ${data.kpis.multiResourceBrands} multi-resource`}
              icon={<Building2 className="h-4 w-4 text-violet-600 dark:text-violet-400" />}
            />
            <KpiCard
              label="Processes & Pods"
              value={`${data.kpis.totalProcesses} / ${data.kpis.totalPods}`}
              sub="Configurable ops processes & pods"
              icon={<Workflow className="h-4 w-4 text-sky-600 dark:text-sky-400" />}
            />
            <KpiCard
              label="Coverage Score"
              value={formatPct(data.kpis.coveragePct)}
              sub={`${data.kpis.rosterCompletion}% roster completion`}
              icon={<TrendingUp className="h-4 w-4 text-emerald-600 dark:text-emerald-400" />}
              highlight={data.kpis.coveragePct >= 95 ? "success" : "warning"}
            />
            <KpiCard
              label="Active Roster Status"
              value={data.latestRoster ? data.latestRoster.status.replace("_", " ").toUpperCase() : "NONE"}
              sub={data.latestRoster ? data.latestRoster.title : "Generate first roster"}
              icon={<CheckCircle2 className="h-4 w-4 text-emerald-600 dark:text-emerald-400" />}
            />
            <KpiCard
              label="Pending Leaves"
              value={String(data.kpis.pendingLeaves)}
              sub="Awaiting lead / ops review"
              icon={<CalendarOff className="h-4 w-4 text-amber-600 dark:text-amber-400" />}
              highlight={data.kpis.pendingLeaves > 0 ? "warning" : undefined}
            />
            <KpiCard
              label="Open Conflicts"
              value={String(data.kpis.openConflicts)}
              sub={`${data.kpis.mandatoryConflicts} mandatory · ${data.kpis.openConflicts - data.kpis.mandatoryConflicts} pref overrides`}
              icon={<ShieldAlert className="h-4 w-4 text-rose-600 dark:text-rose-400" />}
              highlight={data.kpis.mandatoryConflicts > 0 ? "danger" : undefined}
            />
            <KpiCard
              label="Operational Pods"
              value={String(data.kpis.totalPods)}
              sub="With dedicated Pod Leads"
              icon={<Layers className="h-4 w-4 text-indigo-600 dark:text-indigo-400" />}
            />
          </div>

          {/* Charts Row 1 */}
          <div className="grid grid-cols-1 gap-4 lg:grid-cols-3">
            <Card className="lg:col-span-2">
              <CardHeader
                title="Monthly Daily Workforce Coverage"
                description="Scheduled working staff vs weekly offs, leaves, and mandatory conflicts per day"
              />
              <div className="h-72 p-4">
                {data.charts.dailyTrend.length === 0 ? (
                  <div className="flex h-full items-center justify-center text-xs text-muted-foreground">
                    Generate a monthly roster to visualize daily coverage trends.
                  </div>
                ) : (
                  <ResponsiveContainer width="100%" height="100%">
                    <AreaChart data={data.charts.dailyTrend}>
                      <defs>
                        <linearGradient id="workingGrad" x1="0" y1="0" x2="0" y2="1">
                          <stop offset="5%" stopColor="#2563eb" stopOpacity={0.28} />
                          <stop offset="95%" stopColor="#2563eb" stopOpacity={0} />
                        </linearGradient>
                      </defs>
                      <CartesianGrid strokeDasharray="3 3" stroke="hsl(var(--border))" vertical={false} />
                      <XAxis dataKey="day" tick={{ fontSize: 11, fill: "hsl(var(--muted-foreground))" }} />
                      <YAxis tick={{ fontSize: 11, fill: "hsl(var(--muted-foreground))" }} />
                      <Tooltip
                        contentStyle={{
                          backgroundColor: "hsl(var(--card))",
                          borderColor: "hsl(var(--border))",
                          borderRadius: 8,
                          fontSize: 12,
                        }}
                      />
                      <Legend wrapperStyle={{ fontSize: 11 }} />
                      <Area type="monotone" dataKey="working" name="Working" stroke="#2563eb" strokeWidth={2} fill="url(#workingGrad)" />
                      <Area type="monotone" dataKey="off" name="Off / Holiday" stroke="#94a3b8" strokeWidth={1.5} fill="transparent" />
                      <Area type="monotone" dataKey="leave" name="Leave / Unavail." stroke="#f59e0b" strokeWidth={1.5} fill="transparent" />
                    </AreaChart>
                  </ResponsiveContainer>
                )}
              </div>
            </Card>

            <Card>
              <CardHeader
                title="Brand Staffing Split"
                description="Single-resource (~80%) vs multi-resource D2C brands"
              />
              <div className="h-72 p-4">
                <ResponsiveContainer width="100%" height="100%">
                  <PieChart>
                    <Pie
                      data={data.charts.staffingModel}
                      cx="50%"
                      cy="45%"
                      innerRadius={56}
                      outerRadius={84}
                      paddingAngle={4}
                      dataKey="value"
                    >
                      {data.charts.staffingModel.map((_, idx) => (
                        <Cell key={idx} fill={PIE_COLORS[idx % PIE_COLORS.length]} />
                      ))}
                    </Pie>
                    <Tooltip
                      contentStyle={{
                        backgroundColor: "hsl(var(--card))",
                        borderColor: "hsl(var(--border))",
                        borderRadius: 8,
                        fontSize: 12,
                      }}
                    />
                    <Legend wrapperStyle={{ fontSize: 12 }} />
                  </PieChart>
                </ResponsiveContainer>
              </div>
            </Card>
          </div>

          {/* Charts Row 2 */}
          <div className="grid grid-cols-1 gap-4 lg:grid-cols-2">
            <Card>
              <CardHeader
                title="Brand-wise Staffing & Coverage"
                description="Assigned employees per brand vs required minimum staffing"
              />
              <div className="h-72 p-4">
                <ResponsiveContainer width="100%" height="100%">
                  <BarChart data={data.charts.brandStaffing}>
                    <CartesianGrid strokeDasharray="3 3" stroke="hsl(var(--border))" vertical={false} />
                    <XAxis dataKey="name" tick={{ fontSize: 10, fill: "hsl(var(--muted-foreground))" }} />
                    <YAxis tick={{ fontSize: 11, fill: "hsl(var(--muted-foreground))" }} />
                    <Tooltip
                      contentStyle={{
                        backgroundColor: "hsl(var(--card))",
                        borderColor: "hsl(var(--border))",
                        borderRadius: 8,
                        fontSize: 12,
                      }}
                    />
                    <Legend wrapperStyle={{ fontSize: 11 }} />
                    <Bar dataKey="assignedEmployees" name="Assigned Staff" fill="#2563eb" radius={[4, 4, 0, 0]} />
                    <Bar dataKey="minStaffing" name="Min Daily Req." fill="#10b981" radius={[4, 4, 0, 0]} />
                  </BarChart>
                </ResponsiveContainer>
              </div>
            </Card>

            <Card>
              <CardHeader
                title="Pod-wise Workforce Distribution"
                description="Active employees and managed brands across operational pods"
              />
              <div className="h-72 p-4">
                <ResponsiveContainer width="100%" height="100%">
                  <BarChart data={data.charts.podDistribution}>
                    <CartesianGrid strokeDasharray="3 3" stroke="hsl(var(--border))" vertical={false} />
                    <XAxis dataKey="name" tick={{ fontSize: 11, fill: "hsl(var(--muted-foreground))" }} />
                    <YAxis tick={{ fontSize: 11, fill: "hsl(var(--muted-foreground))" }} />
                    <Tooltip
                      contentStyle={{
                        backgroundColor: "hsl(var(--card))",
                        borderColor: "hsl(var(--border))",
                        borderRadius: 8,
                        fontSize: 12,
                      }}
                    />
                    <Legend wrapperStyle={{ fontSize: 11 }} />
                    <Bar dataKey="employees" name="Employees" fill="#6366f1" radius={[4, 4, 0, 0]} />
                    <Bar dataKey="brands" name="Brands" fill="#8b5cf6" radius={[4, 4, 0, 0]} />
                  </BarChart>
                </ResponsiveContainer>
              </div>
            </Card>
          </div>

          {/* Bottom operational panels */}
          <div className="grid grid-cols-1 gap-4 lg:grid-cols-3">
            {/* Pending Approvals */}
            <Card>
              <CardHeader
                title="Pending Leave Approvals"
                description={`${data.pendingApprovals.length} request(s) awaiting decision`}
                action={
                  <Link href="/leaves" className="text-xs font-medium text-primary hover:underline inline-flex items-center gap-1">
                    Review <ArrowRight className="h-3 w-3" />
                  </Link>
                }
              />
              <div className="divide-y divide-border">
                {data.pendingApprovals.length === 0 ? (
                  <p className="p-5 text-xs text-muted-foreground">No pending leave requests.</p>
                ) : (
                  data.pendingApprovals.map((lv) => (
                    <div key={lv.id} className="px-5 py-3">
                      <div className="flex items-center justify-between gap-2">
                        <p className="text-xs font-semibold">{lv.employee_name}</p>
                        <Badge variant="warning">{lv.leave_type.replace("_", " ")}</Badge>
                      </div>
                      <p className="mt-1 text-[11px] text-muted-foreground">
                        {formatShortDate(lv.start_date)} → {formatShortDate(lv.end_date)} ({lv.total_days}d)
                      </p>
                      <p className="mt-0.5 truncate text-[11px] text-muted-foreground">{lv.reason}</p>
                    </div>
                  ))
                )}
              </div>
            </Card>

            {/* Upcoming Public Holidays */}
            <Card>
              <CardHeader
                title="Public Holidays"
                description="Affects non-365 operational calendars"
                action={
                  <Link href="/holidays" className="text-xs font-medium text-primary hover:underline inline-flex items-center gap-1">
                    Manage <ArrowRight className="h-3 w-3" />
                  </Link>
                }
              />
              <div className="divide-y divide-border">
                {data.upcomingHolidays.length === 0 ? (
                  <p className="p-5 text-xs text-muted-foreground">No upcoming holidays configured.</p>
                ) : (
                  data.upcomingHolidays.map((h) => (
                    <div key={h.id} className="flex items-center justify-between gap-3 px-5 py-3">
                      <div className="flex items-center gap-2.5">
                        <div className="flex h-8 w-8 items-center justify-center rounded-md bg-violet-500/10 text-violet-600 dark:text-violet-400">
                          <CalendarDays className="h-4 w-4" />
                        </div>
                        <div>
                          <p className="text-xs font-semibold">{h.name}</p>
                          <p className="text-[11px] text-muted-foreground">{formatShortDate(h.holiday_date)}</p>
                        </div>
                      </div>
                      <Badge variant={h.is_national ? "violet" : "muted"}>
                        {h.is_national ? "National" : "Brand"}
                      </Badge>
                    </div>
                  ))
                )}
              </div>
            </Card>

            {/* Recent Activities */}
            <Card>
              <CardHeader
                title="Recent Activity Log"
                description="Real-time audit trail of roster & HR events"
              />
              <div className="divide-y divide-border max-h-80 overflow-y-auto">
                {data.recentActivities.map((act) => (
                  <div key={act.id} className="px-5 py-3">
                    <div className="flex items-center justify-between gap-2">
                      <p className="text-xs font-semibold">{formatActionLabel(act.action)}</p>
                      <span className="text-[10px] text-muted-foreground">
                        {new Date(act.created_at).toLocaleDateString("en-US", { month: "short", day: "numeric" })}
                      </span>
                    </div>
                    <p className="mt-0.5 text-[11px] text-muted-foreground">
                      by {act.actor_name} · {act.entity_type.replace("_", " ")}
                    </p>
                  </div>
                ))}
              </div>
            </Card>
          </div>
        </div>
      )}
    </AppShell>
  );
}

function KpiCard({
  label,
  value,
  sub,
  icon,
  highlight,
}: {
  label: string;
  value: string;
  sub: string;
  icon: React.ReactNode;
  highlight?: "success" | "warning" | "danger";
}) {
  const valueTone =
    highlight === "success"
      ? "text-emerald-600 dark:text-emerald-400"
      : highlight === "warning"
        ? "text-amber-600 dark:text-amber-400"
        : highlight === "danger"
          ? "text-rose-600 dark:text-rose-400"
          : "text-foreground";
  return (
    <Card className="p-4">
      <div className="flex items-center justify-between gap-2">
        <span className="text-xs font-medium text-muted-foreground">{label}</span>
        <div className="flex h-7 w-7 items-center justify-center rounded-md bg-muted">
          {icon}
        </div>
      </div>
      <p className={`mt-2 text-2xl font-semibold tracking-tight ${valueTone}`}>{value}</p>
      <p className="mt-0.5 truncate text-[11px] text-muted-foreground">{sub}</p>
    </Card>
  );
}
