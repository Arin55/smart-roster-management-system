"use client";

import * as React from "react";
import { Plus, ShieldCheck } from "lucide-react";
import { AppShell } from "@/components/layout/app-shell";
import {
  Badge,
  Button,
  Card,
  Input,
  Label,
  Modal,
  PageHeader,
  Select,
  Skeleton,
} from "@/components/ui/primitives";
import { useToast } from "@/components/providers/app-providers";
import type { Employee, Pod } from "@/types/domain";

interface EnrichedPod extends Pod {
  lead_name: string;
  lead_email: string;
  member_count: number;
  brand_count: number;
  open_conflicts: number;
  brands: Array<{ id: string; name: string; code: string; staffing_model: string }>;
  members: Array<{ id: string; full_name: string; employee_code: string; role: string }>;
}

export default function PodsPage() {
  const { toast } = useToast();
  const [pods, setPods] = React.useState<EnrichedPod[]>([]);
  const [employees, setEmployees] = React.useState<Employee[]>([]);
  const [canManage, setCanManage] = React.useState(false);
  const [loading, setLoading] = React.useState(true);
  const [modalOpen, setModalOpen] = React.useState(false);
  const [form, setForm] = React.useState({ name: "", code: "", description: "", lead_employee_id: "" });

  const load = React.useCallback(async () => {
    setLoading(true);
    try {
      const [pRes, eRes] = await Promise.all([
        fetch("/api/pods", { cache: "no-store" }),
        fetch("/api/employees", { cache: "no-store" }),
      ]);
      const pData = await pRes.json();
      setPods(pData.pods ?? []);
      setCanManage(Boolean(pData.canManage));
      setEmployees((await eRes.json()).employees ?? []);
    } finally {
      setLoading(false);
    }
  }, []);

  React.useEffect(() => {
    load();
  }, [load]);

  async function handleCreate(e: React.FormEvent) {
    e.preventDefault();
    const res = await fetch("/api/pods", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ ...form, lead_employee_id: form.lead_employee_id || null }),
    });
    if (res.ok) {
      toast({ type: "success", title: "Pod created" });
      setModalOpen(false);
      setForm({ name: "", code: "", description: "", lead_employee_id: "" });
      load();
    } else {
      toast({ type: "error", title: "Failed to create pod" });
    }
  }

  return (
    <AppShell>
      <PageHeader
        title="Operational Pods"
        description="Pods group employees, brands, and Pod Leads for streamlined coverage reviews and escalations"
        actions={
          canManage && (
            <Button size="sm" onClick={() => setModalOpen(true)}>
              <Plus className="h-4 w-4" /> Create Pod
            </Button>
          )
        }
      />

      {loading ? (
        <div className="grid grid-cols-1 gap-4 md:grid-cols-2">
          {Array.from({ length: 4 }).map((_, i) => (
            <Skeleton key={i} className="h-56 rounded-xl" />
          ))}
        </div>
      ) : (
        <div className="grid grid-cols-1 gap-4 md:grid-cols-2">
          {pods.map((pod) => (
            <Card key={pod.id} className="p-5 space-y-4">
              <div className="flex items-start justify-between gap-2">
                <div>
                  <div className="flex items-center gap-2">
                    <h3 className="text-base font-semibold">{pod.name}</h3>
                    <Badge variant="muted">{pod.code}</Badge>
                  </div>
                  <p className="mt-0.5 text-xs text-muted-foreground">{pod.description}</p>
                </div>
                <Badge variant={pod.open_conflicts > 0 ? "warning" : "success"}>
                  {pod.open_conflicts > 0 ? `${pod.open_conflicts} mandatory gap(s)` : "Healthy"}
                </Badge>
              </div>

              <div className="flex items-center gap-2 rounded-lg border border-border bg-muted/30 px-3 py-2 text-xs">
                <ShieldCheck className="h-4 w-4 text-primary" />
                <span className="text-muted-foreground">Pod Lead:</span>
                <span className="font-semibold">{pod.lead_name}</span>
              </div>

              <div className="grid grid-cols-2 gap-3 text-xs">
                <div>
                  <p className="mb-1.5 text-[11px] font-medium text-muted-foreground">
                    Brands ({pod.brand_count})
                  </p>
                  <div className="flex flex-wrap gap-1">
                    {pod.brands.map((b) => (
                      <Badge key={b.id} variant={b.staffing_model === "multi_resource" ? "violet" : "info"}>
                        {b.code}
                      </Badge>
                    ))}
                  </div>
                </div>
                <div>
                  <p className="mb-1.5 text-[11px] font-medium text-muted-foreground">
                    Team Members ({pod.member_count})
                  </p>
                  <div className="flex flex-wrap gap-1">
                    {pod.members.map((m) => (
                      <Badge key={m.id} variant="muted">{m.full_name.split(" ")[0]}</Badge>
                    ))}
                  </div>
                </div>
              </div>
            </Card>
          ))}
        </div>
      )}

      <Modal open={modalOpen} onClose={() => setModalOpen(false)} title="Create Operational Pod">
        <form onSubmit={handleCreate} className="space-y-4">
          <div className="grid grid-cols-2 gap-3">
            <div>
              <Label>Pod Name</Label>
              <Input value={form.name} onChange={(e) => setForm({ ...form, name: e.target.value })} placeholder="Pod Epsilon" required />
            </div>
            <div>
              <Label>Code</Label>
              <Input value={form.code} onChange={(e) => setForm({ ...form, code: e.target.value.toUpperCase() })} placeholder="EPSILON" required />
            </div>
          </div>
          <div>
            <Label>Pod Lead</Label>
            <Select value={form.lead_employee_id} onChange={(e) => setForm({ ...form, lead_employee_id: e.target.value })}>
              <option value="">Assign later</option>
              {employees.map((e) => (
                <option key={e.id} value={e.id}>{e.employee_code} — {e.full_name}</option>
              ))}
            </Select>
          </div>
          <div>
            <Label>Description</Label>
            <Input value={form.description} onChange={(e) => setForm({ ...form, description: e.target.value })} />
          </div>
          <div className="flex justify-end gap-2">
            <Button type="button" variant="outline" onClick={() => setModalOpen(false)}>Cancel</Button>
            <Button type="submit">Create Pod</Button>
          </div>
        </form>
      </Modal>
    </AppShell>
  );
}
