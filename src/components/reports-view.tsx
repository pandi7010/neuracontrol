"use client";

import { kg } from "@/lib/utils";
import React, { useCallback, useEffect, useState } from "react";
import {
  Download,
  FileSpreadsheet,
  FileText,
  Printer,
  RefreshCw,
} from "lucide-react";
import {
  Bar,
  BarChart,
  CartesianGrid,
  Cell,
  Legend,
  ResponsiveContainer,
  Tooltip,
  XAxis,
  YAxis,
} from "recharts";
import { DateFilterBar, type DateFilterValue } from "@/components/date-filter-bar";
import { Button } from "@/components/ui/button";
import {
  Card,
  CardContent,
  CardDescription,
  CardHeader,
  CardTitle,
} from "@/components/ui/card";
import { Select } from "@/components/ui/select";
import {
  Table,
  TableBody,
  TableCell,
  TableHead,
  TableHeader,
  TableRow,
} from "@/components/ui/table";
import type { ReportPayload, ReportType } from "@/lib/db/repository";
import type { MachineSummary } from "@/lib/types";

const REPORT_TYPES: Array<{ value: ReportType; label: string }> = [
  { value: "daily", label: "Daily Reports" },
  { value: "hourly", label: "Hourly Reports" },
  { value: "weekly", label: "Weekly Reports" },
  { value: "monthly", label: "Monthly Reports" },
  { value: "custom", label: "Custom Date Reports" },
  { value: "grade", label: "Grade-Wise Reports" },
  { value: "machine", label: "Machine-Wise Reports" },
  { value: "weight", label: "Weight Reports" },
  { value: "running_hours", label: "Running-Hours Reports" },
];

