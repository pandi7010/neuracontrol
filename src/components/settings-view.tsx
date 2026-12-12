"use client";

import React, { useCallback, useEffect, useState } from "react";
import {
  Check,
  Database,
  Plus,
  ShieldCheck,
  Sliders,
  Trash2,
} from "lucide-react";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import {
  Card,
  CardContent,
  CardDescription,
  CardHeader,
  CardTitle,
} from "@/components/ui/card";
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
import type {
  GradeCategory,
  GradeDefinition,
  MonitoringThresholds,
} from "@/lib/types";

export function SettingsView() {
  const [grades, setGrades] = useState<GradeDefinition[]>([]);
  const [thresholds, setThresholds] = useState<MonitoringThresholds>({
    heartbeat_interval_seconds: 20,
    warning_threshold_seconds: 45,
    offline_threshold_seconds: 90,
  });
  const [savingThresholds, setSavingThresholds] = useState(false);
  const [thresholdMessage, setThresholdMessage] = useState<string | null>(null);

  const [newCode, setNewCode] = useState("");
  const [newName, setNewName] = useState("");
  const [newCategory, setNewCategory] = useState<GradeCategory>("good");
  const [newColor, setNewColor] = useState("#2563eb");
  const [newSortOrder, setNewSortOrder] = useState("20");
  const [gradeError, setGradeError] = useState<string | null>(null);
  const [sandboxStatus, setSandboxStatus] = useState<string | null>(null);

  const loadAll = useCallback(async () => {
    const [gRes, sRes] = await Promise.all([
      fetch("/api/grades", { cache: "no-store" }),
      fetch("/api/settings", { cache: "no-store" }),
    ]);
    if (gRes.ok) {
      const gJson = await gRes.json();
      setGrades(gJson.grades ?? []);
    }
    if (sRes.ok) {
      const sJson = await sRes.json();
      if (sJson.thresholds) setThresholds(sJson.thresholds);
    }
  }, []);

  useEffect(() => {
    let cancelled = false;
    Promise.all([
      fetch("/api/grades", { cache: "no-store" }),
      fetch("/api/settings", { cache: "no-store" }),
    ]).then(async ([gRes, sRes]) => {
      if (cancelled) return;
      if (gRes.ok) {
        const gJson = await gRes.json();
        if (!cancelled) setGrades(gJson.grades ?? []);
      }
      if (sRes.ok) {
        const sJson = await sRes.json();
        if (!cancelled && sJson.thresholds) setThresholds(sJson.thresholds);
      }
    });
    return () => {
      cancelled = true;
    };
  }, []);

  const handleSaveThresholds = async (e: React.FormEvent) => {
    e.preventDefault();
    setSavingThresholds(true);
    setThresholdMessage(null);
    try {
      const res = await fetch("/api/settings", {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(thresholds),
      });
      const json = await res.json();
      if (!res.ok) {
        setThresholdMessage(json.error || "Failed to save thresholds");
        return;
      }
      setThresholds(json.thresholds);
      setThresholdMessage("Thresholds updated.");
    } finally {
      setSavingThresholds(false);
    }
  };

  const handleAddGrade = async (e: React.FormEvent) => {
    e.preventDefault();
    setGradeError(null);
    const res = await fetch("/api/grades", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({
        code: newCode.trim().toUpperCase(),
        name: newName.trim(),
        category: newCategory,
        color: newColor,
        sort_order: Number(newSortOrder) || 100,
      }),
    });
    const json = await res.json();
    if (!res.ok) {
      setGradeError(json.error || "Failed to add grade");
      return;
    }
    setNewCode("");
    setNewName("");
    loadAll();
  };

  const handleToggleGrade = async (grade: GradeDefinition) => {
    await fetch(`/api/grades/${encodeURIComponent(grade.id)}`, {
      method: "PATCH",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ is_active: !grade.is_active }),
    });
    loadAll();
  };

  const handleDeleteGrade = async (grade: GradeDefinition) => {
    if (!confirm(`Delete grade ${grade.code} (${grade.name})?`)) return;
    await fetch(`/api/grades/${encodeURIComponent(grade.id)}`, {
      method: "DELETE",
    });
    loadAll();
  };

  const handleSeedSample = async () => {
    const res = await fetch("/api/sandbox", { method: "POST" });
    const j = await res.json();
    setSandboxStatus(j.message || "Sample sandbox loaded.");
  };

  const handleClearSample = async () => {
    const res = await fetch("/api/sandbox", { method: "DELETE" });
    const j = await res.json();
    setSandboxStatus(j.message || "Sample sandbox cleared.");
  };

  return (
    <div className="space-y-6">
      <div>
        <h1 className="text-xl font-semibold tracking-tight text-slate-900">
          Cashew Grade Configuration &amp; Monitoring Thresholds
        </h1>
        <p className="mt-0.5 text-xs text-slate-500">
          Configure dynamic cashew grades validated during telemetry ingestion and tune machine heartbeat thresholds.
        </p>
      </div>

      {/* Configurable Thresholds */}
      <Card>
        <CardHeader>
          <CardTitle className="flex items-center gap-2">
            <Sliders className="h-4 w-4 text-blue-600" />
            Heartbeat &amp; Offline Detection Thresholds
          </CardTitle>
          <CardDescription>
            Recommended heartbeat interval is 15–30 seconds; initial offline threshold is 90 seconds.
          </CardDescription>
        </CardHeader>
        <CardContent>
          <form onSubmit={handleSaveThresholds} className="grid grid-cols-1 gap-4 sm:grid-cols-4 items-end">
            <div>
              <label className="block text-xs font-medium text-slate-700 mb-1">
                Heartbeat Interval (sec)
              </label>
              <Input
                type="number"
                min={5}
                max={120}
                value={thresholds.heartbeat_interval_seconds}
                onChange={(e) =>
                  setThresholds((t) => ({
                    ...t,
                    heartbeat_interval_seconds: Number(e.target.value),
                  }))
                }
              />
            </div>
            <div>
              <label className="block text-xs font-medium text-slate-700 mb-1">
                Warning Threshold (sec)
              </label>
              <Input
                type="number"
                min={10}
                max={600}
                value={thresholds.warning_threshold_seconds}
                onChange={(e) =>
                  setThresholds((t) => ({
                    ...t,
                    warning_threshold_seconds: Number(e.target.value),
                  }))
                }
              />
            </div>
            <div>
              <label className="block text-xs font-medium text-slate-700 mb-1">
                Offline Threshold (sec)
              </label>
              <Input
                type="number"
                min={20}
                max={1800}
                value={thresholds.offline_threshold_seconds}
                onChange={(e) =>
                  setThresholds((t) => ({
                    ...t,
                    offline_threshold_seconds: Number(e.target.value),
                  }))
                }
              />
            </div>
            <div className="flex items-center gap-2">
              <Button type="submit" disabled={savingThresholds} className="w-full sm:w-auto">
                <Check className="h-4 w-4" />
                {savingThresholds ? "Saving..." : "Save Thresholds"}
              </Button>
            </div>
          </form>
          {thresholdMessage && (
            <p className="mt-2 text-xs font-medium text-emerald-700">{thresholdMessage}</p>
          )}
        </CardContent>
      </Card>

      {/* Dynamic Grade Definitions */}
      <Card>
        <CardHeader>
          <CardTitle>Dynamic Cashew Grade Definitions</CardTitle>
          <CardDescription>
            Every grade here is dynamically displayed across dashboards, charts, reports, and validated by POST /api/v1/telemetry.
          </CardDescription>
        </CardHeader>
        <CardContent className="space-y-4">
          <form onSubmit={handleAddGrade} className="grid grid-cols-1 gap-3 sm:grid-cols-6 items-end rounded-md border border-slate-200 bg-slate-50 p-3">
            <div>
              <label className="block text-[11px] font-medium text-slate-600 mb-1">
                Grade Code
              </label>
              <Input
                required
                placeholder="W180"
                value={newCode}
                onChange={(e) => setNewCode(e.target.value)}
                className="h-8 text-xs font-mono uppercase"
              />
            </div>
            <div className="sm:col-span-2">
              <label className="block text-[11px] font-medium text-slate-600 mb-1">
                Display Name
              </label>
              <Input
                required
                placeholder="White Whole 180"
                value={newName}
                onChange={(e) => setNewName(e.target.value)}
                className="h-8 text-xs"
              />
            </div>
            <div>
              <label className="block text-[11px] font-medium text-slate-600 mb-1">
                Category
              </label>
              <Select
                value={newCategory}
                onChange={(e) => setNewCategory(e.target.value as GradeCategory)}
                className="h-8 w-full text-xs"
              >
                <option value="good">Good</option>
                <option value="undefined">Undefined</option>
                <option value="rejected">Rejected</option>
              </Select>
            </div>
            <div className="flex items-center gap-2">
              <div className="flex-1">
                <label className="block text-[11px] font-medium text-slate-600 mb-1">
                  Color
                </label>
                <Input
                  type="color"
                  value={newColor}
                  onChange={(e) => setNewColor(e.target.value)}
                  className="h-8 p-1 cursor-pointer"
                />
              </div>
              <div className="w-16">
                <label className="block text-[11px] font-medium text-slate-600 mb-1">
                  Order
                </label>
                <Input
                  type="number"
                  value={newSortOrder}
                  onChange={(e) => setNewSortOrder(e.target.value)}
                  className="h-8 text-xs"
                />
              </div>
            </div>
            <div>
              <Button type="submit" size="sm" className="w-full h-8">
                <Plus className="h-3.5 w-3.5" />
                Add Grade
              </Button>
            </div>
          </form>

          {gradeError && (
            <div className="rounded-md border border-red-200 bg-red-50 px-3 py-2 text-xs text-red-700">
              {gradeError}
            </div>
          )}

          <Table>
            <TableHeader>
              <TableRow>
                <TableHead>Code</TableHead>
                <TableHead>Name</TableHead>
                <TableHead>Category</TableHead>
                <TableHead>Order</TableHead>
                <TableHead>Status</TableHead>
                <TableHead className="text-right">Actions</TableHead>
              </TableRow>
            </TableHeader>
            <TableBody>
              {grades.map((g) => (
                <TableRow key={g.id}>
                  <TableCell className="font-mono text-xs font-semibold">
                    <span
                      className="mr-2 inline-block h-2.5 w-2.5 rounded-full"
                      style={{ backgroundColor: g.color }}
                    />
                    {g.code}
                  </TableCell>
                  <TableCell className="text-xs">{g.name}</TableCell>
                  <TableCell className="text-xs capitalize">{g.category}</TableCell>
                  <TableCell className="text-xs tabular-nums">{g.sort_order}</TableCell>
                  <TableCell>
                    <Badge variant={g.is_active ? "online" : "default"}>
                      {g.is_active ? "Active" : "Inactive"}
                    </Badge>
                  </TableCell>
                  <TableCell className="text-right space-x-2">
                    <Button
                      type="button"
                      size="sm"
                      variant="outline"
                      onClick={() => handleToggleGrade(g)}
                    >
                      {g.is_active ? "Disable" : "Enable"}
                    </Button>
                    <Button
                      type="button"
                      size="sm"
                      variant="ghost"
                      onClick={() => handleDeleteGrade(g)}
                      className="text-red-600 hover:bg-red-50"
                    >
                      <Trash2 className="h-3.5 w-3.5" />
                    </Button>
                  </TableCell>
                </TableRow>
              ))}
            </TableBody>
          </Table>
        </CardContent>
      </Card>

      {/* Network Gateway Security & Dev Sample Sandbox */}
      <div className="grid grid-cols-1 gap-4 lg:grid-cols-2">
        <Card>
          <CardHeader>
            <CardTitle className="flex items-center gap-2">
              <ShieldCheck className="h-4 w-4 text-emerald-600" />
              Network-Level Access Security
            </CardTitle>
            <CardDescription>
              Direct administrator dashboard without an in-app login screen.
            </CardDescription>
          </CardHeader>
          <CardContent className="space-y-2 text-xs text-slate-600">
            <p>
              • Configure <code className="font-mono text-slate-800">ADMIN_ALLOWED_IPS</code> or{" "}
              <code className="font-mono text-slate-800">ADMIN_GATEWAY_HEADER</code> /{" "}
              <code className="font-mono text-slate-800">ADMIN_GATEWAY_SECRET</code> and deploy behind a private gateway (Cloudflare Access, Tailscale, WireGuard, or VPC IP allowlist).
            </p>
            <p>
              • <code className="font-mono text-slate-800">machine_credentials</code> stores only SHA-256 / HMAC-SHA256 hashes and revokes all permissions from Supabase{" "}
              <code className="font-mono text-slate-800">anon</code> and{" "}
              <code className="font-mono text-slate-800">authenticated</code> roles.
            </p>
            <p>
              • Machine telemetry (<code className="font-mono text-slate-800">/api/v1/telemetry</code>) and heartbeats (<code className="font-mono text-slate-800">/api/v1/heartbeat</code>) authenticate per-machine via Bearer API keys and enforce strict <code className="font-mono text-slate-800">machine_id</code> isolation.
            </p>
          </CardContent>
        </Card>

        <Card>
          <CardHeader>
            <CardTitle className="flex items-center gap-2">
              <Database className="h-4 w-4 text-slate-600" />
              Development Sample Sandbox (Isolated)
            </CardTitle>
            <CardDescription>
              Sample records are tagged <code className="font-mono">is_sample=true</code> and excluded from production metrics by default.
            </CardDescription>
          </CardHeader>
          <CardContent className="space-y-3 text-xs">
            <div className="flex flex-wrap items-center gap-2">
              <Button type="button" variant="outline" size="sm" onClick={handleSeedSample}>
                Load Sample Sandbox Data
              </Button>
              <Button
                type="button"
                variant="outline"
                size="sm"
                onClick={handleClearSample}
                className="text-red-600 hover:bg-red-50"
              >
                Clear Sample Data
              </Button>
            </div>
            {sandboxStatus && (
              <p className="font-medium text-slate-700">{sandboxStatus}</p>
            )}
          </CardContent>
        </Card>
      </div>
    </div>
  );
}
