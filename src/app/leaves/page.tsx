"use client";

import * as React from "react";
import { CalendarOff, Check, Plus, X } from "lucide-react";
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
  Textarea,
} from "@/components/ui/primitives";
import { useAuth, useToast } from "@/components/providers/app-providers";
import type { Employee, LeaveRequest } from "@/types/domain";

interface EnrichedLeave extends LeaveRequest {
  employee_name: string;
  employee_code: string;
  leave_balance: number;
  comp_off_balance: number;
  impacted_brands: Array<{ id: string; name: string; code: string; staffing_model: string }>;
}

export default function LeavesPage() {
  const { user } = useAuth();
  const { toast } = useToast();
  const [leaves, setLeaves] = React.useState<EnrichedLeave[]>([]);
  const [employees, setEmployees] = React.useState<Employee[]>([]);
  const [canReview, setCanReview] = React.useState(false);
  const [statusFilter, setStatusFilter] = React.useState("");
  const [loading, setLoading] = React.useState(true);
  const [modalOpen, setModalOpen] = React.useState(false);

  const [form, setForm] = React.useState({
    employee_id: "",
    leave_type: "planned" as LeaveRequest["leave_type"],
    start_date: "2026-12-23",
    end_date: "2026-12-24",
    reason: "",
  });

  const load = React.useCallback(async () => {
    setLoading(true);
    try {
      const [lRes, eRes] = await Promise.all([
        fetch(`/api/leaves${statusFilter ? `?status=${statusFilter}` : ""}`, { cache: "no-store" }),
        fetch("/api/employees", { cache: "no-store" }),
      ]);
      const lData = await lRes.json();
      setLeaves(lData.leaves ?? []);
      setCanReview(Boolean(lData.canReview));
      const emps = (await eRes.json()).employees ?? [];
      setEmployees(emps);
      setForm((f) => ({
        ...f,
        employee_id: f.employee_id || user?.employeeId || emps[0]?.id || "",
      }));
    } finally {
      setLoading(false);
    }
  }, [statusFilter, user?.employeeId]);

  React.useEffect(() => {
    load();
  }, [load]);

  async function handleApply(e: React.FormEvent) {
    e.preventDefault();
    const res = await fetch("/api/leaves", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify(form),
    });
    const data = await res.json();
    if (!res.ok) {
      toast({ type: "error", title: "Could not submit leave", description: data.error });
      return;
    }
    toast({ type: "success", title: "Leave request submitted", description: "Pending review by lead / ops." });
    setModalOpen(false);
    setForm((f) => ({ ...f, reason: "" }));
    load();
  }

  async function handleReview(id: string, status: "approved" | "rejected" | "cancelled") {
    const res = await fetch(`/api/leaves/${id}`, {
      method: "PATCH",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ status }),
    });
    const data = await res.json();
    if (!res.ok) {
      toast({ type: "error", title: "Action failed", description: data.error });
      return;
    }
    const impact = data.impact;
    toast({
      type: status === "approved" && impact?.newConflicts > 0 ? "info" : "success",
      title: `Leave ${status}`,
      description:
        status === "approved" && impact
          ? `Roster revalidated · ${impact.impactedBrands.length} brand(s) impacted · ${impact.newConflicts} mandatory conflict(s)`
          : undefined,
    });
    load();
  }

  return (
    <AppShell>
      <PageHeader
        title="Leaves & Comp-Off"
        description="Approving a leave automatically updates the roster, deducts balance, and revalidates brand coverage"
        actions={
          <>
            <Select value={statusFilter} onChange={(e) => setStatusFilter(e.target.value)} className="w-36 h-8 text-xs">
              <option value="">All Status</option>
              <option value="pending">Pending</option>
              <option value="approved">Approved</option>
              <option value="rejected">Rejected</option>
              <option value="cancelled">Cancelled</option>
            </Select>
            <Button size="sm" onClick={() => setModalOpen(true)}>
              <Plus className="h-4 w-4" /> Apply Leave
            </Button>
          </>
        }
      />

      {loading ? (
        <Skeleton className="h-72 rounded-xl" />
      ) : leaves.length === 0 ? (
        <EmptyState icon={<CalendarOff className="h-5 w-5" />} title="No leave requests" description="No leave requests match this filter." />
      ) : (
        <Card className="overflow-hidden">
          <div className="overflow-x-auto">
            <table className="w-full text-left text-xs">
              <thead className="border-b border-border bg-muted/40 text-[11px] uppercase tracking-wider text-muted-foreground">
                <tr>
                  <th className="px-4 py-3">Employee</th>
                  <th className="px-4 py-3">Type</th>
                  <th className="px-4 py-3">Dates</th>
                  <th className="px-4 py-3">Impacted Brands</th>
                  <th className="px-4 py-3">Reason</th>
                  <th className="px-4 py-3">Status</th>
                  <th className="px-4 py-3 text-right">Actions</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-border">
                {leaves.map((lv) => (
                  <tr key={lv.id} className="hover:bg-accent/30">
                    <td className="px-4 py-3">
                      <p className="font-semibold">{lv.employee_name}</p>
                      <p className="text-[10px] text-muted-foreground">
                        {lv.employee_code} · Bal: {lv.leave_balance}d / CO: {lv.comp_off_balance}d
                      </p>
                    </td>
                    <td className="px-4 py-3 whitespace-nowrap">
                      <Badge variant={lv.leave_type === "comp_off" ? "info" : "muted"}>
                        {lv.leave_type.replace("_", " ")}
                      </Badge>
                    </td>
                    <td className="px-4 py-3 whitespace-nowrap">
                      <p className="font-medium">{lv.start_date} → {lv.end_date}</p>
                      <p className="text-[11px] text-muted-foreground">{lv.total_days} day(s)</p>
                    </td>
                    <td className="px-4 py-3">
                      <div className="flex flex-wrap gap-1">
                        {lv.impacted_brands.map((b) => (
                          <Badge key={b.id} variant={b.staffing_model === "single_resource" ? "danger" : "info"}>
                            {b.code}{b.staffing_model === "single_resource" ? " (1:1)" : ""}
                          </Badge>
                        ))}
                      </div>
                    </td>
                    <td className="px-4 py-3 max-w-xs">
                      <p className="truncate">{lv.reason}</p>
                    </td>
                    <td className="px-4 py-3 whitespace-nowrap">
                      <Badge
                        variant={
                          lv.status === "approved"
                            ? "success"
                            : lv.status === "pending"
                              ? "warning"
                              : "muted"
                        }
                      >
                        {lv.status}
                      </Badge>
                    </td>
                    <td className="px-4 py-3 text-right whitespace-nowrap">
                      <div className="inline-flex items-center gap-1.5">
                        {lv.status === "pending" && canReview && (
                          <>
                            <Button size="sm" onClick={() => handleReview(lv.id, "approved")}>
                              <Check className="h-3.5 w-3.5" /> Approve
                            </Button>
                            <Button variant="outline" size="sm" onClick={() => handleReview(lv.id, "rejected")}>
                              <X className="h-3.5 w-3.5" /> Reject
                            </Button>
                          </>
                        )}
                        {lv.status === "pending" && (user?.employeeId === lv.employee_id || canReview) && (
                          <Button variant="ghost" size="sm" onClick={() => handleReview(lv.id, "cancelled")}>
                            Cancel
                          </Button>
                        )}
                      </div>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </Card>
      )}

      <Modal open={modalOpen} onClose={() => setModalOpen(false)} title="Apply for Leave / Comp-Off">
        <form onSubmit={handleApply} className="space-y-4">
          {user?.role !== "employee" && (
            <div>
              <Label>Employee</Label>
              <Select value={form.employee_id} onChange={(e) => setForm({ ...form, employee_id: e.target.value })}>
                {employees.map((e) => (
                  <option key={e.id} value={e.id}>{e.employee_code} — {e.full_name}</option>
                ))}
              </Select>
            </div>
          )}
          <div>
            <Label>Leave Type</Label>
            <Select value={form.leave_type} onChange={(e) => setForm({ ...form, leave_type: e.target.value as LeaveRequest["leave_type"] })}>
              <option value="planned">Planned Leave</option>
              <option value="casual">Casual Leave</option>
              <option value="sick">Sick Leave</option>
              <option value="emergency">Emergency Leave</option>
              <option value="comp_off">Comp-Off</option>
            </Select>
          </div>
          <div className="grid grid-cols-2 gap-3">
            <div>
              <Label>Start Date</Label>
              <Input type="date" value={form.start_date} onChange={(e) => setForm({ ...form, start_date: e.target.value })} required />
            </div>
            <div>
              <Label>End Date</Label>
              <Input type="date" value={form.end_date} onChange={(e) => setForm({ ...form, end_date: e.target.value })} required />
            </div>
          </div>
          <div>
            <Label>Reason</Label>
            <Textarea value={form.reason} onChange={(e) => setForm({ ...form, reason: e.target.value })} placeholder="State reason for leave request..." required />
          </div>
          <div className="flex justify-end gap-2">
            <Button type="button" variant="outline" onClick={() => setModalOpen(false)}>Cancel</Button>
            <Button type="submit">Submit Request</Button>
          </div>
        </form>
      </Modal>
    </AppShell>
  );
}
