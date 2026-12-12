"use client";

import { useEffect, useRef, useState } from "react";
import {
  getSupabaseBrowserClient,
  isBrowserSupabaseRealtimeAvailable,
} from "@/lib/db/supabase-browser";

export function useRealtimeRefresh(onRefresh: () => void, refreshIntervalMs = 15000) {
  const callbackRef = useRef(onRefresh);
  const [channelMode] = useState<"supabase" | "sse">(() =>
    isBrowserSupabaseRealtimeAvailable() ? "supabase" : "sse"
  );

  useEffect(() => {
    callbackRef.current = onRefresh;
  }, [onRefresh]);

  useEffect(() => {
    let debounceTimer: ReturnType<typeof setTimeout> | null = null;
    const trigger = () => {
      if (debounceTimer) clearTimeout(debounceTimer);
      debounceTimer = setTimeout(() => {
        callbackRef.current();
      }, 250);
    };

    let cleanupTransport: () => void = () => {};

    if (isBrowserSupabaseRealtimeAvailable()) {
      const supabase = getSupabaseBrowserClient();
      if (supabase) {
        const channel = supabase
          .channel("neuracontrol-live")
          .on(
            "postgres_changes",
            { event: "*", schema: "public", table: "machines" },
            trigger
          )
          .on(
            "postgres_changes",
            { event: "*", schema: "public", table: "production_logs" },
            trigger
          )
          .on(
            "postgres_changes",
            { event: "*", schema: "public", table: "machine_heartbeats" },
            trigger
          )
          .on(
            "postgres_changes",
            { event: "*", schema: "public", table: "machine_events" },
            trigger
          )
          .on(
            "postgres_changes",
            { event: "*", schema: "public", table: "grade_definitions" },
            trigger
          )
          .subscribe();

        cleanupTransport = () => {
          supabase.removeChannel(channel);
        };
      }
    } else {
      const es = new EventSource("/api/stream");
      es.addEventListener("change", trigger);
      cleanupTransport = () => {
        es.close();
      };
    }

    const pollTimer = setInterval(() => {
      callbackRef.current();
    }, refreshIntervalMs);

    return () => {
      if (debounceTimer) clearTimeout(debounceTimer);
      clearInterval(pollTimer);
      cleanupTransport();
    };
  }, [refreshIntervalMs]);

  return { channelMode };
}
