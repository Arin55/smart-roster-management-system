"use client";

import * as React from "react";
import { Building2, Loader2, Pencil, Plus, SlidersHorizontal, Trash2 } from "lucide-react";
import { AppShell } from "@/components/layout/app-shell";
import {
  Badge,
  Button,
  Card,
  EmptyState,
  Input,
  Label,
  Modal,
  PageHeader,
  Select,
  Skeleton,
} from "@/components/ui/primitives";
import { useToast } from "@/components/providers/app-providers";
import { formatPct, getCalendarModeLabel } from "@/lib/utils/cn";
import type { Brand, CalendarMode, OperatingRule, Pod, Process } from "@/types/domain";

interface EnrichedBrand extends Brand {
  pod_name: string;
  assigned_employees: Array<{ id: string; full_name: string; employee_code: string; is_primary: boolean }>;
  operating_rules: Array<OperatingRule & { process_name: string; process_code: string }>;
  coverage_pct: number;
  gap_days: number;
}

export default function BrandsPage() {
  const { toast } = useToast();
  const [brands, setBrands] = React.useState<EnrichedBrand[]>([]);
  const [pods, setPods] = React.useState<Pod[]>([]);
  const [processes, setProcesses] = React.useState<Process[]>([]);
  const [canManage, setCanManage] = React.useState(false);
  const [loading, setLoading] = React.useState(true);

  const [modalOpen, setModalOpen] = React.useState(false);
  const [editing, setEditing] = React.useState<EnrichedBrand | null>(null);
  const [saving, setSaving] = React.useState(false);
  const [form, setForm] = React.useState({
    name: "",
    code: "",
    category: "",
    staffing_model: "single_resource" as Brand["staffing_model"],
    default_calendar_mode: "daily_excl_holidays" as CalendarMode,
    min_daily_staffing: 1,
    pod_id: "",
    description: "",
  });

  // Operating Rule Modal
  const [ruleBrand, setRuleBrand] = React.useState<EnrichedBrand | null>(null);
  const [ruleForm, setRuleForm] = React.useState({
    process_id: "",
    calendar_mode: "365_days" as CalendarMode,
    min_staffing: 1,
    sunday_min_staffing: "" as string | number,
    holiday_min_staffing: "" as string | number,
    notes: "",
  });

  const loadAll = React.useCallback(async () => {
    setLoading(true);
    try {
      const [bRes, pRes, prRes] = await Promise.all([
        fetch("/api/brands", { cache: "no-store" }),
        fetch("/api/pods", { cache: "no-store" }),
        fetch("/api/processes", { cache: "no-store" }),
      ]);
      const bd = await bRes.json();
      setBrands(bd.brands ?? []);
      setCanManage(Boolean(bd.canManage));
      setPods((await pRes.json()).pods ?? []);
      const procs = (await prRes.json()).processes ?? [];
      setProcesses(procs);
      if (procs.length > 0 && !ruleForm.process_id) {
        setRuleForm((f) => ({ ...f, process_id: procs[0].id }));
      }
    } finally {
      setLoading(false);
    }
  }, [ruleForm.process_id]);

  React.useEffect(() => {
    loadAll();
  }, [loadAll]);

  async function handleSaveBrand(e: React.FormEvent) {
    e.preventDefault();
    setSaving(true);
    try {
      const res = await fetch(editing ? `/api/brands/${editing.id}` : "/api/brands", {
        method: editing ? "PATCH" : "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          ...form,
          min_daily_staffing: Number(form.min_daily_staffing),
          pod_id: form.pod_id || null,
        }),
      });
      const data = await res.json();
      if (!res.ok) {
        toast({ type: "error", title: "Save failed", description: data.error });
        return;
      }
      toast({ type: "success", title: editing ? "Brand updated" : "Brand created" });
      setModalOpen(false);
      loadAll();
    } finally {
      setSaving(false);
    }
  }

  async function handleDelete(b: EnrichedBrand) {
    if (!window.confirm(`Delete brand ${b.name}?`)) return;
    const res = await fetch(`/api/brands/${b.id}`, { method: "DELETE" });
    if (res.ok) {
      toast({ type: "success", title: "Brand deleted" });
      loadAll();
    }
  }

  async function handleSaveRule(e: React.FormEvent) {
    e.preventDefault();
    if (!ruleBrand) return;
    const res = await fetch("/api/operating-rules", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({
        brand_id: ruleBrand.id,
        process_id: ruleForm.process_id,
        calendar_mode: ruleForm.calendar_mode,
        min_staffing: Number(ruleForm.min_staffing),
        sunday_min_staffing:
          ruleForm.sunday_min_staffing === "" ? null : Number(ruleForm.sunday_min_staffing),
        holiday_min_staffing:
          ruleForm.holiday_min_staffing === "" ? null : Number(ruleForm.holiday_min_staffing),
        notes: ruleForm.notes || null,
      }),
    });
    const data = await res.json();
    if (!res.ok) {
      toast({ type: "error", title: "Rule save failed", description: data.error });
      return;
    }
    toast({
      type: "success",
      title: "Operating rule saved & roster revalidated",
      description: `${ruleBrand.name} updated.`,
    });
    setRuleBrand(null);
    loadAll();
  }

  return (
    <AppShell>
      <PageHeader
        title="Brands & Operating Rules"
        description="Manage single-resource (~80%) and multi-resource brands with per-process calendars and minimum staffing SLAs"
        actions={
          canManage && (
            <Button
              size="sm"
              onClick={() => {
                setEditing(null);
                setForm({
                  name: "",
                  code: "",
                  category: "",
                  staffing_model: "single_resource",
                  default_calendar_mode: "daily_excl_holidays",
                  min_daily_staffing: 1,
                  pod_id: pods[0]?.id ?? "",
                  description: "",
                });
                setModalOpen(true);
              }}
            >
              <Plus className="h-4 w-4" /> Add Brand
            </Button>
          )
        }
      />

      {loading ? (
        <div className="grid grid-cols-1 gap-4 md:grid-cols-2 lg:grid-cols-3">
          {Array.from({ length: 6 }).map((_, i) => (
            <Skeleton key={i} className="h-52 rounded-xl" />
          ))}
        </div>
      ) : brands.length === 0 ? (
        <EmptyState icon={<Building2 className="h-5 w-5" />} title="No brands configured" description="Create your first client brand." />
      ) : (
        <div className="grid grid-cols-1 gap-4 md:grid-cols-2 xl:grid-cols-3">
          {brands.map((brand) => (
            <Card key={brand.id} className="flex flex-col p-5">
              <div className="flex items-start justify-between gap-2">
                <div>
                  <div className="flex items-center gap-2">
                    <h3 className="text-sm font-semibold">{brand.name}</h3>
                    <Badge variant="muted">{brand.code}</Badge>
                  </div>
                  <p className="mt-0.5 text-[11px] text-muted-foreground">
                    {brand.pod_name} · {brand.category || "D2C Brand"}
                  </p>
                </div>
                <Badge variant={brand.staffing_model === "multi_resource" ? "violet" : "info"}>
                  {brand.staffing_model === "multi_resource" ? "Multi-Resource" : "Single-Resource"}
                </Badge>
              </div>

              <div className="mt-3 flex items-center justify-between rounded-lg border border-border bg-muted/30 px-3 py-2 text-xs">
                <span className="text-muted-foreground">Coverage</span>
                <span className={brand.gap_days > 0 ? "font-semibold text-rose-600 dark:text-rose-400" : "font-semibold text-emerald-600 dark:text-emerald-400"}>
                  {formatPct(brand.coverage_pct)}
                  {brand.gap_days > 0 ? ` (${brand.gap_days} gap d)` : ""}
                </span>
              </div>

              <div className="mt-3 space-y-1.5">
                <p className="text-[11px] font-medium text-muted-foreground">Process Operating Rules</p>
                {brand.operating_rules.length === 0 ? (
                  <p className="text-[11px] text-muted-foreground">No rules configured yet.</p>
                ) : (
                  brand.operating_rules.map((r) => (
                    <div key={r.id} className="flex items-center justify-between rounded border border-border/70 px-2.5 py-1.5 text-[11px]">
                      <div>
                        <span className="font-semibold">{r.process_code}</span>
                        <span className="ml-1.5 text-muted-foreground">{getCalendarModeLabel(r.calendar_mode)}</span>
                      </div>
                      <Badge variant="muted">Min {r.min_staffing}</Badge>
                    </div>
                  ))
                )}
              </div>

              <div className="mt-3">
                <p className="text-[11px] font-medium text-muted-foreground">
                  Assigned Employees ({brand.assigned_employees.length})
                </p>
                <div className="mt-1 flex flex-wrap gap-1">
                  {brand.assigned_employees.map((e) => (
                    <Badge key={e.id} variant={e.is_primary ? "default" : "muted"}>
                      {e.full_name.split(" ")[0]}{!e.is_primary ? " (B)" : ""}
                    </Badge>
                  ))}
                </div>
              </div>

              {canManage && (
                <div className="mt-auto flex items-center justify-between gap-2 border-t border-border pt-3 mt-4">
                  <Button
                    variant="outline"
                    size="sm"
                    onClick={() => {
                      setRuleBrand(brand);
                      setRuleForm({
                        process_id: processes[0]?.id ?? "",
                        calendar_mode: brand.default_calendar_mode,
                        min_staffing: brand.min_daily_staffing,
                        sunday_min_staffing: "",
                        holiday_min_staffing: "",
                        notes: "",
                      });
                    }}
                  >
                    <SlidersHorizontal className="h-3.5 w-3.5" /> Configure Rule
                  </Button>
                  <div className="flex gap-1">
                    <Button
                      variant="ghost"
                      size="icon"
                      onClick={() => {
                        setEditing(brand);
                        setForm({
                          name: brand.name,
                          code: brand.code,
                          category: brand.category ?? "",
                          staffing_model: brand.staffing_model,
                          default_calendar_mode: brand.default_calendar_mode,
                          min_daily_staffing: brand.min_daily_staffing,
                          pod_id: brand.pod_id ?? "",
                          description: brand.description ?? "",
                        });
                        setModalOpen(true);
                      }}
                    >
                      <Pencil className="h-3.5 w-3.5" />
                    </Button>
                    <Button variant="ghost" size="icon" onClick={() => handleDelete(brand)}>
                      <Trash2 className="h-3.5 w-3.5 text-rose-500" />
                    </Button>
                  </div>
                </div>
              )}
            </Card>
          ))}
        </div>
      )}

      {/* Brand Create/Edit Modal */}
      <Modal
        open={modalOpen}
        onClose={() => setModalOpen(false)}
        title={editing ? `Edit ${editing.name}` : "Create Brand"}
      >
        <form onSubmit={handleSaveBrand} className="space-y-4">
          <div className="grid grid-cols-2 gap-3">
            <div>
              <Label>Brand Name</Label>
              <Input value={form.name} onChange={(e) => setForm({ ...form, name: e.target.value })} required />
            </div>
            <div>
              <Label>Code</Label>
              <Input value={form.code} onChange={(e) => setForm({ ...form, code: e.target.value.toUpperCase() })} maxLength={12} required />
            </div>
            <div>
              <Label>Category</Label>
              <Input value={form.category} onChange={(e) => setForm({ ...form, category: e.target.value })} placeholder="Skincare, Apparel..." />
            </div>
            <div>
              <Label>Pod</Label>
              <Select value={form.pod_id} onChange={(e) => setForm({ ...form, pod_id: e.target.value })}>
                <option value="">Unassigned</option>
                {pods.map((p) => (
                  <option key={p.id} value={p.id}>{p.name}</option>
                ))}
              </Select>
            </div>
            <div>
              <Label>Staffing Model</Label>
              <Select value={form.staffing_model} onChange={(e) => setForm({ ...form, staffing_model: e.target.value as Brand["staffing_model"] })}>
                <option value="single_resource">Single-Resource</option>
                <option value="multi_resource">Multi-Resource</option>
              </Select>
            </div>
            <div>
              <Label>Default Min Daily Staffing</Label>
              <Input type="number" min={1} max={50} value={form.min_daily_staffing} onChange={(e) => setForm({ ...form, min_daily_staffing: Number(e.target.value) })} />
            </div>
          </div>
          <div>
            <Label>Default Calendar Mode</Label>
            <Select value={form.default_calendar_mode} onChange={(e) => setForm({ ...form, default_calendar_mode: e.target.value as CalendarMode })}>
              <option value="365_days">365-Day Operations (incl. Sundays & holidays)</option>
              <option value="daily_excl_holidays">Daily (excl. public holidays)</option>
              <option value="excl_sunday_holidays">Mon–Sat (Sundays & public holidays off)</option>
            </Select>
          </div>
          <div className="flex justify-end gap-2 pt-2">
            <Button type="button" variant="outline" onClick={() => setModalOpen(false)}>Cancel</Button>
            <Button type="submit" disabled={saving}>
              {saving && <Loader2 className="h-3.5 w-3.5 animate-spin" />}
              Save Brand
            </Button>
          </div>
        </form>
      </Modal>

      {/* Operating Rule Config Modal */}
      <Modal
        open={Boolean(ruleBrand)}
        onClose={() => setRuleBrand(null)}
        title={ruleBrand ? `Operating Rule — ${ruleBrand.name}` : "Operating Rule"}
        description="Configure process-specific calendar rules & minimum staffing. Saving automatically revalidates active rosters."
      >
        <form onSubmit={handleSaveRule} className="space-y-4">
          <div className="grid grid-cols-2 gap-3">
            <div>
              <Label>Process</Label>
              <Select value={ruleForm.process_id} onChange={(e) => setRuleForm({ ...ruleForm, process_id: e.target.value })}>
                {processes.map((p) => (
                  <option key={p.id} value={p.id}>{p.name} ({p.code})</option>
                ))}
              </Select>
            </div>
            <div>
              <Label>Min Daily Staffing</Label>
              <Input type="number" min={0} max={50} value={ruleForm.min_staffing} onChange={(e) => setRuleForm({ ...ruleForm, min_staffing: Number(e.target.value) })} />
            </div>
          </div>
          <div>
            <Label>Operational Calendar</Label>
            <Select value={ruleForm.calendar_mode} onChange={(e) => setRuleForm({ ...ruleForm, calendar_mode: e.target.value as CalendarMode })}>
              <option value="365_days">365-Day Operations (incl. Sundays & public holidays)</option>
              <option value="daily_excl_holidays">Daily Operations (excl. public holidays)</option>
              <option value="excl_sunday_holidays">Mon–Sat (Sundays & public holidays off)</option>
            </Select>
          </div>
          <div className="grid grid-cols-2 gap-3">
            <div>
              <Label>Sunday Min Override (optional)</Label>
              <Input
                type="number"
                min={0}
                value={ruleForm.sunday_min_staffing}
                onChange={(e) => setRuleForm({ ...ruleForm, sunday_min_staffing: e.target.value })}
                placeholder="Same as base"
              />
            </div>
            <div>
              <Label>Holiday Min Override (optional)</Label>
              <Input
                type="number"
                min={0}
                value={ruleForm.holiday_min_staffing}
                onChange={(e) => setRuleForm({ ...ruleForm, holiday_min_staffing: e.target.value })}
                placeholder="Same as base"
              />
            </div>
          </div>
          <div className="flex justify-end gap-2 pt-2">
            <Button type="button" variant="outline" onClick={() => setRuleBrand(null)}>Cancel</Button>
            <Button type="submit">Save Rule & Revalidate</Button>
          </div>
        </form>
      </Modal>
    </AppShell>
  );
}
