import { EventEmitter } from "node:events";

export interface RealtimeChangeEvent {
  type: "machine" | "heartbeat" | "telemetry" | "event" | "grade" | "settings";
  machine_id?: string;
  timestamp: string;
}

const globalForBus = globalThis as unknown as {
  __neuracontrolRealtimeBus?: EventEmitter;
};

const bus = globalForBus.__neuracontrolRealtimeBus ?? new EventEmitter();
bus.setMaxListeners(100);
globalForBus.__neuracontrolRealtimeBus = bus;

export function emitRealtimeChange(event: RealtimeChangeEvent): void {
  bus.emit("change", event);
}

export function subscribeRealtimeChange(
  handler: (event: RealtimeChangeEvent) => void
): () => void {
  bus.on("change", handler);
  return () => {
    bus.off("change", handler);
  };
}
