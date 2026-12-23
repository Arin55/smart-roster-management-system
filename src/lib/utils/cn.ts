import { clsx, type ClassValue } from "clsx";
import { twMerge } from "tailwind-merge";

export function cn(...inputs: ClassValue[]) {
  return twMerge(clsx(inputs));
}

export function formatPct(value: number): string {
  return `${Math.round(value * 10) / 10}%`;
}

export function csvEscape(val: unknown): string {
  const s = val == null ? "" : String(val);
  if (s.includes(",") || s.includes('"') || s.includes("\n")) {
    return `"${s.replace(/"/g, '""')}"`;
  }
  return s;
}

export function generateId(prefix = ""): string {
  // Valid UUID v4 for seamless compatibility with Supabase PostgreSQL UUID columns
  const uuid =
    typeof crypto !== "undefined" && typeof crypto.randomUUID === "function"
      ? crypto.randomUUID()
      : "xxxxxxxx-xxxx-4xxx-yxxx-xxxxxxxxxxxx".replace(/[xy]/g, (c) => {
          const r = (Math.random() * 16) | 0;
          const v = c === "x" ? r : (r & 0x3) | 0x8;
          return v.toString(16);
        });
  return prefix ? uuid : uuid;
}

export function getRoleLabel(role: string): string {
  switch (role) {
    case "admin":
      return "Admin";
    case "operations_manager":
      return "Operations Manager";
    case "pod_lead":
      return "Pod Lead";
    case "employee":
      return "Employee";
    default:
      return role;
  }
}

export function getCalendarModeLabel(mode: string): string {
  switch (mode) {
    case "365_days":
      return "365-Day Operations";
    case "daily_excl_holidays":
      return "Daily (Excl. Holidays)";
    case "excl_sunday_holidays":
      return "Mon–Sat (Excl. Sun & Holidays)";
    default:
      return mode;
  }
}

export function getShiftStatusMeta(status: string): {
  short: string;
  label: string;
  bg: string;
  text: string;
  border: string;
} {
  switch (status) {
    case "working":
      return {
        short: "W",
        label: "Working",
        bg: "bg-emerald-500/15 dark:bg-emerald-500/20",
        text: "text-emerald-700 dark:text-emerald-300",
        border: "border-emerald-500/30",
      };
    case "weekly_off":
      return {
        short: "WO",
        label: "Weekly Off",
        bg: "bg-slate-500/12 dark:bg-slate-400/15",
        text: "text-slate-600 dark:text-slate-300",
        border: "border-slate-400/30",
      };
    case "leave":
      return {
        short: "L",
        label: "Leave",
        bg: "bg-amber-500/15 dark:bg-amber-500/20",
        text: "text-amber-700 dark:text-amber-300",
        border: "border-amber-500/30",
      };
    case "public_holiday":
      return {
        short: "PH",
        label: "Public Holiday",
        bg: "bg-violet-500/15 dark:bg-violet-500/20",
        text: "text-violet-700 dark:text-violet-300",
        border: "border-violet-500/30",
      };
    case "comp_off":
      return {
        short: "CO",
        label: "Comp-Off",
        bg: "bg-sky-500/15 dark:bg-sky-500/20",
        text: "text-sky-700 dark:text-sky-300",
        border: "border-sky-500/30",
      };
    case "unavailable":
      return {
        short: "UA",
        label: "Unavailable",
        bg: "bg-rose-500/15 dark:bg-rose-500/20",
        text: "text-rose-700 dark:text-rose-300",
        border: "border-rose-500/30",
      };
    default:
      return {
        short: "-",
        label: "Unassigned",
        bg: "bg-muted",
        text: "text-muted-foreground",
        border: "border-border",
      };
  }
}
