import type { DatePreset } from "./types";

export interface ResolvedDateRange {
  preset: DatePreset;
  from: string; // UTC ISO string inclusive
  to: string; // UTC ISO string inclusive
  label: string;
  windowHours: number;
}

function startOfUtcDay(date: Date): Date {
  return new Date(Date.UTC(date.getUTCFullYear(), date.getUTCMonth(), date.getUTCDate(), 0, 0, 0, 0));
}

function endOfUtcDay(date: Date): Date {
  return new Date(Date.UTC(date.getUTCFullYear(), date.getUTCMonth(), date.getUTCDate(), 23, 59, 59, 999));
}

export function resolveDateRange(
  presetParam?: string | null,
  customFrom?: string | null,
  customTo?: string | null,
  now: Date = new Date()
): ResolvedDateRange {
  const preset = (["today", "yesterday", "7d", "30d", "custom"].includes(presetParam || "")
    ? presetParam
    : "today") as DatePreset;

  let start: Date;
  let end: Date;
  let label: string;

  switch (preset) {
    case "yesterday": {
      const y = new Date(now.getTime() - 86_400_000);
      start = startOfUtcDay(y);
      end = endOfUtcDay(y);
      label = `Yesterday (${start.toISOString().slice(0, 10)} UTC)`;
      break;
    }
    case "7d": {
      const s = new Date(now.getTime() - 6 * 86_400_000);
      start = startOfUtcDay(s);
      end = endOfUtcDay(now);
      label = "Last 7 Days";
      break;
    }
    case "30d": {
      const s = new Date(now.getTime() - 29 * 86_400_000);
      start = startOfUtcDay(s);
      end = endOfUtcDay(now);
      label = "Last 30 Days";
      break;
    }
    case "custom": {
      const parsedFrom = customFrom ? new Date(customFrom.length === 10 ? `${customFrom}T00:00:00.000Z` : customFrom) : null;
      const parsedTo = customTo ? new Date(customTo.length === 10 ? `${customTo}T23:59:59.999Z` : customTo) : null;
      if (parsedFrom && !Number.isNaN(parsedFrom.getTime())) {
        start = parsedFrom;
      } else {
        start = startOfUtcDay(now);
      }
      if (parsedTo && !Number.isNaN(parsedTo.getTime()) && parsedTo >= start) {
        end = parsedTo;
      } else {
        end = endOfUtcDay(start);
      }
      label = `${start.toISOString().slice(0, 10)} to ${end.toISOString().slice(0, 10)} (UTC)`;
      break;
    }
    case "today":
    default: {
      start = startOfUtcDay(now);
      end = endOfUtcDay(now);
      label = `Today (${start.toISOString().slice(0, 10)} UTC)`;
      break;
    }
  }

  const windowHours = Math.max(0.01, (Math.min(end.getTime(), now.getTime()) - start.getTime()) / 3_600_000);

  return {
    preset,
    from: start.toISOString(),
    to: end.toISOString(),
    label,
    windowHours,
  };
}
