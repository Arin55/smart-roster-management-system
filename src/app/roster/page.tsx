"use client";

import * as React from "react";
import {
  AlertTriangle,
  CheckCircle2,
  Download,
  Loader2,
  Printer,
  RefreshCw,
  ShieldAlert,
  Sparkles,
  UserMinus,
} from "lucide-react";
import { AppShell } from "@/components/layout/app-shell";
import {
  Badge,
  Button,
  Card,
  CardHeader,
  EmptyState,
  Input,
  Label,
  Modal,
  PageHeader,
  Select,
  Skeleton,
} from "@/components/ui/primitives";
import { useAuth, useToast } from "@/components/providers/app-providers";
import { cn, formatPct, getShiftStatusMeta } from "@/lib/utils/cn";
import { getDayNumber, getDayOfWeek, MONTH_NAMES, SHORT_DAY_NAMES } from "@/lib/utils/dates";
import type {
  BackupRecommendation,
  Brand,
  Employee,
  OperatingRule,
  Pod,
  Process,
  PublicHoliday,
  Roster,
  RosterAssignment,
  SchedulingConflict,
  ShiftStatus,
} from "@/types/domain";

interface EnrichedConflict extends SchedulingConflict {
  brand_name: string;
  brand_code: string;
  process_name: string;
  process_code: string;
  employee_name: string;
  employee_code: string;
}

interface RosterPayload {
  rosters: Roster[];
  roster: Roster | null;
  dates: string[];
  assignments: RosterAssignment[];
  conflicts: EnrichedConflict[];
  employees: Employee[];
  brands: Brand[];
  processes: Process[];
  pods: Pod[];
  holidays: PublicHoliday[];
  operatingRules: OperatingRule[];
  brandCoverage: Array<{
    brandId: string;
    brandName: string;
    brandCode: string;
    staffingModel: string;
    requiredSlots: number;
    coveredSlots: number;
    coveragePct: number;
    gapDays: number;
  }>;
  processCoverage: Array<{
    processId: string;
    processName: string;
    processCode: string;
    requiredSlots: number;
    coveredSlots: number;
    coveragePct: number;
  }>;
  severityCounts?: Record<string, number>;
  canManage: boolean;
  currentEmployeeId: string | null;
  role: string;
}

type ViewTab = "company" | "pod" | "brand" | "process" | "employee" | "conflicts";

interface ImpactResponse {
  employeeId: string;
  employeeName: string;
  employeeCode: string;
  date: string;
  totalGapsCreated: number;
  affectedSlots: Array<{
    brandId: string;
    brandName: string;
    brandCode: string;
    staffingModel: string;
    processId: string;
    processName: string;
    processCode: string;
    required: number;
    currentWorking: number;
    afterRemovalWorking: number;
    createsGap: boolean;
    recommendations: BackupRecommendation[];
  }>;
}

