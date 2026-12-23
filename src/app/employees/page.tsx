"use client";

import * as React from "react";
import { Eye, Loader2, Pencil, Plus, Search, Trash2, Users } from "lucide-react";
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
import { getRoleLabel, getShiftStatusMeta } from "@/lib/utils/cn";
import { SHORT_DAY_NAMES } from "@/lib/utils/dates";
import type { Brand, Employee, Pod, Process } from "@/types/domain";

interface EnrichedEmployee extends Employee {
  pod_name: string;
  pod_lead_name: string;
  assigned_brands: Array<{ id: string; name: string; code: string }>;
  assigned_processes: Array<{ id: string; name: string; code: string }>;
}

const PAGE_SIZE = 10;

const emptyForm = {
  full_name: "",
  email: "",
  phone: "",
  pod_id: "",
  pod_lead_id: "",
  role: "employee" as Employee["role"],
  status: "active" as Employee["status"],
  joining_date: "2026-12-01",
  preferred_weekly_off_day: 0,
  max_brands: 3,
  shift_slot: "general" as Employee["shift_slot"],
  leave_balance: 16,
  comp_off_balance: 0,
  notes: "",
};

export default function EmployeesPage() {
  const { toast } = useToast();
  const [employees, setEmployees] = React.useState<EnrichedEmployee[]>([]);
  const [pods, setPods] = React.useState<Pod[]>([]);
  const [brands, setBrands] = React.useState<Brand[]>([]);
  const [processes, setProcesses] = React.useState<Process[]>([]);
  const [canManage, setCanManage] = React.useState(false);
  const [loading, setLoading] = React.useState(true);

  const [search, setSearch] = React.useState("");
  const [podFilter, setPodFilter] = React.useState("");
  const [brandFilter, setBrandFilter] = React.useState("");
  const [procFilter, setProcFilter] = React.useState("");
  const [page, setPage] = React.useState(1);

  const [modalOpen, setModalOpen] = React.useState(false);
  const [editing, setEditing] = React.useState<EnrichedEmployee | null>(null);
  const [form, setForm] = React.useState(emptyForm);
  const [saving, setSaving] = React.useState(false);

  const [detailData, setDetailData] = React.useState<{
    employee: Employee;
    pod: Pod | null;
    lead: Employee | null;
    assignments: Array<{ id: string; brand_name: string; process_code: string; is_primary: boolean; allocation_pct: number; shift_slot: string }>;
    leaves: Array<{ id: string; leave_type: string; start_date: string; end_date: string; status: string }>;
    rosterHistory: Array<{ id: string; work_date: string; status: string; brand_code: string; process_code: string }>;
  } | null>(null);

  const loadLookups = React.useCallback(async () => {
    const [podRes, brdRes, prcRes] = await Promise.all([
      fetch("/api/pods", { cache: "no-store" }),
      fetch("/api/brands", { cache: "no-store" }),
      fetch("/api/processes", { cache: "no-store" }),
    ]);
    setPods((await podRes.json()).pods ?? []);
    setBrands((await brdRes.json()).brands ?? []);
    setProcesses((await prcRes.json()).processes ?? []);
  }, []);

  const loadAll = React.useCallback(async () => {
    try {
      const qs = new URLSearchParams();
      if (search) qs.set("search", search);
      if (podFilter) qs.set("podId", podFilter);
      if (brandFilter) qs.set("brandId", brandFilter);
      if (procFilter) qs.set("processId", procFilter);

      const empRes = await fetch(`/api/employees?${qs.toString()}`, { cache: "no-store" });
      const empData = await empRes.json();
      setEmployees(empData.employees ?? []);
      setCanManage(Boolean(empData.canManage));
      setPage(1);
    } finally {
      setLoading(false);
    }
  }, [search, podFilter, brandFilter, procFilter]);

  React.useEffect(() => {
    loadLookups();
  }, [loadLookups]);

  React.useEffect(() => {
    if (!search) {
      loadAll();
      return;
    }
    const t = setTimeout(loadAll, 150);
    return () => clearTimeout(t);
  }, [loadAll, search]);

  const totalPages = Math.max(1, Math.ceil(employees.length / PAGE_SIZE));
  const paged = employees.slice((page - 1) * PAGE_SIZE, page * PAGE_SIZE);

  function openCreate() {
    setEditing(null);
    setForm({ ...emptyForm, pod_id: pods[0]?.id ?? "" });
    setModalOpen(true);
  }

  function openEdit(emp: EnrichedEmployee) {
    setEditing(emp);
    setForm({
      full_name: emp.full_name,
      email: emp.email,
      phone: emp.phone ?? "",
      pod_id: emp.pod_id ?? "",
      pod_lead_id: emp.pod_lead_id ?? "",
      role: emp.role,
      status: emp.status,
      joining_date: emp.joining_date,
      preferred_weekly_off_day: emp.preferred_weekly_off_day,
      max_brands: emp.max_brands,
      shift_slot: emp.shift_slot,
      leave_balance: emp.leave_balance,
      comp_off_balance: emp.comp_off_balance,
      notes: emp.notes ?? "",
    });
    setModalOpen(true);
  }

  async function handleSave(e: React.FormEvent) {
    e.preventDefault();
    setSaving(true);
    try {
      const url = editing ? `/api/employees/${editing.id}` : "/api/employees";
      const method = editing ? "PATCH" : "POST";
      const res = await fetch(url, {
        method,
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          ...form,
          pod_id: form.pod_id || null,
          pod_lead_id: form.pod_lead_id || null,
          preferred_weekly_off_day: Number(form.preferred_weekly_off_day),
          max_brands: Number(form.max_brands),
          leave_balance: Number(form.leave_balance),
          comp_off_balance: Number(form.comp_off_balance),
        }),
      });
      const data = await res.json();
      if (!res.ok) {
        toast({ type: "error", title: "Save failed", description: data.error });
        return;
      }
      toast({
        type: "success",
        title: editing ? "Employee updated" : "Employee added",
        description: `${form.full_name} saved successfully.`,
      });
      setModalOpen(false);
      loadAll();
    } finally {
      setSaving(false);
    }
  }

  async function handleDelete(emp: EnrichedEmployee) {
    if (!window.confirm(`Remove ${emp.full_name} (${emp.employee_code})?`)) return;
    const res = await fetch(`/api/employees/${emp.id}`, { method: "DELETE" });
    if (res.ok) {
      toast({ type: "success", title: "Employee removed" });
      loadAll();
    } else {
      toast({ type: "error", title: "Delete failed" });
    }
  }

  async function openDetail(id: string) {
    const res = await fetch(`/api/employees/${id}`, { cache: "no-store" });
    if (res.ok) {
      setDetailData(await res.json());
    }
  }

  return (
    <AppShell>
      <PageHeader
        title="Employees"
        description={`${employees.length} team member(s) across operational pods, brands, and processes`}
        actions={
          canManage && (
            <Button size="sm" onClick={openCreate}>
              <Plus className="h-4 w-4" /> Add Employee
            </Button>
          )
        }
      />

      {/* Filter bar */}
      <Card className="mb-4 p-3.5">
        <div className="grid grid-cols-1 gap-3 sm:grid-cols-2 lg:grid-cols-4">
          <div className="relative">
            <Search className="pointer-events-none absolute left-3 top-2.5 h-4 w-4 text-muted-foreground" />
            <Input
              value={search}
              onChange={(e) => setSearch(e.target.value)}
              placeholder="Search name, email, ID..."
              className="pl-9"
            />
          </div>
          <Select value={podFilter} onChange={(e) => setPodFilter(e.target.value)}>
            <option value="">All Pods</option>
            {pods.map((p) => (
              <option key={p.id} value={p.id}>{p.name}</option>
            ))}
          </Select>
          <Select value={brandFilter} onChange={(e) => setBrandFilter(e.target.value)}>
            <option value="">All Brands</option>
            {brands.map((b) => (
              <option key={b.id} value={b.id}>{b.name}</option>
            ))}
          </Select>
          <Select value={procFilter} onChange={(e) => setProcFilter(e.target.value)}>
            <option value="">All Processes</option>
            {processes.map((p) => (
              <option key={p.id} value={p.id}>{p.name} ({p.code})</option>
            ))}
          </Select>
        </div>
      </Card>

      {loading ? (
        <Skeleton className="h-80 w-full rounded-xl" />
      ) : employees.length === 0 ? (
        <EmptyState
          icon={<Users className="h-5 w-5" />}
          title="No employees match your filters"
          description="Try clearing filters or add a new team member."
        />
      ) : (
        <Card className="overflow-hidden">
          <div className="overflow-x-auto">
            <table className="w-full text-left text-xs">
              <thead className="border-b border-border bg-muted/40 text-[11px] uppercase tracking-wider text-muted-foreground">
                <tr>
                  <th className="px-4 py-3">Employee</th>
                  <th className="px-4 py-3">Pod / Lead</th>
                  <th className="px-4 py-3">Assigned Brands</th>
                  <th className="px-4 py-3">Processes</th>
                  <th className="px-4 py-3">Weekly Off / Shift</th>
                  <th className="px-4 py-3">Status</th>
                  <th className="px-4 py-3 text-right">Actions</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-border">
                {paged.map((emp) => (
                  <tr key={emp.id} className="hover:bg-accent/30">
                    <td className="px-4 py-3">
                      <p className="font-semibold text-foreground">{emp.full_name}</p>
                      <p className="text-[11px] text-muted-foreground">{emp.employee_code} · {emp.email}</p>
                    </td>
                    <td className="px-4 py-3">
                      <p className="font-medium">{emp.pod_name}</p>
                      <p className="text-[11px] text-muted-foreground">
                        {emp.role === "pod_lead" ? "Pod Lead" : emp.pod_lead_name}
                      </p>
                    </td>
                    <td className="px-4 py-3">
                      <div className="flex flex-wrap gap-1">
                        {emp.assigned_brands.length === 0 ? (
                          <span className="text-muted-foreground">Unassigned</span>
                        ) : (
                          emp.assigned_brands.map((b) => (
                            <Badge key={b.id} variant="muted">{b.code}</Badge>
                          ))
                        )}
                      </div>
                    </td>
                    <td className="px-4 py-3">
                      <div className="flex flex-wrap gap-1">
                        {emp.assigned_processes.map((p) => (
                          <Badge key={p.id} variant="info">{p.code}</Badge>
                        ))}
                      </div>
                    </td>
                    <td className="px-4 py-3 whitespace-nowrap">
                      <p className="font-medium">{SHORT_DAY_NAMES[emp.preferred_weekly_off_day]}</p>
                      <p className="text-[11px] capitalize text-muted-foreground">{emp.shift_slot} shift</p>
                    </td>
                    <td className="px-4 py-3 whitespace-nowrap">
                      <Badge variant={emp.status === "active" ? "success" : "warning"}>
                        {emp.status}
                      </Badge>
                    </td>
                    <td className="px-4 py-3 text-right whitespace-nowrap">
                      <div className="inline-flex items-center gap-1">
                        <Button variant="ghost" size="icon" onClick={() => openDetail(emp.id)} title="View details">
                          <Eye className="h-3.5 w-3.5" />
                        </Button>
                        {canManage && (
                          <>
                            <Button variant="ghost" size="icon" onClick={() => openEdit(emp)} title="Edit">
                              <Pencil className="h-3.5 w-3.5" />
                            </Button>
                            <Button variant="ghost" size="icon" onClick={() => handleDelete(emp)} title="Delete">
                              <Trash2 className="h-3.5 w-3.5 text-rose-500" />
                            </Button>
                          </>
                        )}
                      </div>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
          {/* Pagination */}
          <div className="flex items-center justify-between border-t border-border px-4 py-3 text-xs text-muted-foreground">
            <span>
              Showing {(page - 1) * PAGE_SIZE + 1}–{Math.min(page * PAGE_SIZE, employees.length)} of{" "}
              {employees.length}
            </span>
            <div className="flex items-center gap-1.5">
              <Button variant="outline" size="sm" disabled={page <= 1} onClick={() => setPage((p) => p - 1)}>
                Prev
              </Button>
              <span className="px-2">
                {page} / {totalPages}
              </span>
              <Button variant="outline" size="sm" disabled={page >= totalPages} onClick={() => setPage((p) => p + 1)}>
                Next
              </Button>
            </div>
          </div>
        </Card>
      )}

      {/* Create / Edit Modal */}
      <Modal
        open={modalOpen}
        onClose={() => setModalOpen(false)}
        title={editing ? `Edit ${editing.full_name}` : "Add Employee"}
        description="Configure pod placement, weekly off preference, shift slot, and balances."
        size="lg"
      >
        <form onSubmit={handleSave} className="space-y-4">
          <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
            <div>
              <Label>Full Name</Label>
              <Input value={form.full_name} onChange={(e) => setForm({ ...form, full_name: e.target.value })} required />
            </div>
            <div>
              <Label>Email</Label>
              <Input type="email" value={form.email} onChange={(e) => setForm({ ...form, email: e.target.value })} required />
            </div>
            <div>
              <Label>Phone</Label>
              <Input value={form.phone} onChange={(e) => setForm({ ...form, phone: e.target.value })} />
            </div>
            <div>
              <Label>Joining Date</Label>
              <Input type="date" value={form.joining_date} onChange={(e) => setForm({ ...form, joining_date: e.target.value })} required />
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
              <Label>Role</Label>
              <Select value={form.role} onChange={(e) => setForm({ ...form, role: e.target.value as Employee["role"] })}>
                <option value="employee">Employee</option>
                <option value="pod_lead">Pod Lead</option>
                <option value="operations_manager">Operations Manager</option>
                <option value="admin">Admin</option>
              </Select>
            </div>
            <div>
              <Label>Preferred Weekly Off</Label>
              <Select
                value={form.preferred_weekly_off_day}
                onChange={(e) => setForm({ ...form, preferred_weekly_off_day: Number(e.target.value) })}
              >
                {SHORT_DAY_NAMES.map((dn, idx) => (
                  <option key={dn} value={idx}>{dn}</option>
                ))}
              </Select>
            </div>
            <div>
              <Label>Shift Slot</Label>
              <Select value={form.shift_slot} onChange={(e) => setForm({ ...form, shift_slot: e.target.value as Employee["shift_slot"] })}>
                <option value="morning">Morning</option>
                <option value="general">General</option>
                <option value="afternoon">Afternoon</option>
                <option value="evening">Evening</option>
              </Select>
            </div>
            <div>
              <Label>Max Brands / Day</Label>
              <Input type="number" min={1} max={10} value={form.max_brands} onChange={(e) => setForm({ ...form, max_brands: Number(e.target.value) })} />
            </div>
            <div>
              <Label>Status</Label>
              <Select value={form.status} onChange={(e) => setForm({ ...form, status: e.target.value as Employee["status"] })}>
                <option value="active">Active</option>
                <option value="on_leave">On Leave</option>
                <option value="inactive">Inactive</option>
              </Select>
            </div>
            <div>
              <Label>Leave Balance (days)</Label>
              <Input type="number" min={0} step={0.5} value={form.leave_balance} onChange={(e) => setForm({ ...form, leave_balance: Number(e.target.value) })} />
            </div>
            <div>
              <Label>Comp-Off Balance (days)</Label>
              <Input type="number" min={0} step={0.5} value={form.comp_off_balance} onChange={(e) => setForm({ ...form, comp_off_balance: Number(e.target.value) })} />
            </div>
          </div>
          <div>
            <Label>Notes</Label>
            <Input value={form.notes} onChange={(e) => setForm({ ...form, notes: e.target.value })} placeholder="Specialties, backup certifications..." />
          </div>
          <div className="flex justify-end gap-2 pt-2">
            <Button type="button" variant="outline" onClick={() => setModalOpen(false)}>Cancel</Button>
            <Button type="submit" disabled={saving}>
              {saving && <Loader2 className="h-3.5 w-3.5 animate-spin" />}
              {editing ? "Save Changes" : "Create Employee"}
            </Button>
          </div>
        </form>
      </Modal>

      {/* Employee Details & Roster History Modal */}
      <Modal
        open={Boolean(detailData)}
        onClose={() => setDetailData(null)}
        title={detailData ? `${detailData.employee.full_name} (${detailData.employee.employee_code})` : "Employee"}
        description={detailData ? `${getRoleLabel(detailData.employee.role)} · ${detailData.pod?.name ?? "No Pod"} · Preferred off: ${SHORT_DAY_NAMES[detailData.employee.preferred_weekly_off_day]}` : undefined}
        size="lg"
      >
        {detailData && (
          <div className="space-y-5">
            <div>
              <h4 className="mb-2 text-xs font-semibold uppercase tracking-wider text-muted-foreground">
                Active Brand & Process Assignments
              </h4>
              <div className="grid grid-cols-1 gap-2 sm:grid-cols-2">
                {detailData.assignments.length === 0 ? (
                  <p className="text-xs text-muted-foreground">No assignments.</p>
                ) : (
                  detailData.assignments.map((a) => (
                    <div key={a.id} className="rounded-lg border border-border p-2.5 text-xs">
                      <div className="flex items-center justify-between">
                        <span className="font-semibold">{a.brand_name}</span>
                        <Badge variant={a.is_primary ? "default" : "muted"}>
                          {a.is_primary ? "Primary" : "Backup"}
                        </Badge>
                      </div>
                      <p className="mt-1 text-muted-foreground">
                        {a.process_code} · {a.allocation_pct}% · {a.shift_slot}
                      </p>
                    </div>
                  ))
                )}
              </div>
            </div>

            <div>
              <h4 className="mb-2 text-xs font-semibold uppercase tracking-wider text-muted-foreground">
                Recent Roster History
              </h4>
              <div className="flex flex-wrap gap-1.5 max-h-40 overflow-y-auto">
                {detailData.rosterHistory.length === 0 ? (
                  <p className="text-xs text-muted-foreground">No roster entries yet.</p>
                ) : (
                  detailData.rosterHistory.slice(0, 31).map((rh) => {
                    const meta = getShiftStatusMeta(rh.status);
                    return (
                      <div
                        key={rh.id}
                        className={`rounded border px-2 py-1 text-[10px] ${meta.bg} ${meta.border} ${meta.text}`}
                        title={`${rh.work_date}: ${meta.label} ${rh.brand_code} ${rh.process_code}`}
                      >
                        {rh.work_date.slice(5)} · {meta.short}
                      </div>
                    );
                  })
                )}
              </div>
            </div>
          </div>
        )}
      </Modal>
    </AppShell>
  );
}
