import React from "react";
import { Badge } from "@/components/ui/badge";
import type { OnlineStatus, OperatingStatus } from "@/lib/types";

export function OnlineStatusBadge({
  status,
  ageSeconds,
}: {
  status: OnlineStatus;
  ageSeconds?: number | null;
}) {
  if (status === "online") {
    return (
      <Badge variant="online" title={ageSeconds !== null && ageSeconds !== undefined ? `Heartbeat ${ageSeconds}s ago` : undefined}>
        <span className="h-1.5 w-1.5 rounded-full bg-emerald-600" />
        Online
      </Badge>
    );
  }
  if (status === "warning") {
    return (
      <Badge variant="warning" title={ageSeconds !== null && ageSeconds !== undefined ? `Heartbeat ${ageSeconds}s ago` : undefined}>
        <span className="h-1.5 w-1.5 rounded-full bg-amber-500" />
        Warning
      </Badge>
    );
  }
  return (
    <Badge variant="offline" title={ageSeconds !== null && ageSeconds !== undefined ? `Heartbeat ${ageSeconds}s ago` : "No heartbeat received"}>
      <span className="h-1.5 w-1.5 rounded-full bg-red-600" />
      Offline
    </Badge>
  );
}

export function OperatingStatusBadge({
  operatingStatus,
  onlineStatus,
}: {
  operatingStatus: OperatingStatus;
  onlineStatus: OnlineStatus;
}) {
  if (onlineStatus === "offline") {
    return (
      <Badge variant="default" className="text-slate-500">
        Disconnected
      </Badge>
    );
  }

  switch (operatingStatus) {
    case "running":
      return <Badge variant="blue">Running</Badge>;
    case "idle":
      return <Badge variant="outline">Idle</Badge>;
    case "warning":
      return <Badge variant="warning">Warning</Badge>;
    case "error":
      return <Badge variant="offline">Error</Badge>;
    case "stopped":
    default:
      return <Badge variant="default">Stopped</Badge>;
  }
}
