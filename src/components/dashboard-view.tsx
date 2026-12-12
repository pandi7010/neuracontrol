"use client";

import React, { useCallback, useEffect, useMemo, useState } from "react";
import Link from "next/link";
import {
  Activity,
  AlertTriangle,
  ArrowUpRight,
  Clock,
  Cpu,
  ExternalLink,
  KeyRound,
  MoreHorizontal,
  PowerOff,
  RefreshCw,
  Scale,
  Search,
  Server,
  ShieldAlert,
  Trash2,
} from "lucide-react";
import {
  Bar,
  BarChart,
  CartesianGrid,
  Legend,
  ResponsiveContainer,
  Tooltip,
  XAxis,
  YAxis,
} from "recharts";
import * as DropdownMenu from "@radix-ui/react-dropdown-menu";
import { AddMachineModal } from "@/components/add-machine-modal";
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
import { Input } from "@/components/ui/input";
import { Select } from "@/components/ui/select";
import {
  Table,
  TableBody,
  TableCell,
  TableHead,
  TableHeader,
  TableRow,
} from "@/components/ui/table";
import { useRealtimeRefresh } from "@/hooks/use-realtime-refresh";
import { formatRelativeTime } from "@/lib/status";
import type { DashboardPayload, MachineSummary } from "@/lib/types";

