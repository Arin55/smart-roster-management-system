"use client";

import * as React from "react";
import { CalendarDays, Plus, Trash2 } from "lucide-react";
import { AppShell } from "@/components/layout/app-shell";
import {
  Badge,
  Button,
  Card,
  Input,
  Label,
  Modal,
  PageHeader,
  Skeleton,
} from "@/components/ui/primitives";
import { useToast } from "@/components/providers/app-providers";
import { formatShortDate } from "@/lib/utils/dates";
import type { Brand, PublicHoliday } from "@/types/domain";

interface EnrichedHoliday extends PublicHoliday {
  brand_names: string[];
}

export default function HolidaysPage() {
  const { toast } = useToast();
  const [holidays, setHolidays] = React.useState<EnrichedHoliday[]>([]);
  const [brands, setBrands] = React.useState<Brand[]>([]);
  const [canManage, setCanManage] = React.useState(false);
  const [loading, setLoading] = React.useState(true);
  const [modalOpen, setModalOpen] = React.useState(false);
  const [form, setForm] = React.useState({
    name: "",
    holiday_date: "2026-12-31",
    is_national: true,
    brand_ids: [] as string[],
    description: "",
  });

  const load = React.useCallback(async () => {
    setLoading(true);
    try {
      const [hRes, bRes] = await Promise.all([
        fetch("/api/holidays", { cache: "no-store" }),
        fetch("/api/brands", { cache: "no-store" }),
      ]);
      const hData = await hRes.json();
      setHolidays(hData.holidays ?? []);
      setCanManage(Boolean(hData.canManage));
      setBrands((await bRes.json()).brands ?? []);
    } finally {
      setLoading(false);
    }
  }, []);

  React.useEffect(() => {
    load();
  }, [load]);

  async function handleCreate(e: React.FormEvent) {
    e.preventDefault();
    const res = await fetch("/api/holidays", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify(form),
    });
    if (res.ok) {
      toast({ type: "success", title: "Holiday added & roster revalidated" });
      setModalOpen(false);
      setForm({ name: "", holiday_date: "2026-12-31", is_national: true, brand_ids: [], description: "" });
      load();
    } else {
      toast({ type: "error", title: "Failed to add holiday" });
    }
  }

  async function handleDelete(id: string) {
    if (!window.confirm("Delete this public holiday?")) return;
    const res = await fetch(`/api/holidays/${id}`, { method: "DELETE" });
    if (res.ok) {
      toast({ type: "success", title: "Holiday deleted" });
      load();
    }
  }

  function toggleBrand(brandId: string) {
    setForm((f) => ({
      ...f,
      brand_ids: f.brand_ids.includes(brandId)
        ? f.brand_ids.filter((id) => id !== brandId)
        : [...f.brand_ids, brandId],
    }));
  }

  return (
    <AppShell>
      <PageHeader
        title="Public Holidays"
        description="Configure national and brand-specific holidays. 365-day processes continue operating while other calendars observe the holiday."
        actions={
          canManage && (
            <Button size="sm" onClick={() => setModalOpen(true)}>
              <Plus className="h-4 w-4" /> Add Holiday
            </Button>
          )
        }
      />

      {loading ? (
        <Skeleton className="h-64 rounded-xl" />
      ) : (
        <div className="grid grid-cols-1 gap-3.5 md:grid-cols-2 lg:grid-cols-3">
          {holidays.map((h) => (
            <Card key={h.id} className="p-4">
              <div className="flex items-start justify-between gap-2">
                <div className="flex items-center gap-2.5">
                  <div className="flex h-9 w-9 shrink-0 items-center justify-center rounded-lg bg-violet-500/10 text-violet-600 dark:text-violet-400">
                    <CalendarDays className="h-4 w-4" />
                  </div>
                  <div>
                    <h3 className="text-sm font-semibold">{h.name}</h3>
                    <p className="text-xs text-muted-foreground">{formatShortDate(h.holiday_date)}</p>
                  </div>
                </div>
                {canManage && (
                  <Button variant="ghost" size="icon" onClick={() => handleDelete(h.id)}>
                    <Trash2 className="h-3.5 w-3.5 text-rose-500" />
                  </Button>
                )}
              </div>
              <p className="mt-2.5 text-xs text-muted-foreground">
                {h.description || "Observed according to each brand/process operating calendar."}
              </p>
              <div className="mt-3 flex flex-wrap gap-1">
                <Badge variant={h.is_national ? "violet" : "info"}>
                  {h.is_national ? "All Brands (National)" : "Brand-Specific"}
                </Badge>
                {h.brand_names.map((bn) => (
                  <Badge key={bn} variant="muted">{bn}</Badge>
                ))}
              </div>
            </Card>
          ))}
        </div>
      )}

      <Modal open={modalOpen} onClose={() => setModalOpen(false)} title="Add Public Holiday">
        <form onSubmit={handleCreate} className="space-y-4">
          <div className="grid grid-cols-2 gap-3">
            <div>
              <Label>Holiday Name</Label>
              <Input value={form.name} onChange={(e) => setForm({ ...form, name: e.target.value })} required />
            </div>
            <div>
              <Label>Date</Label>
              <Input type="date" value={form.holiday_date} onChange={(e) => setForm({ ...form, holiday_date: e.target.value })} required />
            </div>
          </div>
          <label className="flex items-center gap-2 text-xs">
            <input
              type="checkbox"
              checked={form.is_national}
              onChange={(e) => setForm({ ...form, is_national: e.target.checked, brand_ids: e.target.checked ? [] : fIds(brands) })}
            />
            Applies to all brands (National Holiday)
          </label>
          {!form.is_national && (
            <div>
              <Label>Select Specific Brands</Label>
              <div className="grid max-h-40 grid-cols-2 gap-1.5 overflow-y-auto rounded-md border border-border p-2.5">
                {brands.map((b) => (
                  <label key={b.id} className="flex items-center gap-1.5 text-xs">
                    <input
                      type="checkbox"
                      checked={form.brand_ids.includes(b.id)}
                      onChange={() => toggleBrand(b.id)}
                    />
                    {b.name}
                  </label>
                ))}
              </div>
            </div>
          )}
          <div>
            <Label>Description</Label>
            <Input value={form.description} onChange={(e) => setForm({ ...form, description: e.target.value })} />
          </div>
          <div className="flex justify-end gap-2">
            <Button type="button" variant="outline" onClick={() => setModalOpen(false)}>Cancel</Button>
            <Button type="submit">Add Holiday</Button>
          </div>
        </form>
      </Modal>
    </AppShell>
  );
}

function fIds(brands: Brand[]): string[] {
  return brands.slice(0, 1).map((b) => b.id);
}
