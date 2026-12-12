"use client";

import { kg } from "@/lib/utils";
import React, { useCallback, useEffect, useMemo, useState } from "react";
import Link from "next/link";
import {
  ArrowLeft,
  Clock,
  Cpu,
  FileBarChart2,
  HeartPulse,
  KeyRound,
  RefreshCw,
  Scale,
  ShieldAlert,
} from "lucide-react";
import {
  Area,
  AreaChart,
  Bar,
  BarChart,
  CartesianGrid,
  Cell,
  Legend,
  Pie,
  PieChart,
  ResponsiveContainer,
  Tooltip,
  XAxis,
  YAxis,
} from "recharts";
import { DateFilterBar, type DateFilterValue } from "@/components/date-filter-bar";
import {
  KeyRevealPanel,
  type IssuedCredentialResult,
} from "@/components/key-reveal-panel";
import { OnlineStatusBadge, OperatingStatusBadge } from "@/components/status-badges";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import {
  Card,
  CardContent,
  CardDescription,
  CardHeader,
  CardTitle,
} from "@/components/ui/card";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog";
import {
  Table,
  TableBody,
  TableCell,
  TableHead,
  TableHeader,
  TableRow,
} from "@/components/ui/table";
import { Tabs, TabsContent, TabsList, TabsTrigger } from "@/components/ui/tabs";
import { useRealtimeRefresh } from "@/hooks/use-realtime-refresh";
import { formatRelativeTime } from "@/lib/status";
import type { MachineDetailPayload } from "@/lib/types";