export function DashboardView() {
  const [dateFilter, setDateFilter] = useState<DateFilterValue>({
    preset: "today",
    from: "",
    to: "",
  });
  const [includeSample, setIncludeSample] = useState(false);
  const [searchQuery, setSearchQuery] = useState("");
  const [statusFilter, setStatusFilter] = useState<string>("all");
  const [data, setData] = useState<DashboardPayload | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [regeneratedCred, setRegeneratedCred] = useState<IssuedCredentialResult | null>(
    null
  );
  const [actionBusy, setActionBusy] = useState<string | null>(null);

  const fetchDashboard = useCallback(async () => {
    try {
      const qs = new URLSearchParams({
        preset: dateFilter.preset,
        from: dateFilter.from,
        to: dateFilter.to,
        includeSample: includeSample ? "true" : "false",
      });
      const res = await fetch(`/api/dashboard?${qs.toString()}`, {
        cache: "no-store",
      });
      if (!res.ok) {
        const j = await res.json().catch(() => ({}));
        throw new Error(j.error || "Failed to load dashboard");
      }
      const json = (await res.json()) as DashboardPayload;
      setData(json);
      setError(null);
    } catch (err) {
      setError(err instanceof Error ? err.message : "Failed to load dashboard");
    } finally {
      setLoading(false);
    }
  }, [dateFilter, includeSample]);

  useEffect(() => {
    let cancelled = false;
    const qs = new URLSearchParams({
      preset: dateFilter.preset,
      from: dateFilter.from,
      to: dateFilter.to,
      includeSample: includeSample ? "true" : "false",
    });
    fetch(`/api/dashboard?${qs.toString()}`, { cache: "no-store" })
      .then(async (res) => {
        if (!res.ok) {
          const j = await res.json().catch(() => ({}));
          throw new Error(j.error || "Failed to load dashboard");
        }
        return (await res.json()) as DashboardPayload;
      })
      .then((json) => {
        if (!cancelled) {
          setData(json);
          setError(null);
        }
      })
      .catch((err) => {
        if (!cancelled) {
          setError(err instanceof Error ? err.message : "Failed to load dashboard");
        }
      })
      .finally(() => {
        if (!cancelled) setLoading(false);
      });
    return () => {
      cancelled = true;
    };
  }, [dateFilter, includeSample]);

  const { channelMode } = useRealtimeRefresh(fetchDashboard, 10000);

  const filteredMachines = useMemo(() => {
    if (!data) return [];
    const q = searchQuery.trim().toLowerCase();
    return data.machines.filter((m) => {
      if (statusFilter !== "all" && m.online_status !== statusFilter) return false;
      if (!q) return true;
      return (
        m.name.toLowerCase().includes(q) ||
        m.machine_id.toLowerCase().includes(q) ||
        (m.factory_name ?? "").toLowerCase().includes(q) ||
        (m.location ?? "").toLowerCase().includes(q)
      );
    });
  }, [data, searchQuery, statusFilter]);

  const handleRegenerateKey = async (machine: MachineSummary) => {
    setActionBusy(machine.machine_id);
    try {
      const res = await fetch(
        `/api/machines/${encodeURIComponent(machine.machine_id)}/keys/regenerate`,
        { method: "POST" }
      );
      const json = await res.json();
      if (!res.ok) {
        alert(json.error || "Failed to regenerate API key");
        return;
      }
      setRegeneratedCred(json as IssuedCredentialResult);
      fetchDashboard();
    } finally {
      setActionBusy(null);
    }
  };

  const handleRevokeKey = async (machine: MachineSummary) => {
    if (
      !confirm(
        `Revoke active API key(s) for ${machine.name} (${machine.machine_id})? The machine will immediately lose API access.`
      )
    ) {
      return;
    }
    setActionBusy(machine.machine_id);
    try {
      const res = await fetch(
        `/api/machines/${encodeURIComponent(machine.machine_id)}/keys/revoke`,
        { method: "POST" }
      );
      if (!res.ok) {
        const json = await res.json().catch(() => ({}));
        alert(json.error || "Failed to revoke API key");
        return;
      }
      fetchDashboard();
    } finally {
      setActionBusy(null);
    }
  };

  const handleDeleteMachine = async (machine: MachineSummary) => {
    if (
      !confirm(
        `Delete machine ${machine.name} (${machine.machine_id}) and all its telemetry/credential history? This cannot be undone.`
      )
    ) {
      return;
    }
    setActionBusy(machine.machine_id);
    try {
      const res = await fetch(
        `/api/machines/${encodeURIComponent(machine.machine_id)}`,
        { method: "DELETE" }
      );
      if (!res.ok) {
        const json = await res.json().catch(() => ({}));
        alert(json.error || "Failed to delete machine");
        return;
      }
      fetchDashboard();
    } finally {
      setActionBusy(null);
    }
  };

  const kpis = data?.kpis;

  return (
    <div className="space-y-6">
      {/* Page Title & Controls */}
      <div className="flex flex-col gap-4 lg:flex-row lg:items-center lg:justify-between">
        <div>
          <div className="flex items-center gap-2.5">
            <h1 className="text-xl font-semibold tracking-tight text-slate-900">
              Production Fleet Overview
            </h1>
            <span className="inline-flex items-center gap-1.5 rounded-full border border-emerald-200 bg-emerald-50 px-2 py-0.5 text-[11px] font-medium text-emerald-700">
              <span className="h-1.5 w-1.5 rounded-full bg-emerald-600" />
              {channelMode === "supabase" ? "Supabase Realtime" : "Live Stream"}
            </span>
            {data?.backend === "local-sqlite" && (
              <span
                title="Running against local SQLite store; configure Supabase env vars for production PostgreSQL"
                className="inline-flex items-center rounded-full border border-slate-200 bg-white px-2 py-0.5 text-[11px] font-medium text-slate-600"
              >
                Local Store
              </span>
            )}
          </div>
          <p className="mt-0.5 text-xs text-slate-500">
            Real-time industrial monitoring across cashew sorting lines · Offline threshold:{" "}
            <span className="font-medium text-slate-700">
              {data?.thresholds.offline_threshold_seconds ?? 90}s
            </span>
            {data ? ` · Window: ${data.dateRange.label}` : ""}
          </p>
        </div>

        <div className="flex flex-col sm:flex-row sm:flex-wrap sm:items-center gap-2.5">
          <DateFilterBar value={dateFilter} onChange={setDateFilter} />
          <div className="flex flex-wrap items-center gap-2">
            {data?.hasSampleData && (
              <Button
                type="button"
                variant={includeSample ? "secondary" : "outline"}
                size="sm"
                onClick={() => setIncludeSample((v) => !v)}
                title="Toggle clearly separated development sample sandbox data"
              >
                {includeSample ? "Sample Sandbox: ON" : "Sample Sandbox: OFF"}
              </Button>
            )}
            <Button
              type="button"
              variant="outline"
              size="sm"
              onClick={fetchDashboard}
              title="Refresh metrics"
            >
              <RefreshCw className="h-3.5 w-3.5" />
            </Button>
            <AddMachineModal onRegistered={fetchDashboard} />
          </div>
        </div>
      </div>

      {includeSample && (
        <div className="flex items-center justify-between rounded-md border border-amber-200 bg-amber-50 px-3.5 py-2 text-xs text-amber-900">
          <div className="flex items-center gap-2">
            <AlertTriangle className="h-4 w-4 text-amber-600" />
            <span>
              <strong>Development Sample Sandbox Active:</strong> Preview sample machines (
              <code>is_sample=true</code>) are included. Turn off Sample Sandbox to view strictly production records.
            </span>
          </div>
          <button
            type="button"
            onClick={() => setIncludeSample(false)}
            className="font-medium underline cursor-pointer"
          >
            Hide Sample Data
          </button>
        </div>
      )}

      {error && (
        <div className="rounded-md border border-red-200 bg-red-50 px-4 py-3 text-xs text-red-700">
          {error}
        </div>
      )}

      {/* 10 Required Dashboard KPI Cards */}
      <div className="grid grid-cols-2 gap-3 sm:grid-cols-3 lg:grid-cols-5">
        <KpiCard
          label="Total Registered Machines"
          value={kpis ? kpis.total_machines.toLocaleString() : "—"}
          icon={<Server className="h-4 w-4 text-slate-500" />}
        />
        <KpiCard
          label="Online Machines"
          value={kpis ? kpis.online_machines.toLocaleString() : "—"}
          sub={
            kpis && kpis.warning_machines > 0
              ? `${kpis.warning_machines} warning`
              : "Heartbeat within threshold"
          }
          accent="emerald"
          icon={<Activity className="h-4 w-4 text-emerald-600" />}
        />
        <KpiCard
          label="Offline Machines"
          value={kpis ? kpis.offline_machines.toLocaleString() : "—"}
          sub={`>${data?.thresholds.offline_threshold_seconds ?? 90}s since heartbeat`}
          accent={kpis && kpis.offline_machines > 0 ? "red" : "slate"}
          icon={<PowerOff className="h-4 w-4 text-red-600" />}
        />
        <KpiCard
          label="Currently Running"
          value={kpis ? kpis.running_machines.toLocaleString() : "—"}
          sub="Active sorting state"
          accent="blue"
          icon={<Cpu className="h-4 w-4 text-blue-600" />}
        />
        <KpiCard
          label="Total Running Hours"
          value={kpis ? `${kpis.total_running_hours.toFixed(2)} hrs` : "—"}
          sub="In selected period"
          icon={<Clock className="h-4 w-4 text-slate-500" />}
        />

        <KpiCard
          label="Total Cashews Detected"
          value={kpis ? kpis.total_detected.toLocaleString() : "—"}
          sub="Good + Undefined + Rejected"
        />
        <KpiCard
          label="Total Good Cashews"
          value={kpis ? kpis.good_count.toLocaleString() : "—"}
          sub={
            kpis && kpis.total_detected > 0
              ? `${((kpis.good_count / kpis.total_detected) * 100).toFixed(1)}% yield`
              : "0.0% yield"
          }
          accent="emerald"
        />
        <KpiCard
          label="Total Undefined Cashews"
          value={kpis ? kpis.undefined_count.toLocaleString() : "—"}
          sub={
            kpis && kpis.total_detected > 0
              ? `${((kpis.undefined_count / kpis.total_detected) * 100).toFixed(1)}% of total`
              : "0.0% of total"
          }
          accent="amber"
        />
        <KpiCard
          label="Total Rejected Cashews"
          value={kpis ? kpis.rejected_count.toLocaleString() : "—"}
          sub={
            kpis && kpis.total_detected > 0
              ? `${((kpis.rejected_count / kpis.total_detected) * 100).toFixed(1)}% reject rate`
              : "0.0% reject rate"
          }
          accent="red"
        />
        <KpiCard
          label="Total Processed Weight"
          value={kpis ? `${kpis.total_weight_kg.toFixed(2)} kg` : "—"}
          sub={
            kpis
              ? `Good: ${kpis.good_weight_kg.toFixed(2)} kg`
              : undefined
          }
          icon={<Scale className="h-4 w-4 text-blue-600" />}
        />
      </div>

      {/* Machine List Table */}
      <Card>
        <CardHeader className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
          <div>
            <CardTitle>Registered Sorting Machines</CardTitle>
            <CardDescription>
              Online status is computed live from each machine&apos;s latest heartbeat timestamp. Click any machine to open its production dashboard.
            </CardDescription>
          </div>

          <div className="flex flex-col sm:flex-row sm:flex-wrap items-stretch sm:items-center gap-2 w-full sm:w-auto">
            <div className="relative flex-1 sm:flex-none">
              <Search className="pointer-events-none absolute left-2.5 top-2.5 h-3.5 w-3.5 text-slate-400" />
              <Input
                placeholder="Search name, ID, factory..."
                value={searchQuery}
                onChange={(e) => setSearchQuery(e.target.value)}
                className="h-9 sm:h-8 w-full sm:w-52 pl-8 text-xs"
              />
            </div>
            <Select
              value={statusFilter}
              onChange={(e) => setStatusFilter(e.target.value)}
              className="h-9 sm:h-8 w-full sm:w-auto text-xs"
            >
              <option value="all">All Statuses</option>
              <option value="online">Online Only</option>
              <option value="warning">Warning Only</option>
              <option value="offline">Offline Only</option>
            </Select>
          </div>
        </CardHeader>
        <CardContent className="p-0">
          {/* Mobile Machine Card List */}
          <div className="divide-y divide-slate-100 md:hidden">
            {loading && !data ? (
              <div className="py-10 text-center text-xs text-slate-500">
                Loading machine fleet...
              </div>
            ) : filteredMachines.length === 0 ? (
              <div className="px-4 py-10 text-center space-y-2">
                <p className="text-sm font-medium text-slate-900">
                  {data && data.machines.length > 0
                    ? "No machines match your current filter"
                    : "No production machines registered yet"}
                </p>
                <p className="text-xs text-slate-500">
                  Tap <strong>Add Machine</strong> to register a cashew sorting PC and generate a one-time API key.
                </p>
              </div>
            ) : (
              filteredMachines.map((m) => (
                <div key={m.machine_id} className="p-4 space-y-3">
                  <div className="flex items-start justify-between gap-2">
                    <div className="min-w-0">
                      <Link
                        href={`/machines/${encodeURIComponent(m.machine_id)}`}
                        className="inline-flex items-center gap-1 text-sm font-semibold text-slate-900 hover:text-blue-600"
                      >
                        <span className="truncate">{m.name}</span>
                        <ArrowUpRight className="h-3.5 w-3.5 shrink-0 text-slate-400" />
                      </Link>
                      <div className="mt-0.5 flex flex-wrap items-center gap-2 text-[11px] text-slate-500">
                        <span className="font-mono">{m.machine_id}</span>
                        {m.factory_name && <span>· {m.factory_name}</span>}
                        {m.is_sample && (
                          <Badge variant="outline" className="text-[10px]">
                            SAMPLE
                          </Badge>
                        )}
                      </div>
                    </div>

                    <DropdownMenu.Root>
                      <DropdownMenu.Trigger asChild>
                        <Button
                          variant="ghost"
                          size="icon"
                          disabled={actionBusy === m.machine_id}
                        >
                          <MoreHorizontal className="h-4 w-4" />
                        </Button>
                      </DropdownMenu.Trigger>
                      <DropdownMenu.Portal>
                        <DropdownMenu.Content
                          align="end"
                          className="z-50 min-w-44 rounded-md border border-slate-200 bg-white p-1 shadow-lg text-xs"
                        >
                          <DropdownMenu.Item asChild>
                            <Link
                              href={`/machines/${encodeURIComponent(m.machine_id)}`}
                              className="flex items-center gap-2 rounded-sm px-2.5 py-2 text-slate-700 hover:bg-slate-100 outline-none cursor-pointer"
                            >
                              <ExternalLink className="h-3.5 w-3.5" />
                              Open Machine Dashboard
                            </Link>
                          </DropdownMenu.Item>
                          <DropdownMenu.Item
                            onSelect={() => handleRegenerateKey(m)}
                            className="flex items-center gap-2 rounded-sm px-2.5 py-2 text-slate-700 hover:bg-slate-100 outline-none cursor-pointer"
                          >
                            <KeyRound className="h-3.5 w-3.5" />
                            Regenerate API Key
                          </DropdownMenu.Item>
                          <DropdownMenu.Item
                            onSelect={() => handleRevokeKey(m)}
                            className="flex items-center gap-2 rounded-sm px-2.5 py-2 text-amber-700 hover:bg-amber-50 outline-none cursor-pointer"
                          >
                            <ShieldAlert className="h-3.5 w-3.5" />
                            Revoke API Key
                          </DropdownMenu.Item>
                          <DropdownMenu.Separator className="my-1 h-px bg-slate-100" />
                          <DropdownMenu.Item
                            onSelect={() => handleDeleteMachine(m)}
                            className="flex items-center gap-2 rounded-sm px-2.5 py-2 text-red-600 hover:bg-red-50 outline-none cursor-pointer"
                          >
                            <Trash2 className="h-3.5 w-3.5" />
                            Delete Machine
                          </DropdownMenu.Item>
                        </DropdownMenu.Content>
                      </DropdownMenu.Portal>
                    </DropdownMenu.Root>
                  </div>

                  <div className="flex flex-wrap items-center gap-2">
                    <OnlineStatusBadge
                      status={m.online_status}
                      ageSeconds={m.heartbeat_age_seconds}
                    />
                    <OperatingStatusBadge
                      operatingStatus={m.operating_status}
                      onlineStatus={m.online_status}
                    />
                    <span className="text-[11px] text-slate-500 ml-auto">
                      Seen {formatRelativeTime(m.last_heartbeat_at)}
                    </span>
                  </div>

                  <div className="grid grid-cols-3 gap-2 rounded-md border border-slate-100 bg-slate-50 p-2.5 text-xs">
                    <div>
                      <div className="text-[10px] text-slate-500">Run Hours</div>
                      <div className="font-semibold tabular-nums text-slate-900">
                        {m.running_hours.toFixed(2)}h
                      </div>
                    </div>
                    <div>
                      <div className="text-[10px] text-slate-500">Detected</div>
                      <div className="font-semibold tabular-nums text-slate-900">
                        {m.total_detected.toLocaleString()}
                      </div>
                    </div>
                    <div>
                      <div className="text-[10px] text-slate-500">Weight</div>
                      <div className="font-semibold tabular-nums text-slate-900">
                        {m.total_weight_kg.toFixed(2)} kg
                      </div>
                    </div>
                  </div>
                </div>
              ))
            )}
          </div>

          {/* Desktop Machine Table */}
          <div className="hidden md:block">
          <Table>
            <TableHeader>
              <TableRow>
                <TableHead>Machine Name</TableHead>
                <TableHead>Machine ID</TableHead>
                <TableHead>Factory</TableHead>
                <TableHead>Online Status</TableHead>
                <TableHead>Operating Status</TableHead>
                <TableHead>Last Seen</TableHead>
                <TableHead className="text-right">Running Hours</TableHead>
                <TableHead className="text-right">Total Detected</TableHead>
                <TableHead className="text-right">Total Weight</TableHead>
                <TableHead className="text-right">Actions</TableHead>
              </TableRow>
            </TableHeader>
            <TableBody>
              {loading && !data ? (
                <TableRow>
                  <TableCell colSpan={10} className="py-10 text-center text-xs text-slate-500">
                    Loading machine fleet...
                  </TableCell>
                </TableRow>
              ) : filteredMachines.length === 0 ? (
                <TableRow>
                  <TableCell colSpan={10} className="py-12 text-center">
                    <div className="mx-auto max-w-md space-y-2">
                      <p className="text-sm font-medium text-slate-900">
                        {data && data.machines.length > 0
                          ? "No machines match your current filter"
                          : "No production machines registered yet"}
                      </p>
                      <p className="text-xs text-slate-500">
                        Click <strong>Add Machine</strong> to register a cashew sorting PC, assign a unique Machine ID, and generate a one-time API key.
                      </p>
                    </div>
                  </TableCell>
                </TableRow>
              ) : (
                filteredMachines.map((m) => (
                  <TableRow key={m.machine_id}>
                    <TableCell className="font-medium text-slate-900">
                      <Link
                        href={`/machines/${encodeURIComponent(m.machine_id)}`}
                        className="inline-flex items-center gap-1.5 text-slate-900 hover:text-blue-600"
                      >
                        <span>{m.name}</span>
                        <ArrowUpRight className="h-3.5 w-3.5 text-slate-400" />
                      </Link>
                      {m.is_sample && (
                        <Badge variant="outline" className="ml-2 text-[10px]">
                          SAMPLE
                        </Badge>
                      )}
                    </TableCell>
                    <TableCell className="font-mono text-xs text-slate-600">
                      {m.machine_id}
                    </TableCell>
                    <TableCell className="text-xs text-slate-600">
                      <div>{m.factory_name || "—"}</div>
                      {m.location && (
                        <div className="text-[11px] text-slate-400">{m.location}</div>
                      )}
                    </TableCell>
                    <TableCell>
                      <OnlineStatusBadge
                        status={m.online_status}
                        ageSeconds={m.heartbeat_age_seconds}
                      />
                    </TableCell>
                    <TableCell>
                      <OperatingStatusBadge
                        operatingStatus={m.operating_status}
                        onlineStatus={m.online_status}
                      />
                    </TableCell>
                    <TableCell className="text-xs text-slate-600 whitespace-nowrap">
                      <div>{formatRelativeTime(m.last_heartbeat_at)}</div>
                      {m.last_heartbeat_at && (
                        <div className="text-[10px] text-slate-400 font-mono">
                          {new Date(m.last_heartbeat_at).toISOString().slice(11, 19)} UTC
                        </div>
                      )}
                    </TableCell>
                    <TableCell className="text-right tabular-nums text-xs font-medium">
                      {m.running_hours.toFixed(2)} hrs
                    </TableCell>
                    <TableCell className="text-right tabular-nums text-xs font-medium">
                      {m.total_detected.toLocaleString()}
                    </TableCell>
                    <TableCell className="text-right tabular-nums text-xs font-medium">
                      {m.total_weight_kg.toFixed(2)} kg
                    </TableCell>
                    <TableCell className="text-right">
                      <DropdownMenu.Root>
                        <DropdownMenu.Trigger asChild>
                          <Button
                            variant="ghost"
                            size="icon"
                            disabled={actionBusy === m.machine_id}
                          >
                            <MoreHorizontal className="h-4 w-4" />
                          </Button>
                        </DropdownMenu.Trigger>
                        <DropdownMenu.Portal>
                          <DropdownMenu.Content
                            align="end"
                            className="z-50 min-w-44 rounded-md border border-slate-200 bg-white p-1 shadow-lg text-xs"
                          >
                            <DropdownMenu.Item asChild>
                              <Link
                                href={`/machines/${encodeURIComponent(m.machine_id)}`}
                                className="flex items-center gap-2 rounded-sm px-2.5 py-1.5 text-slate-700 hover:bg-slate-100 outline-none cursor-pointer"
                              >
                                <ExternalLink className="h-3.5 w-3.5" />
                                Open Machine Dashboard
                              </Link>
                            </DropdownMenu.Item>
                            <DropdownMenu.Item
                              onSelect={() => handleRegenerateKey(m)}
                              className="flex items-center gap-2 rounded-sm px-2.5 py-1.5 text-slate-700 hover:bg-slate-100 outline-none cursor-pointer"
                            >
                              <KeyRound className="h-3.5 w-3.5" />
                              Regenerate API Key
                            </DropdownMenu.Item>
                            <DropdownMenu.Item
                              onSelect={() => handleRevokeKey(m)}
                              className="flex items-center gap-2 rounded-sm px-2.5 py-1.5 text-amber-700 hover:bg-amber-50 outline-none cursor-pointer"
                            >
                              <ShieldAlert className="h-3.5 w-3.5" />
                              Revoke API Key
                            </DropdownMenu.Item>
                            <DropdownMenu.Separator className="my-1 h-px bg-slate-100" />
                            <DropdownMenu.Item
                              onSelect={() => handleDeleteMachine(m)}
                              className="flex items-center gap-2 rounded-sm px-2.5 py-1.5 text-red-600 hover:bg-red-50 outline-none cursor-pointer"
                            >
                              <Trash2 className="h-3.5 w-3.5" />
                              Delete Machine
                            </DropdownMenu.Item>
                          </DropdownMenu.Content>
                        </DropdownMenu.Portal>
                      </DropdownMenu.Root>
                    </TableCell>
                  </TableRow>
                ))
              )}
            </TableBody>
          </Table>
          </div>
        </CardContent>
      </Card>

      {/* Hourly Fleet Production Chart + Operational Events */}
      <div className="grid grid-cols-1 gap-4 lg:grid-cols-3">
        <Card className="lg:col-span-2 min-w-0">
          <CardHeader>
            <CardTitle>Fleet Hourly Throughput (UTC)</CardTitle>
            <CardDescription>
              Good, undefined, and rejected cashew detections across all selected machines
            </CardDescription>
          </CardHeader>
          <CardContent className="h-64 sm:h-72">
            {data && data.hourlyTrend.length > 0 ? (
              <ResponsiveContainer width="100%" height="100%">
                <BarChart data={data.hourlyTrend}>
                  <CartesianGrid strokeDasharray="3 3" stroke="#e2e8f0" vertical={false} />
                  <XAxis dataKey="label" tick={{ fontSize: 11, fill: "#64748b" }} />
                  <YAxis tick={{ fontSize: 11, fill: "#64748b" }} />
                  <Tooltip
                    contentStyle={{
                      backgroundColor: "#ffffff",
                      borderColor: "#e2e8f0",
                      fontSize: "12px",
                    }}
                  />
                  <Legend wrapperStyle={{ fontSize: "12px" }} />
                  <Bar dataKey="good_count" name="Good" stackId="a" fill="#16a34a" />
                  <Bar dataKey="undefined_count" name="Undefined" stackId="a" fill="#f59e0b" />
                  <Bar dataKey="rejected_count" name="Rejected" stackId="a" fill="#dc2626" />
                </BarChart>
              </ResponsiveContainer>
            ) : (
              <div className="flex h-full items-center justify-center text-xs text-slate-400">
                No telemetry intervals recorded for this date range yet.
              </div>
            )}
          </CardContent>
        </Card>

        <Card>
          <CardHeader>
            <CardTitle>Recent System & Machine Events</CardTitle>
            <CardDescription>
              Registrations, credential lifecycle, and status transitions
            </CardDescription>
          </CardHeader>
          <CardContent className="p-0">
            <div className="max-h-72 overflow-y-auto divide-y divide-slate-100">
              {data && data.recentEvents.length > 0 ? (
                data.recentEvents.map((ev) => (
                  <div key={ev.id} className="px-4 py-2.5 text-xs">
                    <div className="flex items-center justify-between gap-2">
                      <span className="font-mono text-[11px] font-medium text-slate-700">
                        {ev.machine_id}
                      </span>
                      <span className="text-[10px] text-slate-400">
                        {formatRelativeTime(ev.occurred_at)}
                      </span>
                    </div>
                    <p className="mt-0.5 text-slate-700">{ev.message}</p>
                  </div>
                ))
              ) : (
                <div className="px-4 py-10 text-center text-xs text-slate-400">
                  No machine events recorded yet.
                </div>
              )}
            </div>
          </CardContent>
        </Card>
      </div>

      {/* Regenerated API Key One-Time Reveal Modal */}
      <Dialog
        open={Boolean(regeneratedCred)}
        onOpenChange={(open) => {
          if (!open) setRegeneratedCred(null);
        }}
      >
        <DialogContent className="max-w-xl">
          <DialogHeader>
            <DialogTitle className="flex items-center gap-2">
              <KeyRound className="h-4 w-4 text-blue-600" />
              API Key Regenerated — Save Credentials
            </DialogTitle>
            <DialogDescription>
              All previous API keys for this machine have been immediately revoked.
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

function KpiCard({
  label,
  value,
  sub,
  icon,
  accent = "slate",
}: {
  label: string;
  value: string;
  sub?: string;
  icon?: React.ReactNode;
  accent?: "slate" | "emerald" | "red" | "amber" | "blue";
}) {
  const valueColor =
    accent === "emerald"
      ? "text-emerald-700"
      : accent === "red"
        ? "text-red-700"
        : accent === "amber"
          ? "text-amber-700"
          : accent === "blue"
            ? "text-blue-700"
            : "text-slate-900";

  return (
    <Card className="bg-white">
      <CardContent className="p-3.5">
        <div className="flex items-center justify-between gap-2">
          <span className="text-[11px] font-medium text-slate-500">{label}</span>
          {icon}
        </div>
        <div className={`mt-1.5 text-xl font-semibold tracking-tight tabular-nums ${valueColor}`}>
          {value}
        </div>
        {sub && <div className="mt-0.5 text-[11px] text-slate-500">{sub}</div>}
      </CardContent>
    </Card>
  );
}
