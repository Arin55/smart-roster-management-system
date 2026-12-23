"use client";

import * as React from "react";
import { Download, FileSpreadsheet, Printer } from "lucide-react";
import { AppShell } from "@/components/layout/app-shell";
import { Button, Card, CardHeader, PageHeader, Skeleton } from "@/components/ui/primitives";
import { cn } from "@/lib/utils/cn";

const REPORT_TYPES = [
  { id: "monthly_roster", label: "Monthly Roster" },
  { id: "employee", label: "Employee Summary" },
  { id: "brand", label: "Brand Coverage" },
  { id: "process", label: "Process Coverage" },
  { id: "pod", label: "Pod Report" },
  { id: "leaves", label: "Leave Report" },
  { id: "conflicts", label: "Conflict Audit" },
];

export default function ReportsPage() {
  const [reportType, setReportType] = React.useState("brand");
  const [rows, setRows] = React.useState<Array<Record<string, string | number>>>([]);
  const [title, setTitle] = React.useState("");
  const [loading, setLoading] = React.useState(true);

  React.useEffect(() => {
    setLoading(true);
    fetch(`/api/reports?type=${reportType}&format=json`, { cache: "no-store" })
      .then((r) => r.json())
      .then((d) => {
        setRows(d.rows ?? []);
        setTitle(d.roster?.title ?? "Current Cycle");
      })
      .finally(() => setLoading(false));
  }, [reportType]);

  const headers = rows.length > 0 ? Object.keys(rows[0]) : [];

  return (
    <AppShell>
      <PageHeader
        title="Reports & Export"
        description={`Generate operational reports for ${title} in CSV, Excel (.xlsx), or print-friendly layout`}
        actions={
          <>
            <a href={`/api/reports?type=${reportType}&format=csv`}>
              <Button variant="outline" size="sm">
                <Download className="h-3.5 w-3.5" /> Export CSV
              </Button>
            </a>
            <a href={`/api/reports?type=${reportType}&format=xlsx`}>
              <Button variant="outline" size="sm">
                <FileSpreadsheet className="h-3.5 w-3.5" /> Export Excel
              </Button>
            </a>
            <Button size="sm" onClick={() => window.print()}>
              <Printer className="h-3.5 w-3.5" /> Print Report
            </Button>
          </>
        }
      />

      <div className="mb-4 flex flex-wrap gap-1.5 no-print">
        {REPORT_TYPES.map((rt) => (
          <button
            key={rt.id}
            onClick={() => setReportType(rt.id)}
            className={cn(
              "rounded-lg border px-3 py-1.5 text-xs font-medium transition-colors",
              reportType === rt.id
                ? "border-primary bg-primary text-primary-foreground"
                : "border-border bg-card text-muted-foreground hover:bg-accent hover:text-foreground"
            )}
          >
            {rt.label}
          </button>
        ))}
      </div>

      {loading ? (
        <Skeleton className="h-80 rounded-xl" />
      ) : (
        <Card className="overflow-hidden">
          <CardHeader
            title={REPORT_TYPES.find((r) => r.id === reportType)?.label ?? "Report"}
            description={`${rows.length} record(s) · showing first 100 rows in preview (exports include all rows)`}
          />
          <div className="overflow-x-auto">
            {rows.length === 0 ? (
              <p className="p-8 text-center text-xs text-muted-foreground">No records found for this report.</p>
            ) : (
              <table className="w-full text-left text-xs">
                <thead className="border-b border-border bg-muted/40 text-[11px] uppercase tracking-wider text-muted-foreground">
                  <tr>
                    {headers.map((h) => (
                      <th key={h} className="px-4 py-2.5 whitespace-nowrap">
                        {h.replace(/([A-Z])/g, " $1").trim()}
                      </th>
                    ))}
                  </tr>
                </thead>
                <tbody className="divide-y divide-border">
                  {rows.slice(0, 100).map((row, idx) => (
                    <tr key={idx} className="hover:bg-accent/30">
                      {headers.map((h) => (
                        <td key={h} className="px-4 py-2 whitespace-nowrap max-w-xs truncate">
                          {String(row[h] ?? "")}
                        </td>
                      ))}
                    </tr>
                  ))}
                </tbody>
              </table>
            )}
          </div>
        </Card>
      )}
    </AppShell>
  );
}
