-- Run once in the Supabase SQL editor BEFORE deploying the matching code. Safe to run twice.

-- Weight is unknown until a weighing system exists: stored as NULL, never estimated.
ALTER TABLE public.production_logs
  ALTER COLUMN good_weight_kg DROP NOT NULL,
  ALTER COLUMN undefined_weight_kg DROP NOT NULL,
  ALTER COLUMN rejected_weight_kg DROP NOT NULL,
  ALTER COLUMN total_weight_kg DROP NOT NULL;

-- Idle and downtime as reported by the machine.
ALTER TABLE public.production_logs
  ADD COLUMN IF NOT EXISTS idle_seconds DOUBLE PRECISION NOT NULL DEFAULT 0 CHECK (idle_seconds >= 0),
  ADD COLUMN IF NOT EXISTS downtime_seconds DOUBLE PRECISION NOT NULL DEFAULT 0 CHECK (downtime_seconds >= 0);

-- The browser no longer talks to the database: the public (anon) key may read nothing.
DROP POLICY IF EXISTS "Allow read system_settings" ON public.system_settings;
DROP POLICY IF EXISTS "Allow read machines" ON public.machines;
DROP POLICY IF EXISTS "Allow read grade_definitions" ON public.grade_definitions;
DROP POLICY IF EXISTS "Allow read production_logs" ON public.production_logs;
DROP POLICY IF EXISTS "Allow read machine_heartbeats" ON public.machine_heartbeats;
DROP POLICY IF EXISTS "Allow read machine_sessions" ON public.machine_sessions;
DROP POLICY IF EXISTS "Allow read machine_events" ON public.machine_events;
REVOKE ALL ON ALL TABLES IN SCHEMA public FROM anon, authenticated;