export function MachineDetailView({ machineId }: { machineId: string }) {
  const [dateFilter, setDateFilter] = useState<DateFilterValue>({
    preset: "today",
    from: "",
    to: "",
  });
  const [data, setData] = useState<MachineDetailPayload | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [regeneratedCred, setRegeneratedCred] = useState<IssuedCredentialResult | null>(
    null
  );
  const [busy, setBusy] = useState(false);

  const fetchDetail = useCallback(async () => {
    try {
      const qs = new URLSearchParams({
        preset: dateFilter.preset,
        from: dateFilter.from,
        to: dateFilter.to,
      });
      const res = await fetch(
        `/api/machines/${encodeURIComponent(machineId)}?${qs.toString()}`,
        { cache: "no-store" }
      );
      if (!res.ok) {
        const j = await res.json().catch(() => ({}));
        throw new Error(j.error || "Failed to load machine");
      }
      const json = (await res.json()) as MachineDetailPayload;
      setData(json);
      setError(null);
    } catch (err) {
      setError(err instanceof Error ? err.message : "Failed to load machine");
    } finally {
      setLoading(false);
    }
  }, [machineId, dateFilter]);

  useEffect(() => {
    let cancelled = false;
    const qs = new URLSearchParams({
      preset: dateFilter.preset,
      from: dateFilter.from,
      to: dateFilter.to,
    });
    fetch(`/api/machines/${encodeURIComponent(machineId)}?${qs.toString()}`, {
      cache: "no-store",
    })
      .then(async (res) => {
        if (!res.ok) {
          const j = await res.json().catch(() => ({}));
          throw new Error(j.error || "Failed to load machine");
        }
        return (await res.json()) as MachineDetailPayload;
      })
      .then((json) => {
        if (!cancelled) {
          setData(json);
          setError(null);
        }
      })
      .catch((err) => {
        if (!cancelled) {
          setError(err instanceof Error ? err.message : "Failed to load machine");
        }
      })
      .finally(() => {
        if (!cancelled) setLoading(false);
      });
    return () => {
      cancelled = true;
    };
  }, [machineId, dateFilter]);

  useRealtimeRefresh(fetchDetail, 10000);

  // Dynamic grade list combining configured grade_definitions + any historical grade keys
  const dynamicGrades = useMemo(() => {
    if (!data) return [];
    const seen = new Set<string>();
    const list: Array<{
      code: string;
      name: string;
      category: string;
      color: string;
      count: number;
    }> = [];

    for (const g of data.grades) {
      const count = data.machine.grade_counts[g.code] ?? 0;
      if (!g.is_active && count === 0) continue;
      seen.add(g.code);
      list.push({
        code: g.code,
        name: g.name,
        category: g.category,
        color: g.color,
        count,
      });
    }

    for (const [code, count] of Object.entries(data.machine.grade_counts)) {
      if (!seen.has(code)) {
        list.push({
          code,
          name: code,
          category: "good",
          color: "#64748b",
          count,
        });
      }
    }

    return list;
  }, [data]);

  const goodVsRejectedData = useMemo(() => {
    if (!data) return [];
    return [
      { name: "Good Cashews", value: data.machine.good_count, color: "#16a34a" },
      { name: "Undefined Cashews", value: data.machine.undefined_count, color: "#f59e0b" },
      { name: "Rejected Cashews", value: data.machine.rejected_count, color: "#dc2626" },
    ].filter((x) => x.value > 0);
  }, [data]);

  const weightDistributionData = useMemo(() => {
    if (!data) return [];
    return [
      { name: "Good Weight (kg)", weight: data.machine.good_weight_kg, color: "#16a34a" },
      { name: "Undefined Weight (kg)", weight: data.machine.undefined_weight_kg, color: "#f59e0b" },
      { name: "Rejected Weight (kg)", weight: data.machine.rejected_weight_kg, color: "#dc2626" },
    ];
  }, [data]);

  const handleRegenerateKey = async () => {
    setBusy(true);
    try {
      const res = await fetch(
        `/api/machines/${encodeURIComponent(machineId)}/keys/regenerate`,
        { method: "POST" }
      );
      const json = await res.json();
      if (!res.ok) {
        alert(json.error || "Failed to regenerate API key");
        return;
      }
      setRegeneratedCred(json as IssuedCredentialResult);
      fetchDetail();
    } finally {
      setBusy(false);
    }
  };

  const handleRevokeKey = async () => {
    if (!confirm(`Revoke active API key(s) for ${machineId}?`)) return;
    setBusy(true);
    try {
      const res = await fetch(
        `/api/machines/${encodeURIComponent(machineId)}/keys/revoke`,
        { method: "POST" }
      );
      if (!res.ok) {
        const j = await res.json().catch(() => ({}));
        alert(j.error || "Failed to revoke API key");
        return;
      }
      fetchDetail();
    } finally {
      setBusy(false);
    }
  };

  if (loading && !data) {
    return (
      <div className="py-16 text-center text-sm text-slate-500">
        Loading machine telemetry dashboard...
      </div>
    );
  }

  if (error || !data) {
    return (
      <div className="space-y-4">
        <Link
          href="/"
          className="inline-flex items-center gap-1.5 text-xs font-medium text-blue-600 hover:underline"
        >
          <ArrowLeft className="h-3.5 w-3.5" />
          Back to Fleet Overview
        </Link>
        <div className="rounded-md border border-red-200 bg-red-50 p-4 text-sm text-red-700">
          {error ?? "Machine not found."}
        </div>
      </div>
    );
  }

  const m = data.machine;

  return (
    <div className="space-y-6">
      {/* Header & Controls */}
      <div className="flex flex-col gap-4 lg:flex-row lg:items-center lg:justify-between">
        <div className="space-y-1">
          <Link
            href="/"
            className="inline-flex items-center gap-1 text-xs font-medium text-slate-500 hover:text-slate-900"
          >
            <ArrowLeft className="h-3.5 w-3.5" />
            Fleet Overview
          </Link>
          <div className="flex flex-wrap items-center gap-2.5">
            <h1 className="text-xl font-semibold tracking-tight text-slate-900">
              {m.name}
            </h1>
            <span className="rounded border border-slate-200 bg-slate-100 px-2 py-0.5 font-mono text-xs text-slate-700">
              {m.machine_id}
            </span>
            <OnlineStatusBadge
              status={m.online_status}
              ageSeconds={m.heartbeat_age_seconds}
            />
            <OperatingStatusBadge
              operatingStatus={m.operating_status}
              onlineStatus={m.online_status}
            />
          </div>
          <p className="text-xs text-slate-500">
            {m.factory_name || "Unassigned Factory"}
            {m.location ? ` · ${m.location}` : ""} · Period: {data.dateRange.label}
          </p>
        </div>

        <div className="flex flex-col sm:flex-row sm:flex-wrap sm:items-center gap-2">
          <DateFilterBar value={dateFilter} onChange={setDateFilter} />
          <div className="flex items-center gap-2">
            <Button variant="outline" size="sm" onClick={fetchDetail}>
              <RefreshCw className="h-3.5 w-3.5" />
            </Button>
            <Button variant="outline" size="sm" asChild className="flex-1 sm:flex-none">
              <Link href={`/reports?machineId=${encodeURIComponent(m.machine_id)}`}>
                <FileBarChart2 className="h-3.5 w-3.5" />
                Export Reports
              </Link>
            </Button>
          </div>
        </div>
      </div>

      {/* Machine Information & API Credentials Card */}
      <div className="grid grid-cols-1 gap-4 lg:grid-cols-3">
        <Card className="lg:col-span-2">
          <CardHeader>
            <CardTitle className="flex items-center gap-2">
              <Cpu className="h-4 w-4 text-blue-600" />
              Machine Information
            </CardTitle>
          </CardHeader>
          <CardContent className="grid grid-cols-2 gap-4 sm:grid-cols-4 text-xs">
            <InfoItem label="PC / Machine Name" value={m.name} />
            <InfoItem label="Machine ID" value={m.machine_id} mono />
            <InfoItem
              label="Online / Offline"
              value={
                <OnlineStatusBadge
                  status={m.online_status}
                  ageSeconds={m.heartbeat_age_seconds}
                />
              }
            />
            <InfoItem
              label="Operating State"
              value={
                <OperatingStatusBadge
                  operatingStatus={m.operating_status}
                  onlineStatus={m.online_status}
                />
              }
            />
            <InfoItem
              label="Last Heartbeat"
              value={
                m.last_heartbeat_at
                  ? `${formatRelativeTime(m.last_heartbeat_at)} (${new Date(m.last_heartbeat_at).toISOString().slice(11, 19)} UTC)`
                  : "Never"
              }
            />
            <InfoItem
              label="Software Version"
              value={m.software_version || "Not reported"}
              mono
            />
            <InfoItem
              label="AI Model Version"
              value={m.ai_model_version || "Not reported"}
              mono
            />
            <InfoItem
              label="Latest Throughput"
              value={`${m.latest_fps.toFixed(1)} FPS`}
              mono
            />
          </CardContent>
        </Card>

        <Card>
          <CardHeader>
            <CardTitle className="flex items-center gap-2">
              <KeyRound className="h-4 w-4 text-slate-700" />
              API Credentials
            </CardTitle>
            <CardDescription>
              Hashed credentials only — raw keys are never stored.
            </CardDescription>
          </CardHeader>
          <CardContent className="space-y-3 text-xs">
            <div className="flex items-center justify-between rounded-md border border-slate-200 bg-slate-50 px-3 py-2">
              <div>
                <div className="text-slate-500">Active Key Prefix</div>
                <div className="font-mono font-semibold text-slate-900">
                  {m.active_key_prefix ? `${m.active_key_prefix}...` : "No active key"}
                </div>
              </div>
              <Badge variant={m.has_active_key ? "online" : "offline"}>
                {m.has_active_key ? "Active" : "Revoked / None"}
              </Badge>
            </div>
            <div className="flex items-center gap-2">
              <Button
                type="button"
                size="sm"
                variant="outline"
                disabled={busy}
                onClick={handleRegenerateKey}
                className="flex-1"
              >
                <KeyRound className="h-3.5 w-3.5" />
                Regenerate Key
              </Button>
              <Button
                type="button"
                size="sm"
                variant="outline"
                disabled={busy || !m.has_active_key}
                onClick={handleRevokeKey}
                className="text-red-600 hover:text-red-700 hover:bg-red-50"
              >
                <ShieldAlert className="h-3.5 w-3.5" />
                Revoke
              </Button>
            </div>
          </CardContent>
        </Card>
      </div>

      {/* Production Statistics */}
      <div className="grid grid-cols-2 gap-3 sm:grid-cols-3 lg:grid-cols-5">
        <StatTile label="Total Cashews Detected" value={m.total_detected.toLocaleString()} />
        <StatTile
          label="Good Cashews"
          value={m.good_count.toLocaleString()}
          accent="text-emerald-700"
        />
        <StatTile
          label="Undefined Cashews"
          value={m.undefined_count.toLocaleString()}
          accent="text-amber-700"
        />
        <StatTile
          label="Rejected Cashews"
          value={m.rejected_count.toLocaleString()}
          accent="text-red-700"
        />
        <StatTile
          label="Total Weight (kg)"
          value={kg(m.total_weight_kg, 3, true)}
          icon={<Scale className="h-3.5 w-3.5 text-blue-600" />}
        />
        <StatTile
          label="Good Weight (kg)"
          value={kg(m.good_weight_kg, 3, true)}
          accent="text-emerald-700"
        />
        <StatTile
          label="Undefined Weight (kg)"
          value={kg(m.undefined_weight_kg, 3, true)}
          accent="text-amber-700"
        />
        <StatTile
          label="Rejected Weight (kg)"
          value={kg(m.rejected_weight_kg, 3, true)}
          accent="text-red-700"
        />
        <StatTile
          label="Actual Running Hours"
          value={`${m.running_hours.toFixed(2)} hrs`}
          icon={<Clock className="h-3.5 w-3.5 text-blue-600" />}
        />
        <StatTile
          label="Downtime"
          value={`${m.downtime_hours.toFixed(2)} hrs`}
          accent="text-slate-700"
        />
      </div>

      {/* Dynamic Configurable Grade Counts */}
      <Card>
        <CardHeader className="flex flex-row items-center justify-between">
          <div>
            <CardTitle>Individual Cashew Grade Counts</CardTitle>
            <CardDescription>
              Dynamically populated from configured grade definitions (no fixed grade list)
            </CardDescription>
          </div>
          <Link
            href="/settings"
            className="text-xs font-medium text-blue-600 hover:underline"
          >
            Configure Grades
          </Link>
        </CardHeader>
        <CardContent>
          {dynamicGrades.length === 0 ? (
            <p className="text-xs text-slate-500">No grades configured.</p>
          ) : (
            <div className="grid grid-cols-2 gap-3 sm:grid-cols-3 md:grid-cols-5">
              {dynamicGrades.map((g) => (
                <div
                  key={g.code}
                  className="rounded-md border border-slate-200 bg-slate-50/70 p-3"
                >
                  <div className="flex items-center justify-between">
                    <span className="inline-flex items-center gap-1.5 text-xs font-semibold text-slate-900">
                      <span
                        className="h-2 w-2 rounded-full"
                        style={{ backgroundColor: g.color }}
                      />
                      {g.code}
                    </span>
                    <span className="text-[10px] uppercase text-slate-400">
                      {g.category}
                    </span>
                  </div>
                  <div className="mt-1 text-lg font-semibold tabular-nums text-slate-900">
                    {g.count.toLocaleString()}
                  </div>
                  <div className="truncate text-[11px] text-slate-500" title={g.name}>
                    {g.name}
                  </div>
                </div>
              ))}
            </div>
          )}
        </CardContent>
      </Card>

      {/* 6 Required Charts */}
      <div className="grid grid-cols-1 gap-4 lg:grid-cols-2">
        {/* 1. Hourly Production */}
        <Card className="min-w-0">
          <CardHeader>
            <CardTitle>Hourly Production</CardTitle>
            <CardDescription>Detected counts grouped by UTC hour</CardDescription>
          </CardHeader>
          <CardContent className="h-60 sm:h-68">
            {data.hourlyChart.length > 0 ? (
              <ResponsiveContainer width="100%" height="100%">
                <BarChart data={data.hourlyChart}>
                  <CartesianGrid strokeDasharray="3 3" stroke="#e2e8f0" vertical={false} />
                  <XAxis dataKey="label" tick={{ fontSize: 11, fill: "#64748b" }} />
                  <YAxis tick={{ fontSize: 11, fill: "#64748b" }} />
                  <Tooltip contentStyle={{ fontSize: "12px", borderColor: "#e2e8f0" }} />
                  <Legend wrapperStyle={{ fontSize: "12px" }} />
                  <Bar dataKey="good_count" name="Good" stackId="a" fill="#16a34a" />
                  <Bar dataKey="undefined_count" name="Undefined" stackId="a" fill="#f59e0b" />
                  <Bar dataKey="rejected_count" name="Rejected" stackId="a" fill="#dc2626" />
                </BarChart>
              </ResponsiveContainer>
            ) : (
              <EmptyChart />
            )}
          </CardContent>
        </Card>

        {/* 2. Daily Production */}
        <Card className="min-w-0">
          <CardHeader>
            <CardTitle>Daily Production</CardTitle>
            <CardDescription>Daily total detected vs good cashew output</CardDescription>
          </CardHeader>
          <CardContent className="h-60 sm:h-68">
            {data.dailyChart.length > 0 ? (
              <ResponsiveContainer width="100%" height="100%">
                <AreaChart data={data.dailyChart}>
                  <CartesianGrid strokeDasharray="3 3" stroke="#e2e8f0" vertical={false} />
                  <XAxis dataKey="label" tick={{ fontSize: 11, fill: "#64748b" }} />
                  <YAxis tick={{ fontSize: 11, fill: "#64748b" }} />
                  <Tooltip contentStyle={{ fontSize: "12px", borderColor: "#e2e8f0" }} />
                  <Legend wrapperStyle={{ fontSize: "12px" }} />
                  <Area
                    type="monotone"
                    dataKey="total_detected"
                    name="Total Detected"
                    stroke="#2563eb"
                    fill="#dbeafe"
                  />
                  <Area
                    type="monotone"
                    dataKey="good_count"
                    name="Good"
                    stroke="#16a34a"
                    fill="#dcfce7"
                  />
                </AreaChart>
              </ResponsiveContainer>
            ) : (
              <EmptyChart />
            )}
          </CardContent>
        </Card>

        {/* 3. Grade-wise Cashew Counts */}
        <Card className="min-w-0">
          <CardHeader>
            <CardTitle>Grade-Wise Cashew Counts</CardTitle>
            <CardDescription>Breakdown across configured grades</CardDescription>
          </CardHeader>
          <CardContent className="h-60 sm:h-68">
            {dynamicGrades.some((g) => g.count > 0) ? (
              <ResponsiveContainer width="100%" height="100%">
                <BarChart data={dynamicGrades}>
                  <CartesianGrid strokeDasharray="3 3" stroke="#e2e8f0" vertical={false} />
                  <XAxis dataKey="code" tick={{ fontSize: 11, fill: "#64748b" }} />
                  <YAxis tick={{ fontSize: 11, fill: "#64748b" }} />
                  <Tooltip contentStyle={{ fontSize: "12px", borderColor: "#e2e8f0" }} />
                  <Bar dataKey="count" name="Detected Count">
                    {dynamicGrades.map((g) => (
                      <Cell key={g.code} fill={g.color} />
                    ))}
                  </Bar>
                </BarChart>
              </ResponsiveContainer>
            ) : (
              <EmptyChart />
            )}
          </CardContent>
        </Card>

        {/* 4. Good vs Rejected Distribution */}
        <Card className="min-w-0">
          <CardHeader>
            <CardTitle>Good vs Rejected Distribution</CardTitle>
            <CardDescription>Quality classification share</CardDescription>
          </CardHeader>
          <CardContent className="h-60 sm:h-68">
            {goodVsRejectedData.length > 0 ? (
              <ResponsiveContainer width="100%" height="100%">
                <PieChart>
                  <Pie
                    data={goodVsRejectedData}
                    dataKey="value"
                    nameKey="name"
                    cx="50%"
                    cy="50%"
                    innerRadius={55}
                    outerRadius={88}
                    paddingAngle={2}
                  >
                    {goodVsRejectedData.map((entry) => (
                      <Cell key={entry.name} fill={entry.color} />
                    ))}
                  </Pie>
                  <Tooltip contentStyle={{ fontSize: "12px", borderColor: "#e2e8f0" }} />
                  <Legend wrapperStyle={{ fontSize: "12px" }} />
                </PieChart>
              </ResponsiveContainer>
            ) : (
              <EmptyChart />
            )}
          </CardContent>
        </Card>

        {/* 5. Weight Distribution */}
        <Card className="min-w-0">
          <CardHeader>
            <CardTitle>Weight Distribution (kg)</CardTitle>
            <CardDescription>Processed weight across good, undefined, and rejected streams</CardDescription>
          </CardHeader>
          <CardContent className="h-60 sm:h-68">
            {(m.total_weight_kg ?? 0) > 0 ? (
              <ResponsiveContainer width="100%" height="100%">
                <BarChart data={weightDistributionData}>
                  <CartesianGrid strokeDasharray="3 3" stroke="#e2e8f0" vertical={false} />
                  <XAxis dataKey="name" tick={{ fontSize: 11, fill: "#64748b" }} />
                  <YAxis tick={{ fontSize: 11, fill: "#64748b" }} />
                  <Tooltip contentStyle={{ fontSize: "12px", borderColor: "#e2e8f0" }} />
                  <Bar dataKey="weight" name="Weight (kg)">
                    {weightDistributionData.map((w) => (
                      <Cell key={w.name} fill={w.color} />
                    ))}
                  </Bar>
                </BarChart>
              </ResponsiveContainer>
            ) : (
              <EmptyChart />
            )}
          </CardContent>
        </Card>

        {/* 6. Machine Running Hours */}
        <Card className="min-w-0">
          <CardHeader>
            <CardTitle>Machine Running Hours vs Downtime</CardTitle>
            <CardDescription>Hourly active sorting hours compared against interval downtime</CardDescription>
          </CardHeader>
          <CardContent className="h-60 sm:h-68">
            {data.hourlyChart.length > 0 ? (
              <ResponsiveContainer width="100%" height="100%">
                <BarChart data={data.hourlyChart}>
                  <CartesianGrid strokeDasharray="3 3" stroke="#e2e8f0" vertical={false} />
                  <XAxis dataKey="label" tick={{ fontSize: 11, fill: "#64748b" }} />
                  <YAxis tick={{ fontSize: 11, fill: "#64748b" }} />
                  <Tooltip contentStyle={{ fontSize: "12px", borderColor: "#e2e8f0" }} />
                  <Legend wrapperStyle={{ fontSize: "12px" }} />
                  <Bar dataKey="running_hours" name="Running Hours" fill="#2563eb" />
                  <Bar dataKey="downtime_hours" name="Downtime Hours" fill="#cbd5e1" />
                </BarChart>
              </ResponsiveContainer>
            ) : (
              <EmptyChart />
            )}
          </CardContent>
        </Card>
      </div>

      {/* Operational Logs Tabs */}
      <Tabs defaultValue="telemetry">
        <TabsList className="w-full sm:w-auto overflow-x-auto max-w-full justify-start">
          <TabsTrigger value="telemetry">
            Telemetry Logs ({data.recentLogs.length})
          </TabsTrigger>
          <TabsTrigger value="heartbeats">
            Heartbeats ({data.heartbeats.length})
          </TabsTrigger>
          <TabsTrigger value="sessions">
            Sessions ({data.sessions.length})
          </TabsTrigger>
          <TabsTrigger value="events">
            Audit & Events ({data.events.length})
          </TabsTrigger>
        </TabsList>

        <TabsContent value="telemetry">
          <Card>
            <CardContent className="p-0">
              <Table>
                <TableHeader>
                  <TableRow>
                    <TableHead>Timestamp (UTC)</TableHead>
                    <TableHead>Event ID</TableHead>
                    <TableHead className="text-right">Interval / Run (s)</TableHead>
                    <TableHead className="text-right">Total</TableHead>
                    <TableHead className="text-right">Good</TableHead>
                    <TableHead className="text-right">Undef</TableHead>
                    <TableHead className="text-right">Rejected</TableHead>
                    <TableHead className="text-right">Weight (kg)</TableHead>
                    <TableHead className="text-right">FPS</TableHead>
                  </TableRow>
                </TableHeader>
                <TableBody>
                  {data.recentLogs.length === 0 ? (
                    <TableRow>
                      <TableCell colSpan={9} className="py-8 text-center text-xs text-slate-400">
                        No telemetry logs in this period.
                      </TableCell>
                    </TableRow>
                  ) : (
                    data.recentLogs.map((log) => (
                      <TableRow key={log.id}>
                        <TableCell className="font-mono text-xs">
                          {new Date(log.timestamp).toISOString().replace("T", " ").slice(0, 19)}
                        </TableCell>
                        <TableCell className="font-mono text-xs text-slate-600">
                          {log.event_id}
                        </TableCell>
                        <TableCell className="text-right tabular-nums text-xs">
                          {log.interval_seconds}s / {log.running_seconds}s
                        </TableCell>
                        <TableCell className="text-right tabular-nums text-xs font-medium">
                          {log.total_detected.toLocaleString()}
                        </TableCell>
                        <TableCell className="text-right tabular-nums text-xs text-emerald-700">
                          {log.good_count.toLocaleString()}
                        </TableCell>
                        <TableCell className="text-right tabular-nums text-xs text-amber-700">
                          {log.undefined_count.toLocaleString()}
                        </TableCell>
                        <TableCell className="text-right tabular-nums text-xs text-red-700">
                          {log.rejected_count.toLocaleString()}
                        </TableCell>
                        <TableCell className="text-right tabular-nums text-xs font-medium">
                          {kg(log.total_weight_kg, 3)}
                        </TableCell>
                        <TableCell className="text-right tabular-nums text-xs">
                          {log.fps.toFixed(1)}
                        </TableCell>
                      </TableRow>
                    ))
                  )}
                </TableBody>
              </Table>
            </CardContent>
          </Card>
        </TabsContent>

        <TabsContent value="heartbeats">
          <Card>
            <CardContent className="p-0">
              <Table>
                <TableHeader>
                  <TableRow>
                    <TableHead>Timestamp (UTC)</TableHead>
                    <TableHead>Status</TableHead>
                    <TableHead>Software</TableHead>
                    <TableHead>AI Model</TableHead>
                    <TableHead className="text-right">CPU %</TableHead>
                    <TableHead className="text-right">Mem %</TableHead>
                    <TableHead className="text-right">Temp °C</TableHead>
                    <TableHead className="text-right">FPS</TableHead>
                  </TableRow>
                </TableHeader>
                <TableBody>
                  {data.heartbeats.length === 0 ? (
                    <TableRow>
                      <TableCell colSpan={8} className="py-8 text-center text-xs text-slate-400">
                        No heartbeats recorded yet.
                      </TableCell>
                    </TableRow>
                  ) : (
                    data.heartbeats.map((hb) => (
                      <TableRow key={hb.id}>
                        <TableCell className="font-mono text-xs">
                          {new Date(hb.timestamp).toISOString().replace("T", " ").slice(0, 19)}
                        </TableCell>
                        <TableCell className="text-xs capitalize font-medium">
                          <span className="inline-flex items-center gap-1">
                            <HeartPulse className="h-3.5 w-3.5 text-emerald-600" />
                            {hb.operating_status}
                          </span>
                        </TableCell>
                        <TableCell className="font-mono text-xs">
                          {hb.software_version || "—"}
                        </TableCell>
                        <TableCell className="font-mono text-xs">
                          {hb.ai_model_version || "—"}
                        </TableCell>
                        <TableCell className="text-right tabular-nums text-xs">
                          {hb.cpu_usage_pct !== null ? `${hb.cpu_usage_pct.toFixed(1)}%` : "—"}
                        </TableCell>
                        <TableCell className="text-right tabular-nums text-xs">
                          {hb.memory_usage_pct !== null ? `${hb.memory_usage_pct.toFixed(1)}%` : "—"}
                        </TableCell>
                        <TableCell className="text-right tabular-nums text-xs">
                          {hb.temperature_c !== null ? `${hb.temperature_c.toFixed(1)}°C` : "—"}
                        </TableCell>
                        <TableCell className="text-right tabular-nums text-xs">
                          {hb.fps !== null ? hb.fps.toFixed(1) : "—"}
                        </TableCell>
                      </TableRow>
                    ))
                  )}
                </TableBody>
              </Table>
            </CardContent>
          </Card>
        </TabsContent>

        <TabsContent value="sessions">
          <Card>
            <CardContent className="p-0">
              <Table>
                <TableHeader>
                  <TableRow>
                    <TableHead>Started At (UTC)</TableHead>
                    <TableHead>Ended At (UTC)</TableHead>
                    <TableHead>Session State</TableHead>
                    <TableHead className="text-right">Running Seconds</TableHead>
                    <TableHead className="text-right">Total Detected</TableHead>
                    <TableHead className="text-right">Weight (kg)</TableHead>
                  </TableRow>
                </TableHeader>
                <TableBody>
                  {data.sessions.length === 0 ? (
                    <TableRow>
                      <TableCell colSpan={6} className="py-8 text-center text-xs text-slate-400">
                        No operating sessions recorded yet.
                      </TableCell>
                    </TableRow>
                  ) : (
                    data.sessions.map((s) => (
                      <TableRow key={s.id}>
                        <TableCell className="font-mono text-xs">
                          {new Date(s.started_at).toISOString().replace("T", " ").slice(0, 19)}
                        </TableCell>
                        <TableCell className="font-mono text-xs">
                          {s.ended_at
                            ? new Date(s.ended_at).toISOString().replace("T", " ").slice(0, 19)
                            : "Active"}
                        </TableCell>
                        <TableCell>
                          <Badge variant={s.status === "active" ? "blue" : "default"}>
                            {s.status}
                          </Badge>
                        </TableCell>
                        <TableCell className="text-right tabular-nums text-xs">
                          {s.running_seconds.toFixed(0)}s
                        </TableCell>
                        <TableCell className="text-right tabular-nums text-xs">
                          {s.total_detected.toLocaleString()}
                        </TableCell>
                        <TableCell className="text-right tabular-nums text-xs">
                          {kg(s.total_weight_kg, 3, true)}
                        </TableCell>
                      </TableRow>
                    ))
                  )}
                </TableBody>
              </Table>
            </CardContent>
          </Card>
        </TabsContent>

        <TabsContent value="events">
          <Card>
            <CardContent className="p-0">
              <Table>
                <TableHeader>
                  <TableRow>
                    <TableHead>Occurred At (UTC)</TableHead>
                    <TableHead>Event Type</TableHead>
                    <TableHead>Severity</TableHead>
                    <TableHead>Message</TableHead>
                  </TableRow>
                </TableHeader>
                <TableBody>
                  {data.events.length === 0 ? (
                    <TableRow>
                      <TableCell colSpan={4} className="py-8 text-center text-xs text-slate-400">
                        No events recorded yet.
                      </TableCell>
                    </TableRow>
                  ) : (
                    data.events.map((ev) => (
                      <TableRow key={ev.id}>
                        <TableCell className="font-mono text-xs whitespace-nowrap">
                          {new Date(ev.occurred_at).toISOString().replace("T", " ").slice(0, 19)}
                        </TableCell>
                        <TableCell className="font-mono text-xs">{ev.event_type}</TableCell>
                        <TableCell>
                          <Badge
                            variant={
                              ev.severity === "error" || ev.severity === "critical"
                                ? "offline"
                                : ev.severity === "warning"
                                  ? "warning"
                                  : "default"
                            }
                          >
                            {ev.severity}
                          </Badge>
                        </TableCell>
                        <TableCell className="text-xs text-slate-700">{ev.message}</TableCell>
                      </TableRow>
                    ))
                  )}
                </TableBody>
              </Table>
            </CardContent>
          </Card>
        </TabsContent>
      </Tabs>

      <Dialog
        open={Boolean(regeneratedCred)}
        onOpenChange={(open) => {
          if (!open) setRegeneratedCred(null);
        }}
      >
        <DialogContent className="max-w-xl">
          <DialogHeader>
            <DialogTitle>API Key Regenerated — Save Credentials</DialogTitle>
            <DialogDescription>
              All previous API keys for {m.name} have been revoked.
            </DialogDescription>
          </DialogHeader>
          {regeneratedCred && (
            <KeyRevealPanel
              issued={regeneratedCred}
              onDone={() => setRegeneratedCred(null)}
            />
          )}
        </DialogContent>
      </Dialog>
    </div>
  );
}

function InfoItem({
  label,
  value,
  mono,
}: {
  label: string;
  value: React.ReactNode;
  mono?: boolean;
}) {
  return (
    <div>
      <div className="text-[11px] text-slate-500">{label}</div>
      <div className={`mt-1 font-medium text-slate-900 ${mono ? "font-mono" : ""}`}>
        {value}
      </div>
    </div>
  );
}

function StatTile({
  label,
  value,
  accent = "text-slate-900",
  icon,
}: {
  label: string;
  value: string;
  accent?: string;
  icon?: React.ReactNode;
}) {
  return (
    <Card>
      <CardContent className="p-3.5">
        <div className="flex items-center justify-between gap-2">
          <span className="text-[11px] font-medium text-slate-500">{label}</span>
          {icon}
        </div>
        <div className={`mt-1.5 text-lg font-semibold tabular-nums ${accent}`}>
          {value}
        </div>
      </CardContent>
    </Card>
  );
}

function EmptyChart() {
  return (
    <div className="flex h-full items-center justify-center text-xs text-slate-400">
      No telemetry records available for this period.
    </div>
  );
}
