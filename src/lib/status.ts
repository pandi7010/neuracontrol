import type { MonitoringThresholds, OnlineStatus, OperatingStatus } from "./types";

export const DEFAULT_THRESHOLDS: MonitoringThresholds = {
  heartbeat_interval_seconds: Number(process.env.HEARTBEAT_INTERVAL_SECONDS || 20),
  warning_threshold_seconds: Number(process.env.WARNING_THRESHOLD_SECONDS || 45),
  offline_threshold_seconds: Number(process.env.OFFLINE_THRESHOLD_SECONDS || 90),
};

/**
 * Computes machine online status strictly from its latest heartbeat timestamp
 * relative to current UTC time — never from whether it has ever uploaded data.
 *
 * - Red (offline): No heartbeat yet OR age > offline_threshold_seconds
 * - Yellow (warning): Heartbeat within offline threshold, but age > warning_threshold_seconds
 *   OR reported operating status is 'warning' / 'error'
 * - Green (online): Fresh heartbeat within warning threshold and healthy operating status
 */
export function computeOnlineStatus(
  lastHeartbeatAt: string | null | undefined,
  operatingStatus: OperatingStatus,
  thresholds: MonitoringThresholds = DEFAULT_THRESHOLDS,
  machineOfflineOverride?: number | null,
  nowMs: number = Date.now()
): { onlineStatus: OnlineStatus; heartbeatAgeSeconds: number | null } {
  if (!lastHeartbeatAt) {
    return { onlineStatus: "offline", heartbeatAgeSeconds: null };
  }

  const parsedMs = Date.parse(lastHeartbeatAt);
  if (Number.isNaN(parsedMs)) {
    return { onlineStatus: "offline", heartbeatAgeSeconds: null };
  }

  const ageSeconds = Math.max(0, Math.round((nowMs - parsedMs) / 1000));
  const offlineThreshold =
    machineOfflineOverride && machineOfflineOverride > 0
      ? machineOfflineOverride
      : thresholds.offline_threshold_seconds;
  const warningThreshold = Math.min(
    thresholds.warning_threshold_seconds,
    Math.max(15, Math.floor(offlineThreshold * 0.6))
  );

  if (ageSeconds > offlineThreshold) {
    return { onlineStatus: "offline", heartbeatAgeSeconds: ageSeconds };
  }

  if (
    operatingStatus === "warning" ||
    operatingStatus === "error" ||
    ageSeconds > warningThreshold
  ) {
    return { onlineStatus: "warning", heartbeatAgeSeconds: ageSeconds };
  }

  return { onlineStatus: "online", heartbeatAgeSeconds: ageSeconds };
}

export function formatDurationHours(hours: number): string {
  if (!Number.isFinite(hours) || hours <= 0) return "0.00 hrs";
  return `${hours.toFixed(2)} hrs`;
}

export function formatRelativeTime(isoTimestamp: string | null | undefined): string {
  if (!isoTimestamp) return "Never";
  const ms = Date.parse(isoTimestamp);
  if (Number.isNaN(ms)) return "Unknown";
  const diffSec = Math.max(0, Math.floor((Date.now() - ms) / 1000));
  if (diffSec < 5) return "Just now";
  if (diffSec < 60) return `${diffSec}s ago`;
  const mins = Math.floor(diffSec / 60);
  if (mins < 60) return `${mins}m ago`;
  const hours = Math.floor(mins / 60);
  if (hours < 24) return `${hours}h ${mins % 60}m ago`;
  const days = Math.floor(hours / 24);
  return `${days}d ${hours % 24}h ago`;
}
