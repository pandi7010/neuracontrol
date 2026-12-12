"use client";

import { createClient, type SupabaseClient } from "@supabase/supabase-js";

let browserClient: SupabaseClient | null = null;

export function isBrowserSupabaseRealtimeAvailable(): boolean {
  return Boolean(
    process.env.NEXT_PUBLIC_SUPABASE_URL &&
      process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY
  );
}

/**
 * Browser-safe Supabase client using only the public anon key for
 * Supabase Realtime subscriptions on read-only dashboard tables.
 * Never has access to machine_credentials or service_role secrets.
 */
export function getSupabaseBrowserClient(): SupabaseClient | null {
  if (!isBrowserSupabaseRealtimeAvailable()) return null;
  if (browserClient) return browserClient;

  browserClient = createClient(
    process.env.NEXT_PUBLIC_SUPABASE_URL!,
    process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY!,
    {
      realtime: {
        params: {
          eventsPerSecond: 10,
        },
      },
    }
  );
  return browserClient;
}