export default function RosterPage() {
  const { user } = useAuth();
  const { toast } = useToast();

  const [month, setMonth] = React.useState(12);
  const [year, setYear] = React.useState(2026);
  const [view, setView] = React.useState<ViewTab>("company");
  const [selectedPodId, setSelectedPodId] = React.useState("");
  const [selectedBrandId, setSelectedBrandId] = React.useState("");
  const [selectedProcessId, setSelectedProcessId] = React.useState("");
  const [selectedEmployeeId, setSelectedEmployeeId] = React.useState("");
  const [conflictFilter, setConflictFilter] = React.useState<"all" | "mandatory" | "preference">("all");

  const [data, setData] = React.useState<RosterPayload | null>(null);
  const [loading, setLoading] = React.useState(true);
  const [generating, setGenerating] = React.useState(false);
  const [publishing, setPublishing] = React.useState(false);

  // Cell Edit Modal
  const [editModal, setEditModal] = React.useState<{
    employee: Employee;
    date: string;
    existing: RosterAssignment[];
  } | null>(null);
  const [editStatus, setEditStatus] = React.useState<ShiftStatus>("working");
  const [editBrandId, setEditBrandId] = React.useState("");
  const [editProcessId, setEditProcessId] = React.useState("");
  const [editSlot, setEditSlot] = React.useState<RosterAssignment["shift_slot"]>("general");
  const [editNotes, setEditNotes] = React.useState("");
  const [savingCell, setSavingCell] = React.useState(false);

  // Change Management & Backup Recommender Modal
  const [backupOpen, setBackupOpen] = React.useState(false);
  const [impactEmpId, setImpactEmpId] = React.useState("");
  const [impactDate, setImpactDate] = React.useState("2026-12-16");
  const [impactLoading, setImpactLoading] = React.useState(false);
  const [impactResult, setImpactResult] = React.useState<ImpactResponse | null>(null);

  const loadRoster = React.useCallback(async (m = month, y = year) => {
    setLoading(true);
    try {
      const res = await fetch(`/api/roster?month=${m}&year=${y}`, { cache: "no-store" });
      if (!res.ok) throw new Error("Failed to load roster");
      const payload = (await res.json()) as RosterPayload;
      setData(payload);
      if (payload.pods.length > 0 && !selectedPodId) setSelectedPodId(payload.pods[0].id);
      if (payload.brands.length > 0 && !selectedBrandId) setSelectedBrandId(payload.brands[0].id);
      if (payload.processes.length > 0 && !selectedProcessId) setSelectedProcessId(payload.processes[0].id);
      if (payload.employees.length > 0 && !selectedEmployeeId) {
        setSelectedEmployeeId(payload.currentEmployeeId ?? payload.employees[0].id);
      }
      if (payload.employees.length > 0 && !impactEmpId) {
        // Default to Aarav Mehta (single-resource Solis Skincare) for instant demo of backup scenario
        const aarav = payload.employees.find((e) => e.employee_code === "EMP-002") ?? payload.employees[0];
        setImpactEmpId(aarav.id);
      }
      if (payload.role === "employee") {
        setView("employee");
      }
    } catch {
      toast({ type: "error", title: "Error loading roster", description: "Could not fetch roster data." });
    } finally {
      setLoading(false);
    }
  }, [month, year, toast, selectedPodId, selectedBrandId, selectedProcessId, selectedEmployeeId, impactEmpId]);

  React.useEffect(() => {
    loadRoster(month, year);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [month, year]);

  async function handleGenerate() {
    setGenerating(true);
    try {
      const res = await fetch("/api/roster/generate", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ month, year }),
      });
      const result = await res.json();
      if (!res.ok) {
        toast({ type: "error", title: "Generation failed", description: result.error });
        return;
      }
      toast({
        type: "success",
        title: `Generated ${MONTH_NAMES[month - 1]} ${year} roster`,
        description: `Coverage: ${formatPct(result.coveragePct)} · ${result.mandatoryConflicts} mandatory conflict(s) flagged`,
      });
      await loadRoster(month, year);
    } finally {
      setGenerating(false);
    }
  }

  async function handlePublish(force = false) {
    if (!data?.roster) return;
    setPublishing(true);
    try {
      const res = await fetch("/api/roster/publish", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ rosterId: data.roster.id, force }),
      });
      const result = await res.json();
      if (res.status === 409) {
        const proceed = window.confirm(
          `${result.error}\n\nDo you want to publish with flagged conflicts acknowledged?`
        );
        if (proceed) {
          await handlePublish(true);
        }
        return;
      }
      if (!res.ok) {
        toast({ type: "error", title: "Publish blocked", description: result.error });
        return;
      }
      toast({
        type: "success",
        title: "Roster published",
        description: `${data.roster.title} is now published.`,
      });
      await loadRoster(month, year);
    } finally {
      setPublishing(false);
    }
  }

  async function handlePodApprove() {
    if (!data?.roster) return;
    const res = await fetch("/api/roster/publish", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ rosterId: data.roster.id, action: "approve_pod" }),
    });
    const result = await res.json();
    if (res.ok) {
      toast({ type: "success", title: "Pod roster approved", description: "Recorded your pod sign-off." });
      await loadRoster(month, year);
    } else {
      toast({ type: "error", title: "Approval failed", description: result.error });
    }
  }

  function openCellModal(employee: Employee, date: string, existing: RosterAssignment[]) {
    if (!user || user.role === "employee") return;
    const first = existing[0];
    setEditModal({ employee, date, existing });
    setEditStatus(first?.status ?? "weekly_off");
    setEditBrandId(first?.brand_id ?? data?.brands[0]?.id ?? "");
    setEditProcessId(first?.process_id ?? data?.processes[0]?.id ?? "");
    setEditSlot(first?.shift_slot ?? employee.shift_slot);
    setEditNotes(first?.notes ?? "");
  }

  async function saveCellEdit(e: React.FormEvent) {
    e.preventDefault();
    if (!editModal || !data?.roster) return;
    setSavingCell(true);
    try {
      const res = await fetch("/api/roster/cell", {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          roster_id: data.roster.id,
          work_date: editModal.date,
          employee_id: editModal.employee.id,
          brand_id: editStatus === "working" ? editBrandId || null : null,
          process_id: editStatus === "working" ? editProcessId || null : null,
          status: editStatus,
          shift_slot: editSlot,
          notes: editNotes || null,
        }),
      });
      const result = await res.json();
      if (!res.ok) {
        toast({ type: "error", title: "Update failed", description: result.error });
        return;
      }
      const mandatoryCount = (result.relatedConflicts ?? []).filter(
        (c: SchedulingConflict) => c.is_mandatory
      ).length;
      toast({
        type: mandatoryCount > 0 ? "info" : "success",
        title: "Schedule updated & revalidated",
        description: `Coverage: ${formatPct(result.coveragePct)}${
          mandatoryCount > 0 ? ` · ${mandatoryCount} conflict(s) detected on this date` : ""
        }`,
      });
      setEditModal(null);
      await loadRoster(month, year);
    } finally {
      setSavingCell(false);
    }
  }

  async function runImpactAnalysis() {
    if (!data?.roster || !impactEmpId || !impactDate) return;
    setImpactLoading(true);
    try {
      const res = await fetch(
        `/api/roster/backup-recommendations?rosterId=${data.roster.id}&employeeId=${impactEmpId}&date=${impactDate}`,
        { cache: "no-store" }
      );
      const result = await res.json();
      if (!res.ok) {
        toast({ type: "error", title: "Analysis failed", description: result.error });
        return;
      }
      setImpactResult(result);
    } finally {
      setImpactLoading(false);
    }
  }

  async function assignBackup(params: {
    backupEmployeeId: string;
    backupName: string;
    brandId: string;
    processId: string;
    date: string;
    replacedEmployeeId: string;
  }) {
    if (!data?.roster) return;
    const res = await fetch("/api/roster/cell", {
      method: "PATCH",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({
        roster_id: data.roster.id,
        work_date: params.date,
        employee_id: params.backupEmployeeId,
        brand_id: params.brandId,
        process_id: params.processId,
        status: "working",
        is_backup: true,
        replaced_employee_id: params.replacedEmployeeId,
        notes: `Backup replacement approved via Change Management`,
      }),
    });
    const result = await res.json();
    if (!res.ok) {
      toast({ type: "error", title: "Could not assign backup", description: result.error });
      return;
    }
    toast({
      type: "success",
      title: `Backup assigned: ${params.backupName}`,
      description: `Roster revalidated. New coverage: ${formatPct(result.coveragePct)}`,
    });
    await loadRoster(month, year);
    await runImpactAnalysis();
  }

  async function updateConflictStatus(id: string, status: "acknowledged" | "resolved" | "open") {
    const res = await fetch("/api/roster/conflicts", {
      method: "PATCH",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ id, status }),
    });
    if (res.ok) {
      toast({ type: "success", title: `Conflict marked ${status}` });
      await loadRoster(month, year);
    }
  }

  // Build quick lookup: `${empId}|${date}` -> RosterAssignment[]
  const cellLookup = React.useMemo(() => {
    const map = new Map<string, RosterAssignment[]>();
    if (!data) return map;
    for (const ra of data.assignments) {
      const k = `${ra.employee_id}|${ra.work_date}`;
      const list = map.get(k) ?? [];
      list.push(ra);
      map.set(k, list);
    }
    return map;
  }, [data]);

  const holidayDateSet = React.useMemo(() => {
    return new Set((data?.holidays ?? []).map((h) => h.holiday_date));
  }, [data]);

  const brandMap = React.useMemo(
    () => new Map((data?.brands ?? []).map((b) => [b.id, b])),
    [data]
  );
  const procMap = React.useMemo(
    () => new Map((data?.processes ?? []).map((p) => [p.id, p])),
    [data]
  );

  const visibleGridEmployees = React.useMemo(() => {
    if (!data) return [];
    if (view === "pod") return data.employees.filter((e) => e.pod_id === selectedPodId);
    if (view === "brand") {
      const empSet = new Set(
        data.assignments
          .filter((a) => a.brand_id === selectedBrandId && a.status === "working")
          .map((a) => a.employee_id)
      );
      return data.employees.filter((e) => empSet.has(e.id));
    }
    if (view === "process") {
      const empSet = new Set(
        data.assignments
          .filter((a) => a.process_id === selectedProcessId && a.status === "working")
          .map((a) => a.employee_id)
      );
      return data.employees.filter((e) => empSet.has(e.id));
    }
    return data.employees;
  }, [data, view, selectedPodId, selectedBrandId, selectedProcessId]);

  const filteredConflicts = React.useMemo(() => {
    if (!data) return [];
    if (conflictFilter === "mandatory") return data.conflicts.filter((c) => c.is_mandatory);
    if (conflictFilter === "preference") return data.conflicts.filter((c) => !c.is_mandatory);
    return data.conflicts;
  }, [data, conflictFilter]);

  const selectedEmployee = data?.employees.find((e) => e.id === selectedEmployeeId) ?? null;

  return (
    <AppShell>
      <PageHeader
        title="Smart Roster Engine"
        description="Deterministic monthly scheduling, multi-view calendars, conflict validation & backup replacement"
        actions={
          <>
            <div className="flex items-center gap-1.5">
              <Select
                value={month}
                onChange={(e) => setMonth(Number(e.target.value))}
                className="w-32 h-8 text-xs"
              >
                {MONTH_NAMES.map((m, i) => (
                  <option key={m} value={i + 1}>
                    {m}
                  </option>
                ))}
              </Select>
              <Select
                value={year}
                onChange={(e) => setYear(Number(e.target.value))}
                className="w-24 h-8 text-xs"
              >
                {[2026, 2027].map((y) => (
                  <option key={y} value={y}>
                    {y}
                  </option>
                ))}
              </Select>
            </div>
            {data?.roster && (
              <>
                <Button
                  variant="outline"
                  size="sm"
                  onClick={() => {
                    setBackupOpen(true);
                    setImpactResult(null);
                  }}
                >
                  <UserMinus className="h-3.5 w-3.5" /> Backup Planner
                </Button>
                <a href={`/api/reports?type=monthly_roster&format=xlsx&rosterId=${data.roster.id}`}>
                  <Button variant="outline" size="sm">
                    <Download className="h-3.5 w-3.5" /> Excel
                  </Button>
                </a>
                <Button variant="outline" size="sm" onClick={() => window.print()}>
                  <Printer className="h-3.5 w-3.5" /> Print
                </Button>
              </>
            )}
            {data?.canManage && (
              <Button size="sm" onClick={handleGenerate} disabled={generating}>
                {generating ? (
                  <Loader2 className="h-3.5 w-3.5 animate-spin" />
                ) : (
                  <Sparkles className="h-3.5 w-3.5" />
                )}
                {data?.roster ? "Regenerate" : "Generate Roster"}
              </Button>
            )}
          </>
        }
      />

      {loading ? (
        <div className="space-y-4">
          <Skeleton className="h-20 w-full rounded-xl" />
          <Skeleton className="h-96 w-full rounded-xl" />
        </div>
      ) : !data?.roster ? (
        <EmptyState
          icon={<Sparkles className="h-5 w-5" />}
          title={`No roster generated for ${MONTH_NAMES[month - 1]} ${year}`}
          description="Run the deterministic constraint-based scheduling engine to automatically build schedules, validate minimum brand/process coverage, and flag conflicts."
          action={
            data?.canManage ? (
              <Button onClick={handleGenerate} disabled={generating}>
                {generating ? <Loader2 className="h-4 w-4 animate-spin" /> : <Sparkles className="h-4 w-4" />}
                Generate {MONTH_NAMES[month - 1]} {year} Roster
              </Button>
            ) : undefined
          }
        />
      ) : (
        <div className="space-y-5">
          {/* Status summary strip */}
          <Card className="p-4">
            <div className="flex flex-wrap items-center justify-between gap-4">
              <div className="flex flex-wrap items-center gap-3">
                <div>
                  <p className="text-sm font-semibold">{data.roster.title}</p>
                  <p className="text-xs text-muted-foreground">
                    {data.dates.length} days · {data.employees.length} employee(s) ·{" "}
                    {data.holidays.length} holiday(s) this month
                  </p>
                </div>
                <Badge
                  variant={
                    data.roster.status === "published"
                      ? "success"
                      : data.roster.status === "in_review"
                        ? "info"
                        : "muted"
                  }
                >
                  {data.roster.status.replace("_", " ").toUpperCase()}
                </Badge>
                <Badge variant={data.roster.coverage_pct >= 98 ? "success" : "warning"}>
                  Coverage: {formatPct(data.roster.coverage_pct)}
                </Badge>
                <Badge
                  variant={
                    (data.severityCounts?.critical ?? 0) > 0
                      ? "danger"
                      : (data.severityCounts?.high ?? 0) > 0
                        ? "warning"
                        : "success"
                  }
                >
                  {data.conflicts.filter((c) => c.status === "open").length} Open Conflicts (
                  {data.severityCounts?.critical ?? 0} Critical)
                </Badge>
              </div>
              <div className="flex items-center gap-2 no-print">
                {user?.role === "pod_lead" && (
                  <Button variant="outline" size="sm" onClick={handlePodApprove}>
                    <CheckCircle2 className="h-3.5 w-3.5" /> Approve Pod Roster
                  </Button>
                )}
                {data.canManage && data.roster.status !== "published" && (
                  <Button variant="outline" size="sm" onClick={() => handlePublish(false)} disabled={publishing}>
                    <CheckCircle2 className="h-3.5 w-3.5" /> Publish Roster
                  </Button>
                )}
              </div>
            </div>
          </Card>

          {/* View switcher tabs */}
          <div className="flex flex-wrap items-center justify-between gap-3 no-print">
            <div className="flex flex-wrap gap-1 rounded-lg border border-border bg-card p-1">
              {(
                [
                  ["company", "Company-Wide"],
                  ["pod", "Pod-Wise"],
                  ["brand", "Brand-Wise"],
                  ["process", "Process-Wise"],
                  ["employee", "Employee-Wise"],
                  ["conflicts", `Conflicts (${data.conflicts.filter((c) => c.status === "open").length})`],
                ] as Array<[ViewTab, string]>
              )
                .filter(([key]) => (data.role === "employee" ? key === "employee" : true))
                .map(([key, label]) => (
                  <button
                    key={key}
                    onClick={() => setView(key)}
                    className={cn(
                      "rounded-md px-3 py-1.5 text-xs font-medium transition-colors",
                      view === key
                        ? "bg-primary text-primary-foreground shadow-sm"
                        : "text-muted-foreground hover:bg-accent hover:text-foreground"
                    )}
                  >
                    {label}
                  </button>
                ))}
            </div>

            {/* Contextual sub-filter */}
            <div className="flex items-center gap-2">
              {view === "pod" && (
                <Select value={selectedPodId} onChange={(e) => setSelectedPodId(e.target.value)} className="w-44 h-8 text-xs">
                  {data.pods.map((p) => (
                    <option key={p.id} value={p.id}>{p.name}</option>
                  ))}
                </Select>
              )}
              {view === "brand" && (
                <Select value={selectedBrandId} onChange={(e) => setSelectedBrandId(e.target.value)} className="w-52 h-8 text-xs">
                  {data.brands.map((b) => (
                    <option key={b.id} value={b.id}>{b.name} ({b.code})</option>
                  ))}
                </Select>
              )}
              {view === "process" && (
                <Select value={selectedProcessId} onChange={(e) => setSelectedProcessId(e.target.value)} className="w-56 h-8 text-xs">
                  {data.processes.map((p) => (
                    <option key={p.id} value={p.id}>{p.name} ({p.code})</option>
                  ))}
                </Select>
              )}
              {view === "employee" && data.role !== "employee" && (
                <Select value={selectedEmployeeId} onChange={(e) => setSelectedEmployeeId(e.target.value)} className="w-56 h-8 text-xs">
                  {data.employees.map((e) => (
                    <option key={e.id} value={e.id}>{e.employee_code} — {e.full_name}</option>
                  ))}
                </Select>
              )}
              {view === "conflicts" && (
                <Select
                  value={conflictFilter}
                  onChange={(e) => setConflictFilter(e.target.value as "all" | "mandatory" | "preference")}
                  className="w-44 h-8 text-xs"
                >
                  <option value="all">All Issues</option>
                  <option value="mandatory">Mandatory Only</option>
                  <option value="preference">Preference Overrides</option>
                </Select>
              )}
            </div>
          </div>

          {/* Legend */}
          {view !== "conflicts" && (
            <div className="flex flex-wrap items-center gap-3 text-[11px] text-muted-foreground">
              {["working", "weekly_off", "leave", "public_holiday", "comp_off", "unavailable"].map((s) => {
                const m = getShiftStatusMeta(s);
                return (
                  <span key={s} className="inline-flex items-center gap-1.5">
                    <span className={cn("inline-flex h-5 w-6 items-center justify-center rounded border text-[10px] font-semibold", m.bg, m.text, m.border)}>
                      {m.short}
                    </span>
                    {m.label}
                  </span>
                );
              })}
              {user?.role !== "employee" && (
                <span className="ml-auto italic">Click any cell to edit & revalidate</span>
              )}
            </div>
          )}

          {/* Brand coverage mini-bar when Brand view active */}
          {view === "brand" && selectedBrandId && (
            <div className="grid grid-cols-1 gap-3 sm:grid-cols-3">
              {data.brandCoverage
                .filter((bc) => bc.brandId === selectedBrandId)
                .map((bc) => (
                  <React.Fragment key={bc.brandId}>
                    <Card className="p-3.5">
                      <p className="text-[11px] text-muted-foreground">Staffing Model</p>
                      <p className="mt-1 text-sm font-semibold">
                        {bc.staffingModel === "single_resource" ? "Single-Resource Brand" : "Multi-Resource Brand"}
                      </p>
                    </Card>
                    <Card className="p-3.5">
                      <p className="text-[11px] text-muted-foreground">Required vs Covered Slots</p>
                      <p className="mt-1 text-sm font-semibold">{bc.coveredSlots} / {bc.requiredSlots} ({formatPct(bc.coveragePct)})</p>
                    </Card>
                    <Card className="p-3.5">
                      <p className="text-[11px] text-muted-foreground">Days with Coverage Gaps</p>
                      <p className={cn("mt-1 text-sm font-semibold", bc.gapDays > 0 ? "text-rose-600 dark:text-rose-400" : "text-emerald-600 dark:text-emerald-400")}>
                        {bc.gapDays} day(s)
                      </p>
                    </Card>
                  </React.Fragment>
                ))}
            </div>
          )}

          {/* Matrix views: Company / Pod / Brand / Process */}
          {["company", "pod", "brand", "process"].includes(view) && (
            <Card className="overflow-hidden">
              <div className="overflow-x-auto">
                <table className="w-full border-collapse text-xs">
                  <thead>
                    <tr className="border-b border-border bg-muted/50">
                      <th className="sticky left-0 z-10 min-w-[210px] border-r border-border bg-muted/95 px-3 py-2.5 text-left font-semibold backdrop-blur">
                        Employee ({visibleGridEmployees.length})
                      </th>
                      {data.dates.map((d) => {
                        const dow = getDayOfWeek(d);
                        const isSun = dow === 0;
                        const isHol = holidayDateSet.has(d);
                        return (
                          <th
                            key={d}
                            className={cn(
                              "min-w-[34px] border-r border-border/60 px-1 py-2 text-center font-medium",
                              isHol
                                ? "bg-violet-500/15 text-violet-700 dark:text-violet-300"
                                : isSun
                                  ? "bg-muted text-muted-foreground"
                                  : ""
                            )}
                            title={isHol ? data.holidays.find((h) => h.holiday_date === d)?.name : d}
                          >
                            <div className="text-[10px] leading-none opacity-80">{SHORT_DAY_NAMES[dow][0]}</div>
                            <div className="mt-0.5 text-[11px] font-semibold">{getDayNumber(d)}</div>
                          </th>
                        );
                      })}
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-border">
                    {visibleGridEmployees.length === 0 ? (
                      <tr>
                        <td colSpan={data.dates.length + 1} className="p-8 text-center text-muted-foreground">
                          No employees scheduled for the selected filter.
                        </td>
                      </tr>
                    ) : (
                      visibleGridEmployees.map((emp) => (
                        <tr key={emp.id} className="hover:bg-accent/30">
                          <td className="sticky left-0 z-10 border-r border-border bg-card px-3 py-2">
                            <p className="font-semibold leading-tight">{emp.full_name}</p>
                            <p className="text-[10px] text-muted-foreground">
                              {emp.employee_code} · Off: {SHORT_DAY_NAMES[emp.preferred_weekly_off_day]}
                            </p>
                          </td>
                          {data.dates.map((d) => {
                            const entries = cellLookup.get(`${emp.id}|${d}`) ?? [];
                            const first = entries[0];
                            const hasWorking = entries.some((e) => e.status === "working");
                            const statusKey = hasWorking ? "working" : first?.status ?? "weekly_off";
                            const meta = getShiftStatusMeta(statusKey);
                            const isOverride = entries.some((e) => e.is_override || e.is_backup);
                            const tipLines = entries.map((e) => {
                              const b = e.brand_id ? brandMap.get(e.brand_id)?.code : "";
                              const p = e.process_id ? procMap.get(e.process_id)?.code : "";
                              return `${meta.label}${b ? ` · ${b}` : ""}${p ? `/${p}` : ""}${e.notes ? ` — ${e.notes}` : ""}`;
                            });
                            return (
                              <td
                                key={d}
                                className="border-r border-border/50 p-0.5 text-center"
                              >
                                <button
                                  type="button"
                                  disabled={user?.role === "employee"}
                                  onClick={() => openCellModal(emp, d, entries)}
                                  title={`${emp.full_name} (${d})\n${tipLines.join("\n") || "Unassigned"}`}
                                  className={cn(
                                    "relative flex h-7 w-full items-center justify-center rounded border text-[10px] font-semibold transition-transform hover:scale-105 disabled:cursor-default disabled:hover:scale-100",
                                    meta.bg,
                                    meta.text,
                                    meta.border,
                                    isOverride && "ring-1 ring-primary/60"
                                  )}
                                >
                                  {meta.short}
                                  {entries.some((e) => e.is_backup) && (
                                    <span className="absolute right-0.5 top-0.5 h-1.5 w-1.5 rounded-full bg-primary" />
                                  )}
                                </button>
                              </td>
                            );
                          })}
                        </tr>
                      ))
                    )}
                  </tbody>
                </table>
              </div>
            </Card>
          )}

          {/* Employee-wise Calendar View */}
          {view === "employee" && selectedEmployee && (
            <Card>
              <CardHeader
                title={`${selectedEmployee.full_name} (${selectedEmployee.employee_code})`}
                description={`Preferred weekly off: ${SHORT_DAY_NAMES[selectedEmployee.preferred_weekly_off_day]} · Leave balance: ${selectedEmployee.leave_balance}d · Comp-off: ${selectedEmployee.comp_off_balance}d`}
              />
              <div className="p-4">
                <div className="grid grid-cols-7 gap-2 mb-2 text-center text-[11px] font-semibold text-muted-foreground">
                  {SHORT_DAY_NAMES.map((dn) => (
                    <div key={dn}>{dn}</div>
                  ))}
                </div>
                <div className="grid grid-cols-7 gap-2">
                  {/* Leading blank spacers for month start */}
                  {Array.from({ length: getDayOfWeek(data.dates[0]) }).map((_, i) => (
                    <div key={`blank-${i}`} className="h-24 rounded-lg bg-muted/20" />
                  ))}
                  {data.dates.map((d) => {
                    const entries = cellLookup.get(`${selectedEmployee.id}|${d}`) ?? [];
                    const hasWorking = entries.some((e) => e.status === "working");
                    const meta = getShiftStatusMeta(hasWorking ? "working" : entries[0]?.status ?? "weekly_off");
                    const hol = data.holidays.find((h) => h.holiday_date === d);
                    return (
                      <button
                        key={d}
                        type="button"
                        disabled={user?.role === "employee"}
                        onClick={() => openCellModal(selectedEmployee, d, entries)}
                        className={cn(
                          "flex h-24 flex-col justify-between rounded-lg border p-2 text-left transition-colors hover:border-primary/50",
                          meta.bg,
                          meta.border
                        )}
                      >
                        <div className="flex items-center justify-between">
                          <span className="text-xs font-semibold text-foreground">{getDayNumber(d)}</span>
                          <span className={cn("text-[10px] font-bold", meta.text)}>{meta.short}</span>
                        </div>
                        <div className="space-y-0.5 overflow-hidden">
                          {hol && (
                            <p className="truncate text-[10px] font-medium text-violet-700 dark:text-violet-300">
                              {hol.name}
                            </p>
                          )}
                          {entries
                            .filter((e) => e.status === "working")
                            .slice(0, 2)
                            .map((e) => (
                              <p key={e.id} className="truncate text-[10px] font-medium text-foreground">
                                {e.brand_id ? brandMap.get(e.brand_id)?.code : ""} ·{" "}
                                {e.process_id ? procMap.get(e.process_id)?.code : ""}
                              </p>
                            ))}
                          {!hasWorking && entries[0]?.notes && (
                            <p className="truncate text-[10px] text-muted-foreground">{entries[0].notes}</p>
                          )}
                        </div>
                      </button>
                    );
                  })}
                </div>
              </div>
            </Card>
          )}

          {/* Conflicts & Validation View */}
          {view === "conflicts" && (
            <Card className="overflow-hidden">
              <CardHeader
                title="Scheduling Conflicts & Constraint Audit"
                description="Mandatory client coverage violations are clearly separated from employee preference overrides."
              />
              {filteredConflicts.length === 0 ? (
                <div className="p-10 text-center">
                  <CheckCircle2 className="mx-auto mb-2 h-6 w-6 text-emerald-500" />
                  <p className="text-sm font-medium">No conflicts matching this filter.</p>
                </div>
              ) : (
                <div className="overflow-x-auto">
                  <table className="w-full text-left text-xs">
                    <thead className="border-b border-border bg-muted/40 text-[11px] uppercase tracking-wider text-muted-foreground">
                      <tr>
                        <th className="px-4 py-3">Code / Date</th>
                        <th className="px-4 py-3">Severity</th>
                        <th className="px-4 py-3">Type</th>
                        <th className="px-4 py-3">Brand / Process</th>
                        <th className="px-4 py-3">Description & Suggested Resolution</th>
                        <th className="px-4 py-3">Status</th>
                        {data.canManage && <th className="px-4 py-3 text-right">Actions</th>}
                      </tr>
                    </thead>
                    <tbody className="divide-y divide-border">
                      {filteredConflicts.slice(0, 120).map((c) => (
                        <tr key={c.id} className="hover:bg-accent/30">
                          <td className="px-4 py-3 whitespace-nowrap">
                            <p className="font-semibold">{c.conflict_code}</p>
                            <p className="text-[11px] text-muted-foreground">{c.conflict_date}</p>
                          </td>
                          <td className="px-4 py-3 whitespace-nowrap">
                            <Badge
                              variant={
                                c.severity === "critical"
                                  ? "danger"
                                  : c.severity === "high"
                                    ? "warning"
                                    : "info"
                              }
                            >
                              {c.severity}
                            </Badge>
                          </td>
                          <td className="px-4 py-3 whitespace-nowrap">
                            <Badge variant={c.is_mandatory ? "danger" : "muted"}>
                              {c.is_mandatory ? "Mandatory" : "Preference"}
                            </Badge>
                          </td>
                          <td className="px-4 py-3 whitespace-nowrap">
                            <p className="font-medium">{c.brand_name}</p>
                            <p className="text-[11px] text-muted-foreground">{c.process_code || c.employee_name}</p>
                          </td>
                          <td className="px-4 py-3 max-w-md">
                            <p className="font-medium text-foreground">{c.description}</p>
                            <p className="mt-1 text-[11px] text-muted-foreground">
                              <strong>Suggested:</strong> {c.suggested_resolution}
                            </p>
                          </td>
                          <td className="px-4 py-3 whitespace-nowrap">
                            <Badge variant={c.status === "resolved" ? "success" : "muted"}>
                              {c.status}
                            </Badge>
                          </td>
                          {data.canManage && (
                            <td className="px-4 py-3 text-right whitespace-nowrap">
                              <div className="flex justify-end gap-1.5">
                                {c.employee_id && c.status === "open" && (
                                  <Button
                                    variant="outline"
                                    size="sm"
                                    onClick={() => {
                                      setImpactEmpId(c.employee_id!);
                                      setImpactDate(c.conflict_date);
                                      setBackupOpen(true);
                                      setImpactResult(null);
                                    }}
                                  >
                                    Backup
                                  </Button>
                                )}
                                {c.status !== "resolved" ? (
                                  <Button
                                    variant="ghost"
                                    size="sm"
                                    onClick={() => updateConflictStatus(c.id, "resolved")}
                                  >
                                    Resolve
                                  </Button>
                                ) : (
                                  <Button
                                    variant="ghost"
                                    size="sm"
                                    onClick={() => updateConflictStatus(c.id, "open")}
                                  >
                                    Reopen
                                  </Button>
                                )}
                              </div>
                            </td>
                          )}
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>
              )}
            </Card>
          )}
        </div>
      )}

      {/* Cell Edit Modal */}
      <Modal
        open={Boolean(editModal)}
        onClose={() => setEditModal(null)}
        title={editModal ? `Edit Shift — ${editModal.employee.full_name}` : "Edit Shift"}
        description={editModal ? `Date: ${editModal.date} · Every change is validated against rules, leaves, and coverage.` : undefined}
      >
        <form onSubmit={saveCellEdit} className="space-y-4">
          <div>
            <Label>Shift Status</Label>
            <Select value={editStatus} onChange={(e) => setEditStatus(e.target.value as ShiftStatus)}>
              <option value="working">Working</option>
              <option value="weekly_off">Weekly Off</option>
              <option value="leave">Leave</option>
              <option value="public_holiday">Public Holiday</option>
              <option value="comp_off">Comp-Off</option>
              <option value="unavailable">Unavailable</option>
            </Select>
          </div>
          {editStatus === "working" && (
            <div className="grid grid-cols-1 gap-3 sm:grid-cols-3">
              <div>
                <Label>Brand</Label>
                <Select value={editBrandId} onChange={(e) => setEditBrandId(e.target.value)}>
                  {data?.brands.map((b) => (
                    <option key={b.id} value={b.id}>{b.name}</option>
                  ))}
                </Select>
              </div>
              <div>
                <Label>Process</Label>
                <Select value={editProcessId} onChange={(e) => setEditProcessId(e.target.value)}>
                  {data?.processes.map((p) => (
                    <option key={p.id} value={p.id}>{p.name}</option>
                  ))}
                </Select>
              </div>
              <div>
                <Label>Shift Slot</Label>
                <Select value={editSlot} onChange={(e) => setEditSlot(e.target.value as RosterAssignment["shift_slot"])}>
                  <option value="morning">Morning</option>
                  <option value="general">General</option>
                  <option value="afternoon">Afternoon</option>
                  <option value="evening">Evening</option>
                </Select>
              </div>
            </div>
          )}
          <div>
            <Label>Notes / Justification</Label>
            <Input
              value={editNotes}
              onChange={(e) => setEditNotes(e.target.value)}
              placeholder="Optional reason for manual override"
            />
          </div>
          <div className="flex justify-end gap-2 pt-2">
            <Button type="button" variant="outline" onClick={() => setEditModal(null)}>
              Cancel
            </Button>
            <Button type="submit" disabled={savingCell}>
              {savingCell && <Loader2 className="h-3.5 w-3.5 animate-spin" />}
              Save & Revalidate
            </Button>
          </div>
        </form>
      </Modal>

      {/* Change Management & Backup Recommender Modal */}
      <Modal
        open={backupOpen}
        onClose={() => setBackupOpen(false)}
        title="Change Management & Backup Recommender"
        description="Simulate or handle an employee becoming unavailable, inspect brand/process gaps, and approve ranked replacements without overriding mandatory constraints."
        size="xl"
      >
        <div className="space-y-4">
          <div className="grid grid-cols-1 gap-3 sm:grid-cols-3">
            <div className="sm:col-span-1">
              <Label>Affected Employee</Label>
              <Select value={impactEmpId} onChange={(e) => setImpactEmpId(e.target.value)}>
                {data?.employees.map((e) => (
                  <option key={e.id} value={e.id}>
                    {e.employee_code} — {e.full_name}
                  </option>
                ))}
              </Select>
            </div>
            <div>
              <Label>Date</Label>
              <Input type="date" value={impactDate} onChange={(e) => setImpactDate(e.target.value)} />
            </div>
            <div className="flex items-end">
              <Button className="w-full" onClick={runImpactAnalysis} disabled={impactLoading}>
                {impactLoading ? (
                  <Loader2 className="h-4 w-4 animate-spin" />
                ) : (
                  <RefreshCw className="h-4 w-4" />
                )}
                Analyze Impact
              </Button>
            </div>
          </div>

          {impactResult && (
            <div className="space-y-4 border-t border-border pt-4">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <p className="text-sm font-semibold">
                  Impact for {impactResult.employeeName} on {impactResult.date}
                </p>
                <Badge variant={impactResult.totalGapsCreated > 0 ? "danger" : "success"}>
                  {impactResult.totalGapsCreated} coverage gap(s) detected
                </Badge>
              </div>

              {impactResult.affectedSlots.length === 0 ? (
                <p className="text-xs text-muted-foreground">
                  This employee has no required brand/process shifts operating on {impactResult.date}.
                </p>
              ) : (
                impactResult.affectedSlots.map((slot) => (
                  <Card key={`${slot.brandId}-${slot.processId}`} className="overflow-hidden">
                    <div className="flex flex-wrap items-center justify-between gap-2 border-b border-border bg-muted/40 px-4 py-2.5">
                      <div>
                        <span className="text-xs font-semibold">
                          {slot.brandName} ({slot.processCode})
                        </span>
                        <span className="ml-2 text-[11px] text-muted-foreground">
                          {slot.staffingModel === "single_resource" ? "Single-resource" : "Multi-resource"}
                        </span>
                      </div>
                      <Badge variant={slot.createsGap ? "danger" : "success"}>
                        After removal: {slot.afterRemovalWorking}/{slot.required} staff
                        {slot.createsGap ? " — GAP" : " — Covered"}
                      </Badge>
                    </div>
                    <div className="divide-y divide-border">
                      {slot.recommendations.length === 0 ? (
                        <p className="p-4 text-xs text-muted-foreground">No backup candidates found.</p>
                      ) : (
                        slot.recommendations.map((rec) => (
                          <div key={rec.employee_id} className="flex flex-wrap items-center justify-between gap-3 px-4 py-3">
                            <div className="space-y-1">
                              <div className="flex items-center gap-2">
                                <span className="text-xs font-semibold">{rec.full_name}</span>
                                <Badge variant={rec.score >= 70 ? "success" : rec.score >= 45 ? "info" : "muted"}>
                                  Score {rec.score}/100
                                </Badge>
                                <span className="text-[11px] text-muted-foreground">{rec.pod_name}</span>
                              </div>
                              <p className="text-[11px] text-muted-foreground">
                                {rec.reasons.join(" · ")}
                              </p>
                              {rec.conflicts_if_assigned.length > 0 && (
                                <p className="flex items-center gap-1 text-[11px] text-amber-600 dark:text-amber-400">
                                  <AlertTriangle className="h-3 w-3" />
                                  {rec.conflicts_if_assigned.join(" · ")}
                                </p>
                              )}
                            </div>
                            {data?.canManage && rec.is_available_on_date && (
                              <Button
                                size="sm"
                                variant={slot.createsGap ? "primary" : "outline"}
                                onClick={() =>
                                  assignBackup({
                                    backupEmployeeId: rec.employee_id,
                                    backupName: rec.full_name,
                                    brandId: slot.brandId,
                                    processId: slot.processId,
                                    date: impactResult.date,
                                    replacedEmployeeId: impactResult.employeeId,
                                  })
                                }
                              >
                                Approve Backup
                              </Button>
                            )}
                          </div>
                        ))
                      )}
                    </div>
                  </Card>
                ))
              )}
            </div>
          )}
        </div>
      </Modal>
    </AppShell>
  );
}
