"use client";

import { useEffect, useRef } from "react";

/** Live updates through the server's own event stream, with polling as a fallback. The browser never talks to the database. */
export function useRealtimeRefresh(onRefresh: () => void, refreshIntervalMs = 15000) {
  const callbackRef = useRef(onRefresh);

  useEffect(() => {
    callbackRef.current = onRefresh;
  }, [onRefresh]);

  useEffect(() => {
    let debounceTimer: ReturnType<typeof setTimeout> | null = null;
    const es = new EventSource("/api/stream");
    es.addEventListener("change", () => {
      if (debounceTimer) clearTimeout(debounceTimer);
      debounceTimer = setTimeout(() => callbackRef.current(), 250);
    });
    const pollTimer = setInterval(() => callbackRef.current(), refreshIntervalMs);

    return () => {
      if (debounceTimer) clearTimeout(debounceTimer);
      clearInterval(pollTimer);
      es.close();
    };
  }, [refreshIntervalMs]);
}