export function ReportsView({
  initialMachineId = "all",
}: {
  initialMachineId?: string;
}) {
  const [reportType, setReportType] = useState<ReportType>("daily");
  const [machineId, setMachineId] = useState<string>(initialMachineId);
  const [dateFilter, setDateFilter] = useState<DateFilterValue>({
    preset: "7d",
    from: "",
    to: "",
  });
  const [includeSample, setIncludeSample] = useState(false);
  const [machines, setMachines] = useState<MachineSummary[]>([]);
  const [report, setReport] = useState<ReportPayload | null>(null);
  const [loading, setLoading] = useState(true);

  const loadReport = useCallback(async () => {
    setLoading(true);
    try {
      const effectivePreset =
        reportType === "custom" ? "custom" : dateFilter.preset;
      const qs = new URLSearchParams({
        reportType,
        preset: effectivePreset,
        from: dateFilter.from,
        to: dateFilter.to,
        machineId,
        includeSample: includeSample ? "true" : "false",
      });
      const res = await fetch(`/api/reports?${qs.toString()}`, {
        cache: "no-store",
      });
      if (res.ok) {
        const json = (await res.json()) as ReportPayload;
        setReport(json);
      }
    } finally {
      setLoading(false);
    }
  }, [reportType, dateFilter, machineId, includeSample]);

  useEffect(() => {
    let cancelled = false;
    fetch(`/api/machines?includeSample=${includeSample ? "true" : "false"}`, {
      cache: "no-store",
    })
      .then((res) => (res.ok ? res.json() : null))
      .then((json) => {
        if (!cancelled && json) setMachines(json.machines ?? []);
      });
    return () => {
      cancelled = true;
    };
  }, [includeSample]);

  useEffect(() => {
    let cancelled = false;
    const effectivePreset =
      reportType === "custom" ? "custom" : dateFilter.preset;
    const qs = new URLSearchParams({
      reportType,
      preset: effectivePreset,
      from: dateFilter.from,
      to: dateFilter.to,
      machineId,
      includeSample: includeSample ? "true" : "false",
    });
    fetch(`/api/reports?${qs.toString()}`, { cache: "no-store" })
      .then((res) => (res.ok ? res.json() : null))
      .then((json: ReportPayload | null) => {
        if (!cancelled && json) setReport(json);
      })
      .finally(() => {
        if (!cancelled) setLoading(false);
      });
    return () => {
      cancelled = true;
    };
  }, [reportType, dateFilter, machineId, includeSample]);

  const handleReportTypeChange = (nextType: ReportType) => {
    setReportType(nextType);
    if (nextType === "hourly") {
      setDateFilter((prev) => ({ ...prev, preset: "today" }));
    } else if (nextType === "weekly") {
      setDateFilter((prev) => ({ ...prev, preset: "7d" }));
    } else if (nextType === "monthly") {
      setDateFilter((prev) => ({ ...prev, preset: "30d" }));
    } else if (nextType === "custom") {
      const today = new Date().toISOString().slice(0, 10);
      setDateFilter((prev) => ({
        preset: "custom",
        from: prev.from || today,
        to: prev.to || today,
      }));
    }
  };

  const buildExportUrl = (format: "xlsx" | "csv" | "pdf") => {
    const effectivePreset =
      reportType === "custom" ? "custom" : dateFilter.preset;
    const qs = new URLSearchParams({
      format,
      reportType,
      preset: effectivePreset,
      from: dateFilter.from,
      to: dateFilter.to,
      machineId,
      includeSample: includeSample ? "true" : "false",
    });
    return `/api/reports/export?${qs.toString()}`;
  };

  const gradeCodes = report?.gradeBreakdown.map((g) => g.code) ?? [];

  return (
    <div className="space-y-6">
      <div className="flex flex-col gap-4 lg:flex-row lg:items-center lg:justify-between">
        <div>
          <h1 className="text-xl font-semibold tracking-tight text-slate-900">
            Production Analytics &amp; Reports
          </h1>
          <p className="mt-0.5 text-xs text-slate-500">
            Generate filtered production, grade, weight, and running-hour reports with Excel, CSV, and PDF exports.
          </p>
        </div>

        <div className="grid grid-cols-3 sm:flex sm:flex-wrap items-center gap-2">
          <Button variant="outline" size="sm" asChild className="w-full sm:w-auto">
            <a href={buildExportUrl("xlsx")} download>
              <FileSpreadsheet className="h-4 w-4 text-emerald-700 shrink-0" />
              <span className="truncate">Excel</span>
            </a>
          </Button>
          <Button variant="outline" size="sm" asChild className="w-full sm:w-auto">
            <a href={buildExportUrl("csv")} download>
              <Download className="h-4 w-4 text-blue-600 shrink-0" />
              <span className="truncate">CSV</span>
            </a>
          </Button>
          <Button size="sm" asChild className="w-full sm:w-auto">
            <a href={buildExportUrl("pdf")} download>
              <FileText className="h-4 w-4 shrink-0" />
              <span className="truncate">PDF</span>
            </a>
          </Button>
        </div>
      </div>

      {/* Filter Toolbar */}
      <Card>
        <CardContent className="p-4 flex flex-col gap-3 lg:flex-row lg:items-end lg:justify-between">
          <div className="flex flex-col sm:flex-row sm:flex-wrap sm:items-end gap-3 w-full lg:w-auto">
            <div className="w-full sm:w-auto">
              <label className="block text-[11px] font-medium text-slate-500 mb-1">
                Report Dimension
              </label>
              <Select
                value={reportType}
                onChange={(e) => handleReportTypeChange(e.target.value as ReportType)}
                className="w-full sm:w-52 text-xs"
              >
                {REPORT_TYPES.map((rt) => (
                  <option key={rt.value} value={rt.value}>
                    {rt.label}
                  </option>
                ))}
              </Select>
            </div>

            <div className="w-full sm:w-auto">
              <label className="block text-[11px] font-medium text-slate-500 mb-1">
                Machine Scope
              </label>
              <Select
                value={machineId}
                onChange={(e) => setMachineId(e.target.value)}
                className="w-full sm:w-56 text-xs"
              >
                <option value="all">All Registered Machines</option>
                {machines.map((m) => (
                  <option key={m.machine_id} value={m.machine_id}>
                    {m.name} ({m.machine_id})
                  </option>
                ))}
              </Select>
            </div>

            <div className="w-full sm:w-auto">
              <label className="block text-[11px] font-medium text-slate-500 mb-1">
                Reporting Period
              </label>
              <DateFilterBar value={dateFilter} onChange={setDateFilter} />
            </div>
          </div>

          <div className="flex flex-wrap items-center gap-2 w-full sm:w-auto justify-end">
            <Button
              type="button"
              variant={includeSample ? "secondary" : "outline"}
              size="sm"
              onClick={() => setIncludeSample((v) => !v)}
            >
              {includeSample ? "Include Sample: YES" : "Production Only"}
            </Button>
            <Button type="button" variant="outline" size="sm" onClick={loadReport}>
              <RefreshCw className="h-3.5 w-3.5" />
              Refresh
            </Button>
          </div>
        </CardContent>
      </Card>

      {/* Export Metadata Summary Header */}
      {report && (
        <div className="grid grid-cols-1 gap-3 rounded-lg border border-slate-200 bg-white p-4 text-xs sm:grid-cols-4">
          <div>
            <span className="text-slate-500">Machine Name</span>
            <div className="mt-0.5 font-semibold text-slate-900">{report.machineName}</div>
          </div>
          <div>
            <span className="text-slate-500">Reporting Period</span>
            <div className="mt-0.5 font-semibold text-slate-900">{report.reportingPeriod}</div>
          </div>
          <div>
            <span className="text-slate-500">Generated Timestamp (UTC)</span>
            <div className="mt-0.5 font-mono text-slate-800">
              {report.generatedAt.replace("T", " ").slice(0, 19)} UTC
            </div>
          </div>
          <div className="flex items-center sm:justify-end">
            <span className="inline-flex items-center gap-1.5 rounded bg-slate-100 px-2.5 py-1 text-[11px] font-medium text-slate-700">
              <Printer className="h-3.5 w-3.5" />
              Included in Excel / CSV / PDF headers
            </span>
          </div>
        </div>
      )}

      {/* Summary KPIs */}
      {report && (
        <div className="grid grid-cols-2 gap-3 sm:grid-cols-5">
          <SummaryBox label="Total Detected" value={report.summary.total_detected.toLocaleString()} />
          <SummaryBox label="Good Cashews" value={report.summary.good_count.toLocaleString()} accent="text-emerald-700" />
          <SummaryBox label="Rejected Cashews" value={report.summary.rejected_count.toLocaleString()} accent="text-red-700" />
          <SummaryBox label="Total Weight" value={kg(report.summary.total_weight_kg, 3, true)} />
          <SummaryBox label="Running / Downtime" value={`${report.summary.running_hours.toFixed(2)}h / ${report.summary.downtime_hours.toFixed(2)}h`} />
        </div>
      )}

      {/* Visualization Chart */}
      <Card className="min-w-0">
        <CardHeader>
          <CardTitle>
            {REPORT_TYPES.find((r) => r.value === reportType)?.label ?? "Report Chart"}
          </CardTitle>
          <CardDescription>
            Visual summary for {report?.machineName ?? "selected scope"}
          </CardDescription>
        </CardHeader>
        <CardContent className="h-64 sm:h-72">
          {loading || !report ? (
            <div className="flex h-full items-center justify-center text-xs text-slate-400">
              Generating report...
            </div>
          ) : reportType === "grade" ? (
            report.gradeBreakdown.some((g) => g.count > 0) ? (
              <ResponsiveContainer width="100%" height="100%">
                <BarChart data={report.gradeBreakdown}>
                  <CartesianGrid strokeDasharray="3 3" stroke="#e2e8f0" vertical={false} />
                  <XAxis dataKey="code" tick={{ fontSize: 11, fill: "#64748b" }} />
                  <YAxis tick={{ fontSize: 11, fill: "#64748b" }} />
                  <Tooltip contentStyle={{ fontSize: "12px", borderColor: "#e2e8f0" }} />
                  <Bar dataKey="count" name="Cashews">
                    {report.gradeBreakdown.map((g) => (
                      <Cell key={g.code} fill={g.color} />
                    ))}
                  </Bar>
                </BarChart>
              </ResponsiveContainer>
            ) : (
              <EmptyReportChart />
            )
          ) : reportType === "machine" ? (
            report.machineBreakdown.length > 0 ? (
              <ResponsiveContainer width="100%" height="100%">
                <BarChart data={report.machineBreakdown}>
                  <CartesianGrid strokeDasharray="3 3" stroke="#e2e8f0" vertical={false} />
                  <XAxis dataKey="name" tick={{ fontSize: 11, fill: "#64748b" }} />
                  <YAxis tick={{ fontSize: 11, fill: "#64748b" }} />
                  <Tooltip contentStyle={{ fontSize: "12px", borderColor: "#e2e8f0" }} />
                  <Legend wrapperStyle={{ fontSize: "12px" }} />
                  <Bar dataKey="good_count" name="Good" fill="#16a34a" />
                  <Bar dataKey="undefined_count" name="Undefined" fill="#f59e0b" />
                  <Bar dataKey="rejected_count" name="Rejected" fill="#dc2626" />
                </BarChart>
              </ResponsiveContainer>
            ) : (
              <EmptyReportChart />
            )
          ) : report.timeSeries.length > 0 ? (
            <ResponsiveContainer width="100%" height="100%">
              <BarChart data={report.timeSeries}>
                <CartesianGrid strokeDasharray="3 3" stroke="#e2e8f0" vertical={false} />
                <XAxis dataKey="label" tick={{ fontSize: 11, fill: "#64748b" }} />
                <YAxis tick={{ fontSize: 11, fill: "#64748b" }} />
                <Tooltip contentStyle={{ fontSize: "12px", borderColor: "#e2e8f0" }} />
                <Legend wrapperStyle={{ fontSize: "12px" }} />
                {reportType === "weight" ? (
                  <>
                    <Bar dataKey="good_weight_kg" name="Good Weight (kg)" stackId="w" fill="#16a34a" />
                    <Bar dataKey="undefined_weight_kg" name="Undef Weight (kg)" stackId="w" fill="#f59e0b" />
                    <Bar dataKey="rejected_weight_kg" name="Rejected Weight (kg)" stackId="w" fill="#dc2626" />
                  </>
                ) : reportType === "running_hours" ? (
                  <>
                    <Bar dataKey="running_hours" name="Running Hours" fill="#2563eb" />
                    <Bar dataKey="downtime_hours" name="Downtime Hours" fill="#cbd5e1" />
                  </>
                ) : (
                  <>
                    <Bar dataKey="good_count" name="Good" stackId="a" fill="#16a34a" />
                    <Bar dataKey="undefined_count" name="Undefined" stackId="a" fill="#f59e0b" />
                    <Bar dataKey="rejected_count" name="Rejected" stackId="a" fill="#dc2626" />
                  </>
                )}
              </BarChart>
            </ResponsiveContainer>
          ) : (
            <EmptyReportChart />
          )}
        </CardContent>
      </Card>

      {/* Data Table */}
      <Card>
        <CardHeader>
          <CardTitle>Detailed Report Table</CardTitle>
        </CardHeader>
        <CardContent className="p-0">
          {!report ? null : reportType === "grade" ? (
            <Table>
              <TableHeader>
                <TableRow>
                  <TableHead>Grade Code</TableHead>
                  <TableHead>Grade Name</TableHead>
                  <TableHead>Category</TableHead>
                  <TableHead className="text-right">Detected Count</TableHead>
                  <TableHead className="text-right">Share (%)</TableHead>
                </TableRow>
              </TableHeader>
              <TableBody>
                {report.gradeBreakdown.map((g) => (
                  <TableRow key={g.code}>
                    <TableCell className="font-mono text-xs font-semibold">
                      <span
                        className="mr-2 inline-block h-2 w-2 rounded-full"
                        style={{ backgroundColor: g.color }}
                      />
                      {g.code}
                    </TableCell>
                    <TableCell className="text-xs">{g.name}</TableCell>
                    <TableCell className="text-xs capitalize">{g.category}</TableCell>
                    <TableCell className="text-right tabular-nums text-xs font-medium">
                      {g.count.toLocaleString()}
                    </TableCell>
                    <TableCell className="text-right tabular-nums text-xs">
                      {g.percentage.toFixed(2)}%
                    </TableCell>
                  </TableRow>
                ))}
              </TableBody>
            </Table>
          ) : reportType === "machine" ? (
            <Table>
              <TableHeader>
                <TableRow>
                  <TableHead>Machine Name</TableHead>
                  <TableHead>Machine ID</TableHead>
                  <TableHead>Factory</TableHead>
                  <TableHead className="text-right">Running Hrs</TableHead>
                  <TableHead className="text-right">Downtime Hrs</TableHead>
                  <TableHead className="text-right">Total Detected</TableHead>
                  <TableHead className="text-right">Good</TableHead>
                  <TableHead className="text-right">Rejected</TableHead>
                  <TableHead className="text-right">Total Weight (kg)</TableHead>
                </TableRow>
              </TableHeader>
              <TableBody>
                {report.machineBreakdown.length === 0 ? (
                  <TableRow>
                    <TableCell colSpan={9} className="py-8 text-center text-xs text-slate-400">
                      No machines found for this filter.
                    </TableCell>
                  </TableRow>
                ) : (
                  report.machineBreakdown.map((m) => (
                    <TableRow key={m.machine_id}>
                      <TableCell className="text-xs font-medium text-slate-900">{m.name}</TableCell>
                      <TableCell className="font-mono text-xs">{m.machine_id}</TableCell>
                      <TableCell className="text-xs">{m.factory_name || "—"}</TableCell>
                      <TableCell className="text-right tabular-nums text-xs">{m.running_hours.toFixed(2)}</TableCell>
                      <TableCell className="text-right tabular-nums text-xs">{m.downtime_hours.toFixed(2)}</TableCell>
                      <TableCell className="text-right tabular-nums text-xs font-medium">{m.total_detected.toLocaleString()}</TableCell>
                      <TableCell className="text-right tabular-nums text-xs text-emerald-700">{m.good_count.toLocaleString()}</TableCell>
                      <TableCell className="text-right tabular-nums text-xs text-red-700">{m.rejected_count.toLocaleString()}</TableCell>
                      <TableCell className="text-right tabular-nums text-xs font-medium">{kg(m.total_weight_kg, 3)}</TableCell>
                    </TableRow>
                  ))
                )}
              </TableBody>
            </Table>
          ) : (
            <Table>
              <TableHeader>
                <TableRow>
                  <TableHead>Period (UTC)</TableHead>
                  <TableHead className="text-right">Detected</TableHead>
                  <TableHead className="text-right">Good</TableHead>
                  <TableHead className="text-right">Undef</TableHead>
                  <TableHead className="text-right">Rejected</TableHead>
                  <TableHead className="text-right">Total Wt (kg)</TableHead>
                  <TableHead className="text-right">Run Hrs</TableHead>
                  {gradeCodes.map((code) => (
                    <TableHead key={code} className="text-right">
                      {code}
                    </TableHead>
                  ))}
                </TableRow>
              </TableHeader>
              <TableBody>
                {report.timeSeries.length === 0 ? (
                  <TableRow>
                    <TableCell colSpan={7 + gradeCodes.length} className="py-8 text-center text-xs text-slate-400">
                      No telemetry records found for this reporting period.
                    </TableCell>
                  </TableRow>
                ) : (
                  report.timeSeries.map((r) => (
                    <TableRow key={r.bucket}>
                      <TableCell className="font-mono text-xs">{r.label}</TableCell>
                      <TableCell className="text-right tabular-nums text-xs font-medium">
                        {r.total_detected.toLocaleString()}
                      </TableCell>
                      <TableCell className="text-right tabular-nums text-xs text-emerald-700">
                        {r.good_count.toLocaleString()}
                      </TableCell>
                      <TableCell className="text-right tabular-nums text-xs text-amber-700">
                        {r.undefined_count.toLocaleString()}
                      </TableCell>
                      <TableCell className="text-right tabular-nums text-xs text-red-700">
                        {r.rejected_count.toLocaleString()}
                      </TableCell>
                      <TableCell className="text-right tabular-nums text-xs font-medium">
                        {kg(r.total_weight_kg, 3)}
                      </TableCell>
                      <TableCell className="text-right tabular-nums text-xs">
                        {r.running_hours.toFixed(2)}
                      </TableCell>
                      {gradeCodes.map((code) => (
                        <TableCell key={code} className="text-right tabular-nums text-xs text-slate-600">
                          {(r.grade_counts[code] ?? 0).toLocaleString()}
                        </TableCell>
                      ))}
                    </TableRow>
                  ))
                )}
              </TableBody>
            </Table>
          )}
        </CardContent>
      </Card>
    </div>
  );
}

function SummaryBox({
  label,
  value,
  accent = "text-slate-900",
}: {
  label: string;
  value: string;
  accent?: string;
}) {
  return (
    <Card>
      <CardContent className="p-3.5">
        <div className="text-[11px] font-medium text-slate-500">{label}</div>
        <div className={`mt-1 text-lg font-semibold tabular-nums ${accent}`}>
          {value}
        </div>
      </CardContent>
    </Card>
  );
}

function EmptyReportChart() {
  return (
    <div className="flex h-full items-center justify-center text-xs text-slate-400">
      No data available for the selected filters.
    </div>
  );
}
