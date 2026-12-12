"use client";

import React from "react";
import { Calendar } from "lucide-react";
import { Input } from "@/components/ui/input";
import { cn } from "@/lib/utils";
import type { DatePreset } from "@/lib/types";

const PRESETS: Array<{ value: DatePreset; label: string }> = [
  { value: "today", label: "Today" },
  { value: "yesterday", label: "Yesterday" },
  { value: "7d", label: "Last 7 days" },
  { value: "30d", label: "Last 30 days" },
  { value: "custom", label: "Custom" },
];

export interface DateFilterValue {
  preset: DatePreset;
  from: string;
  to: string;
}

export function DateFilterBar({
  value,
  onChange,
}: {
  value: DateFilterValue;
  onChange: (next: DateFilterValue) => void;
}) {
  return (
    <div className="flex flex-col sm:flex-row sm:flex-wrap sm:items-center gap-2 w-full sm:w-auto">
      <div className="flex flex-wrap items-center gap-0.5 rounded-md border border-slate-200 bg-white p-0.5 w-full sm:w-auto">
        {PRESETS.map((p) => {
          const active = value.preset === p.value;
          return (
            <button
              key={p.value}
              type="button"
              onClick={() => {
                if (p.value === "custom" && (!value.from || !value.to)) {
                  const today = new Date().toISOString().slice(0, 10);
                  onChange({
                    preset: "custom",
                    from: value.from || today,
                    to: value.to || today,
                  });
                } else {
                  onChange({ ...value, preset: p.value });
                }
              }}
              className={cn(
                "flex-1 sm:flex-none rounded-sm px-2.5 py-1.5 sm:py-1 text-xs font-medium transition-colors whitespace-nowrap cursor-pointer",
                active
                  ? "bg-slate-900 text-white"
                  : "text-slate-600 hover:bg-slate-100 hover:text-slate-900"
              )}
            >
              {p.label}
            </button>
          );
        })}
      </div>

      {value.preset === "custom" && (
        <div className="flex flex-wrap sm:flex-nowrap items-center gap-2 rounded-md border border-slate-200 bg-white px-2.5 py-1.5 sm:py-1 w-full sm:w-auto">
          <Calendar className="h-3.5 w-3.5 text-slate-400 shrink-0 hidden sm:block" />
          <Input
            type="date"
            value={value.from}
            onChange={(e) => onChange({ ...value, from: e.target.value })}
            className="h-7 flex-1 sm:w-34 border-0 px-1 text-xs focus-visible:ring-0"
          />
          <span className="text-xs text-slate-400">to</span>
          <Input
            type="date"
            value={value.to}
            onChange={(e) => onChange({ ...value, to: e.target.value })}
            className="h-7 flex-1 sm:w-34 border-0 px-1 text-xs focus-visible:ring-0"
          />
        </div>
      )}
    </div>
  );
}
