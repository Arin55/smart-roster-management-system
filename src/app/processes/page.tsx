"use client";

import * as React from "react";
import { Plus, Trash2, Workflow } from "lucide-react";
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
import { getCalendarModeLabel } from "@/lib/utils/cn";
import type { CalendarMode, Process } from "@/types/domain";

interface EnrichedProcess extends Process {
  assigned_employee_count: number;
  brand_count: number;
}

export default function ProcessesPage() {
  const { toast } = useToast();
  const [processes, setProcesses] = React.useState<EnrichedProcess[]>([]);
  const [canManage, setCanManage] = React.useState(false);
  const [loading, setLoading] = React.useState(true);
  const [modalOpen, setModalOpen] = React.useState(false);
  const [form, setForm] = React.useState({
    name: "",
    code: "",
    description: "",
    default_calendar_mode: "daily_excl_holidays" as CalendarMode,
    default_min_staffing: 1,
  });

  const load = React.useCallback(async () => {
    setLoading(true);
    try {
      const res = await fetch("/api/processes", { cache: "no-store" });
      const data = await res.json();
      setProcesses(data.processes ?? []);
      setCanManage(Boolean(data.canManage));
    } finally {
      setLoading(false);
    }
  }, []);

  React.useEffect(() => {
    load();
  }, [load]);

  async function handleCreate(e: React.FormEvent) {
    e.preventDefault();
    const res = await fetch("/api/processes", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({
        ...form,
        default_min_staffing: Number(form.default_min_staffing),
      }),
    });
    const data = await res.json();
    if (!res.ok) {
      toast({ type: "error", title: "Failed", description: data.error });
      return;
    }
    toast({ type: "success", title: "Custom process created" });
    setModalOpen(false);
    setForm({ name: "", code: "", description: "", default_calendar_mode: "daily_excl_holidays", default_min_staffing: 1 });
    load();
  }

  async function handleDelete(p: EnrichedProcess) {
    if (!window.confirm(`Delete process ${p.name}?`)) return;
    const res = await fetch(`/api/processes/${p.id}`, { method: "DELETE" });
    if (res.ok) {
      toast({ type: "success", title: "Process deleted" });
      load();
    }
  }

  return (
    <AppShell>
      <PageHeader
        title="Operational Processes"
        description="Configure Customer Support (CS), ACC, Retention, NDR, and custom client-specific processes"
        actions={
          canManage && (
            <Button size="sm" onClick={() => setModalOpen(true)}>
              <Plus className="h-4 w-4" /> Add Custom Process
            </Button>
          )
        }
      />

      {loading ? (
        <div className="grid grid-cols-1 gap-4 md:grid-cols-2">
          {Array.from({ length: 4 }).map((_, i) => (
            <Skeleton key={i} className="h-36 rounded-xl" />
          ))}
        </div>
      ) : processes.length === 0 ? (
        <EmptyState icon={<Workflow className="h-5 w-5" />} title="No processes" description="Add an operational process." />
      ) : (
        <div className="grid grid-cols-1 gap-4 md:grid-cols-2">
          {processes.map((proc) => (
            <Card key={proc.id} className="p-5">
              <div className="flex items-start justify-between gap-2">
                <div>
                  <div className="flex items-center gap-2">
                    <h3 className="text-sm font-semibold">{proc.name}</h3>
                    <Badge variant="info">{proc.code}</Badge>
                    {proc.is_system && <Badge variant="muted">Core</Badge>}
                  </div>
                  <p className="mt-1 text-xs text-muted-foreground">
                    {proc.description || "Custom configurable operational process."}
                  </p>
                </div>
                {canManage && !proc.is_system && (
                  <Button variant="ghost" size="icon" onClick={() => handleDelete(proc)}>
                    <Trash2 className="h-3.5 w-3.5 text-rose-500" />
                  </Button>
                )}
              </div>
              <div className="mt-4 grid grid-cols-3 gap-2 border-t border-border pt-3 text-xs">
                <div>
                  <p className="text-[10px] uppercase text-muted-foreground">Default Calendar</p>
                  <p className="mt-0.5 font-medium truncate">{getCalendarModeLabel(proc.default_calendar_mode)}</p>
                </div>
                <div>
                  <p className="text-[10px] uppercase text-muted-foreground">Trained Staff</p>
                  <p className="mt-0.5 font-semibold">{proc.assigned_employee_count}</p>
                </div>
                <div>
                  <p className="text-[10px] uppercase text-muted-foreground">Brands Active</p>
                  <p className="mt-0.5 font-semibold">{proc.brand_count}</p>
                </div>
              </div>
            </Card>
          ))}
        </div>
      )}

      <Modal open={modalOpen} onClose={() => setModalOpen(false)} title="Create Operational Process">
        <form onSubmit={handleCreate} className="space-y-4">
          <div className="grid grid-cols-2 gap-3">
            <div>
              <Label>Process Name</Label>
              <Input value={form.name} onChange={(e) => setForm({ ...form, name: e.target.value })} placeholder="Warranty Claims" required />
            </div>
            <div>
              <Label>Code</Label>
              <Input value={form.code} onChange={(e) => setForm({ ...form, code: e.target.value.toUpperCase() })} placeholder="WRN" required />
            </div>
          </div>
          <div className="grid grid-cols-2 gap-3">
            <div>
              <Label>Default Calendar</Label>
              <Select value={form.default_calendar_mode} onChange={(e) => setForm({ ...form, default_calendar_mode: e.target.value as CalendarMode })}>
                <option value="365_days">365-Day Operations</option>
                <option value="daily_excl_holidays">Daily (excl. holidays)</option>
                <option value="excl_sunday_holidays">Mon–Sat (excl. Sun & hol)</option>
              </Select>
            </div>
            <div>
              <Label>Default Min Staffing</Label>
              <Input type="number" min={1} max={50} value={form.default_min_staffing} onChange={(e) => setForm({ ...form, default_min_staffing: Number(e.target.value) })} />
            </div>
          </div>
          <div>
            <Label>Description</Label>
            <Input value={form.description} onChange={(e) => setForm({ ...form, description: e.target.value })} />
          </div>
          <div className="flex justify-end gap-2">
            <Button type="button" variant="outline" onClick={() => setModalOpen(false)}>Cancel</Button>
            <Button type="submit">Create Process</Button>
          </div>
        </form>
      </Modal>
    </AppShell>
  );
}
