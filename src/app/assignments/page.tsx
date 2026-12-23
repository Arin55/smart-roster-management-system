"use client";

import * as React from "react";
import { Plus, Trash2 } from "lucide-react";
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
import type { Brand, Employee, EmployeeAssignment, Process } from "@/types/domain";

interface EnrichedAssignment extends EmployeeAssignment {
  employee_name: string;
  employee_code: string;
  brand_name: string;
  brand_code: string;
  staffing_model: string;
  process_name: string;
  process_code: string;
}

export default function AssignmentsPage() {
  const { toast } = useToast();
  const [assignments, setAssignments] = React.useState<EnrichedAssignment[]>([]);
  const [employees, setEmployees] = React.useState<Employee[]>([]);
  const [brands, setBrands] = React.useState<Brand[]>([]);
  const [processes, setProcesses] = React.useState<Process[]>([]);
  const [canManage, setCanManage] = React.useState(false);
  const [loading, setLoading] = React.useState(true);
  const [brandFilter, setBrandFilter] = React.useState("");
  const [modalOpen, setModalOpen] = React.useState(false);

  const [form, setForm] = React.useState({
    employee_id: "",
    brand_id: "",
    process_id: "",
    is_primary: true,
    allocation_pct: 50,
    shift_slot: "general" as EmployeeAssignment["shift_slot"],
    start_date: "2026-12-01",
    end_date: "",
  });

  const load = React.useCallback(async () => {
    setLoading(true);
    try {
      const [aRes, eRes, bRes, pRes] = await Promise.all([
        fetch(`/api/assignments${brandFilter ? `?brandId=${brandFilter}` : ""}`, { cache: "no-store" }),
        fetch("/api/employees", { cache: "no-store" }),
        fetch("/api/brands", { cache: "no-store" }),
        fetch("/api/processes", { cache: "no-store" }),
      ]);
      const aData = await aRes.json();
      setAssignments(aData.assignments ?? []);
      setCanManage(Boolean(aData.canManage));
      const emps = (await eRes.json()).employees ?? [];
      const brds = (await bRes.json()).brands ?? [];
      const prcs = (await pRes.json()).processes ?? [];
      setEmployees(emps);
      setBrands(brds);
      setProcesses(prcs);
      setForm((f) => ({
        ...f,
        employee_id: f.employee_id || emps[0]?.id || "",
        brand_id: f.brand_id || brds[0]?.id || "",
        process_id: f.process_id || prcs[0]?.id || "",
      }));
    } finally {
      setLoading(false);
    }
  }, [brandFilter]);

  React.useEffect(() => {
    load();
  }, [load]);

  async function handleCreate(e: React.FormEvent) {
    e.preventDefault();
    const res = await fetch("/api/assignments", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({
        ...form,
        allocation_pct: Number(form.allocation_pct),
        end_date: form.end_date || null,
      }),
    });
    const data = await res.json();
    if (!res.ok) {
      toast({ type: "error", title: "Assignment failed", description: data.error });
      return;
    }
    toast({ type: "success", title: "Assignment created & roster revalidated" });
    setModalOpen(false);
    load();
  }

  async function handleDelete(id: string) {
    if (!window.confirm("Remove this assignment? Active rosters will be revalidated.")) return;
    const res = await fetch(`/api/assignments/${id}`, { method: "DELETE" });
    if (res.ok) {
      toast({ type: "success", title: "Assignment removed & revalidated" });
      load();
    }
  }

  return (
    <AppShell>
      <PageHeader
        title="Employee Assignments"
        description="Dynamic many-to-many mapping of Employees ↔ Brands ↔ Processes (zero hardcoded relationships)"
        actions={
          <>
            <Select value={brandFilter} onChange={(e) => setBrandFilter(e.target.value)} className="w-48 h-8 text-xs">
              <option value="">All Brands</option>
              {brands.map((b) => (
                <option key={b.id} value={b.id}>{b.name}</option>
              ))}
            </Select>
            {canManage && (
              <Button size="sm" onClick={() => setModalOpen(true)}>
                <Plus className="h-4 w-4" /> New Assignment
              </Button>
            )}
          </>
        }
      />

      {loading ? (
        <Skeleton className="h-80 rounded-xl" />
      ) : (
        <Card className="overflow-hidden">
          <div className="overflow-x-auto">
            <table className="w-full text-left text-xs">
              <thead className="border-b border-border bg-muted/40 text-[11px] uppercase tracking-wider text-muted-foreground">
                <tr>
                  <th className="px-4 py-3">Employee</th>
                  <th className="px-4 py-3">Brand</th>
                  <th className="px-4 py-3">Process</th>
                  <th className="px-4 py-3">Role / Split</th>
                  <th className="px-4 py-3">Shift Slot</th>
                  <th className="px-4 py-3">Dates</th>
                  <th className="px-4 py-3">Status</th>
                  {canManage && <th className="px-4 py-3 text-right">Actions</th>}
                </tr>
              </thead>
              <tbody className="divide-y divide-border">
                {assignments.map((a) => (
                  <tr key={a.id} className="hover:bg-accent/30">
                    <td className="px-4 py-2.5">
                      <p className="font-semibold">{a.employee_name}</p>
                      <p className="text-[11px] text-muted-foreground">{a.employee_code}</p>
                    </td>
                    <td className="px-4 py-2.5">
                      <p className="font-medium">{a.brand_name}</p>
                      <p className="text-[10px] text-muted-foreground">{a.staffing_model.replace("_", " ")}</p>
                    </td>
                    <td className="px-4 py-2.5">
                      <Badge variant="info">{a.process_code}</Badge>
                    </td>
                    <td className="px-4 py-2.5">
                      <Badge variant={a.is_primary ? "default" : "muted"}>
                        {a.is_primary ? "Primary" : "Backup"}
                      </Badge>{" "}
                      <span className="ml-1 text-muted-foreground">{a.allocation_pct}%</span>
                    </td>
                    <td className="px-4 py-2.5 capitalize">{a.shift_slot}</td>
                    <td className="px-4 py-2.5 whitespace-nowrap text-muted-foreground">
                      {a.start_date} → {a.end_date || "Ongoing"}
                    </td>
                    <td className="px-4 py-2.5">
                      <Badge variant={a.status === "active" ? "success" : "muted"}>{a.status}</Badge>
                    </td>
                    {canManage && (
                      <td className="px-4 py-2.5 text-right">
                        <Button variant="ghost" size="icon" onClick={() => handleDelete(a.id)}>
                          <Trash2 className="h-3.5 w-3.5 text-rose-500" />
                        </Button>
                      </td>
                    )}
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </Card>
      )}

      <Modal open={modalOpen} onClose={() => setModalOpen(false)} title="Create Resource Assignment">
        <form onSubmit={handleCreate} className="space-y-4">
          <div>
            <Label>Employee</Label>
            <Select value={form.employee_id} onChange={(e) => setForm({ ...form, employee_id: e.target.value })}>
              {employees.map((e) => (
                <option key={e.id} value={e.id}>{e.employee_code} — {e.full_name}</option>
              ))}
            </Select>
          </div>
          <div className="grid grid-cols-2 gap-3">
            <div>
              <Label>Brand</Label>
              <Select value={form.brand_id} onChange={(e) => setForm({ ...form, brand_id: e.target.value })}>
                {brands.map((b) => (
                  <option key={b.id} value={b.id}>{b.name}</option>
                ))}
              </Select>
            </div>
            <div>
              <Label>Process</Label>
              <Select value={form.process_id} onChange={(e) => setForm({ ...form, process_id: e.target.value })}>
                {processes.map((p) => (
                  <option key={p.id} value={p.id}>{p.name} ({p.code})</option>
                ))}
              </Select>
            </div>
            <div>
              <Label>Allocation %</Label>
              <Input type="number" min={1} max={100} value={form.allocation_pct} onChange={(e) => setForm({ ...form, allocation_pct: Number(e.target.value) })} />
            </div>
            <div>
              <Label>Shift Slot</Label>
              <Select value={form.shift_slot} onChange={(e) => setForm({ ...form, shift_slot: e.target.value as EmployeeAssignment["shift_slot"] })}>
                <option value="morning">Morning</option>
                <option value="general">General</option>
                <option value="afternoon">Afternoon</option>
                <option value="evening">Evening</option>
              </Select>
            </div>
            <div>
              <Label>Start Date</Label>
              <Input type="date" value={form.start_date} onChange={(e) => setForm({ ...form, start_date: e.target.value })} required />
            </div>
            <div>
              <Label>End Date (optional)</Label>
              <Input type="date" value={form.end_date} onChange={(e) => setForm({ ...form, end_date: e.target.value })} />
            </div>
          </div>
          <label className="flex items-center gap-2 text-xs">
            <input
              type="checkbox"
              checked={form.is_primary}
              onChange={(e) => setForm({ ...form, is_primary: e.target.checked })}
            />
            Primary dedicated owner (uncheck for float / backup assignment)
          </label>
          <div className="flex justify-end gap-2">
            <Button type="button" variant="outline" onClick={() => setModalOpen(false)}>Cancel</Button>
            <Button type="submit">Create Assignment</Button>
          </div>
        </form>
      </Modal>
    </AppShell>
  );
}
