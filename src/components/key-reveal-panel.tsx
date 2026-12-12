"use client";

import React, { useState } from "react";
import { AlertTriangle, Check, Copy, Download } from "lucide-react";
import { Button } from "@/components/ui/button";

export interface IssuedCredentialResult {
  machine: {
    machine_id: string;
    name: string;
    factory_name: string | null;
    location: string | null;
    heartbeat_interval_seconds: number;
    offline_threshold_seconds: number;
  };
  api_key: string;
  key_prefix: string;
  endpoints: {
    telemetry: string;
    heartbeat: string;
  };
  note?: string;
}

export function KeyRevealPanel({
  issued,
  onDone,
}: {
  issued: IssuedCredentialResult;
  onDone: () => void;
}) {
  const [copiedKey, setCopiedKey] = useState(false);
  const [copiedEndpoint, setCopiedEndpoint] = useState<string | null>(null);

  const copyText = async (text: string, type: "key" | "telemetry" | "heartbeat") => {
    try {
      await navigator.clipboard.writeText(text);
      if (type === "key") {
        setCopiedKey(true);
        setTimeout(() => setCopiedKey(false), 2000);
      } else {
        setCopiedEndpoint(type);
        setTimeout(() => setCopiedEndpoint(null), 2000);
      }
    } catch {
      // Clipboard fallback ignored
    }
  };

  const downloadConfiguration = () => {
    const configPayload = {
      product: "NeuraControl",
      company: "NeuraGlobal",
      machine_id: issued.machine.machine_id,
      machine_name: issued.machine.name,
      factory_name: issued.machine.factory_name,
      location: issued.machine.location,
      api_key: issued.api_key,
      endpoints: issued.endpoints,
      auth_header: "Authorization: Bearer <api_key>",
      heartbeat_interval_seconds: issued.machine.heartbeat_interval_seconds,
      offline_threshold_seconds: issued.machine.offline_threshold_seconds,
      generated_at_utc: new Date().toISOString(),
    };

    const blob = new Blob([JSON.stringify(configPayload, null, 2)], {
      type: "application/json",
    });
    const url = URL.createObjectURL(blob);
    const a = document.createElement("a");
    a.href = url;
    a.download = `neuracontrol-${issued.machine.machine_id}.json`;
    a.click();
    URL.revokeObjectURL(url);
  };

  return (
    <div className="space-y-4">
      <div className="flex items-start gap-2.5 rounded-md border border-amber-200 bg-amber-50 p-3 text-xs text-amber-900">
        <AlertTriangle className="h-4 w-4 shrink-0 text-amber-600 mt-0.5" />
        <div>
          <p className="font-semibold">Save this API key now — it will never be shown again.</p>
          <p className="mt-0.5 text-amber-800">
            NeuraControl stores only a cryptographic hash of this key. If lost, you must revoke and regenerate a new key.
          </p>
        </div>
      </div>

      <div className="grid grid-cols-1 sm:grid-cols-2 gap-3 rounded-md border border-slate-200 bg-slate-50 p-3 text-xs">
        <div>
          <div className="text-slate-500">Machine Name</div>
          <div className="font-semibold text-slate-900">{issued.machine.name}</div>
        </div>
        <div>
          <div className="text-slate-500">Assigned Machine ID</div>
          <div className="font-mono font-semibold text-slate-900">{issued.machine.machine_id}</div>
        </div>
      </div>

      <div>
        <label className="block text-xs font-medium text-slate-700 mb-1">
          Machine API Key (Displayed Once)
        </label>
        <div className="flex flex-col sm:flex-row sm:items-center gap-2">
          <code className="flex-1 rounded-md border border-slate-200 bg-slate-900 px-3 py-2 font-mono text-xs text-emerald-300 break-all select-all">
            {issued.api_key}
          </code>
          <Button
            type="button"
            variant="outline"
            size="sm"
            onClick={() => copyText(issued.api_key, "key")}
            className="shrink-0 w-full sm:w-auto"
          >
            {copiedKey ? (
              <>
                <Check className="h-3.5 w-3.5 text-emerald-600" />
                Copied
              </>
            ) : (
              <>
                <Copy className="h-3.5 w-3.5" />
                Copy API Key
              </>
            )}
          </Button>
        </div>
      </div>

      <div className="space-y-2">
        <label className="block text-xs font-medium text-slate-700">
          Machine Communication API Endpoints
        </label>
        <div className="space-y-1.5">
          <div className="flex items-center justify-between gap-2 rounded-md border border-slate-200 bg-slate-50 px-3 py-2">
            <div className="min-w-0">
              <span className="mr-2 rounded bg-blue-100 px-1.5 py-0.5 font-mono text-[10px] font-semibold text-blue-800">
                POST
              </span>
              <span className="font-mono text-xs text-slate-800 break-all">
                {issued.endpoints.telemetry}
              </span>
            </div>
            <Button
              type="button"
              variant="ghost"
              size="sm"
              onClick={() => copyText(issued.endpoints.telemetry, "telemetry")}
            >
              {copiedEndpoint === "telemetry" ? (
                <Check className="h-3.5 w-3.5 text-emerald-600" />
              ) : (
                <Copy className="h-3.5 w-3.5" />
              )}
            </Button>
          </div>

          <div className="flex items-center justify-between gap-2 rounded-md border border-slate-200 bg-slate-50 px-3 py-2">
            <div className="min-w-0">
              <span className="mr-2 rounded bg-emerald-100 px-1.5 py-0.5 font-mono text-[10px] font-semibold text-emerald-800">
                POST
              </span>
              <span className="font-mono text-xs text-slate-800 break-all">
                {issued.endpoints.heartbeat}
              </span>
            </div>
            <Button
              type="button"
              variant="ghost"
              size="sm"
              onClick={() => copyText(issued.endpoints.heartbeat, "heartbeat")}
            >
              {copiedEndpoint === "heartbeat" ? (
                <Check className="h-3.5 w-3.5 text-emerald-600" />
              ) : (
                <Copy className="h-3.5 w-3.5" />
              )}
            </Button>
          </div>
        </div>
      </div>

      <div className="flex flex-col-reverse sm:flex-row sm:items-center sm:justify-between gap-2 pt-2 border-t border-slate-100">
        <Button type="button" variant="outline" onClick={downloadConfiguration} className="w-full sm:w-auto">
          <Download className="h-4 w-4" />
          Download Configuration
        </Button>
        <Button type="button" onClick={onDone} className="w-full sm:w-auto">
          Done
        </Button>
      </div>
    </div>
  );
}
