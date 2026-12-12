-- NeuraControl Industrial Production Monitoring Schema
-- All timestamps are stored in UTC (TIMESTAMPTZ).

CREATE EXTENSION IF NOT EXISTS pgcrypto;

-- 1. Global platform settings (e.g. heartbeat/offline thresholds)
CREATE TABLE IF NOT EXISTS public.system_settings (
  key TEXT PRIMARY KEY,
  value JSONB NOT NULL,
  updated_at TIMESTAMPTZ NOT NULL DEFAULT timezone('utc', now())
);

INSERT INTO public.system_settings (key, value)
VALUES (
  'monitoring_thresholds',
  '{"heartbeat_interval_seconds": 20, "warning_threshold_seconds": 45, "offline_threshold_seconds": 90}'::jsonb
)
ON CONFLICT (key) DO NOTHING;

-- 2. Registered sorting machines
CREATE TABLE IF NOT EXISTS public.machines (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  machine_id TEXT NOT NULL UNIQUE,
  name TEXT NOT NULL,
  factory_name TEXT,
  location TEXT,
  operating_status TEXT NOT NULL DEFAULT 'stopped'
    CHECK (operating_status IN ('running', 'idle', 'stopped', 'warning', 'error')),
  software_version TEXT,
  ai_model_version TEXT,
  last_heartbeat_at TIMESTAMPTZ,
  last_telemetry_at TIMESTAMPTZ,
  heartbeat_interval_seconds INTEGER NOT NULL DEFAULT 20 CHECK (heartbeat_interval_seconds > 0),
  offline_threshold_seconds INTEGER NOT NULL DEFAULT 90 CHECK (offline_threshold_seconds > 0),
  is_sample BOOLEAN NOT NULL DEFAULT FALSE,
  metadata JSONB NOT NULL DEFAULT '{}'::jsonb,
  created_at TIMESTAMPTZ NOT NULL DEFAULT timezone('utc', now()),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT timezone('utc', now())
);

CREATE INDEX IF NOT EXISTS idx_machines_last_heartbeat ON public.machines (last_heartbeat_at DESC);
CREATE INDEX IF NOT EXISTS idx_machines_factory ON public.machines (factory_name);
CREATE INDEX IF NOT EXISTS idx_machines_is_sample ON public.machines (is_sample);

-- 3. Machine API credentials (NEVER exposed to browser Data API)
CREATE TABLE IF NOT EXISTS public.machine_credentials (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  machine_id TEXT NOT NULL REFERENCES public.machines(machine_id) ON DELETE CASCADE,
  key_prefix TEXT NOT NULL,
  key_hash TEXT NOT NULL UNIQUE,
  is_active BOOLEAN NOT NULL DEFAULT TRUE,
  last_used_at TIMESTAMPTZ,
  revoked_at TIMESTAMPTZ,
  created_at TIMESTAMPTZ NOT NULL DEFAULT timezone('utc', now())
);

CREATE INDEX IF NOT EXISTS idx_machine_credentials_machine_id ON public.machine_credentials (machine_id);
CREATE INDEX IF NOT EXISTS idx_machine_credentials_active_hash ON public.machine_credentials (key_hash) WHERE is_active = TRUE AND revoked_at IS NULL;

-- 4. Configurable cashew grade definitions (no hardcoded grade list)
CREATE TABLE IF NOT EXISTS public.grade_definitions (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  code TEXT NOT NULL UNIQUE,
  name TEXT NOT NULL,
  category TEXT NOT NULL DEFAULT 'good'
    CHECK (category IN ('good', 'undefined', 'rejected')),
  color TEXT NOT NULL DEFAULT '#2563eb',
  sort_order INTEGER NOT NULL DEFAULT 0,
  is_active BOOLEAN NOT NULL DEFAULT TRUE,
  description TEXT,
  created_at TIMESTAMPTZ NOT NULL DEFAULT timezone('utc', now()),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT timezone('utc', now())
);

CREATE INDEX IF NOT EXISTS idx_grade_definitions_active_sort ON public.grade_definitions (is_active, sort_order);

-- 5. Production telemetry logs
CREATE TABLE IF NOT EXISTS public.production_logs (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  machine_id TEXT NOT NULL REFERENCES public.machines(machine_id) ON DELETE CASCADE,
  event_id TEXT NOT NULL,
  "timestamp" TIMESTAMPTZ NOT NULL,
  interval_seconds DOUBLE PRECISION NOT NULL CHECK (interval_seconds > 0),
  running_seconds DOUBLE PRECISION NOT NULL CHECK (running_seconds >= 0 AND running_seconds <= interval_seconds),
  total_detected INTEGER NOT NULL CHECK (total_detected >= 0),
  good_count INTEGER NOT NULL CHECK (good_count >= 0),
  undefined_count INTEGER NOT NULL CHECK (undefined_count >= 0),
  rejected_count INTEGER NOT NULL CHECK (rejected_count >= 0),
  grade_counts JSONB NOT NULL DEFAULT '{}'::jsonb,
  good_weight_kg DOUBLE PRECISION NOT NULL CHECK (good_weight_kg >= 0),
  undefined_weight_kg DOUBLE PRECISION NOT NULL CHECK (undefined_weight_kg >= 0),
  rejected_weight_kg DOUBLE PRECISION NOT NULL CHECK (rejected_weight_kg >= 0),
  total_weight_kg DOUBLE PRECISION NOT NULL CHECK (total_weight_kg >= 0),
  fps DOUBLE PRECISION NOT NULL DEFAULT 0 CHECK (fps >= 0),
  is_sample BOOLEAN NOT NULL DEFAULT FALSE,
  created_at TIMESTAMPTZ NOT NULL DEFAULT timezone('utc', now()),
  CONSTRAINT uq_production_logs_machine_event UNIQUE (machine_id, event_id),
  CONSTRAINT chk_production_logs_counts_sum CHECK (good_count + undefined_count + rejected_count = total_detected)
);

CREATE INDEX IF NOT EXISTS idx_production_logs_machine_ts ON public.production_logs (machine_id, "timestamp" DESC);
CREATE INDEX IF NOT EXISTS idx_production_logs_ts ON public.production_logs ("timestamp" DESC);
CREATE INDEX IF NOT EXISTS idx_production_logs_is_sample_ts ON public.production_logs (is_sample, "timestamp" DESC);
CREATE INDEX IF NOT EXISTS idx_production_logs_grade_counts ON public.production_logs USING GIN (grade_counts);

-- 6. Machine heartbeats
CREATE TABLE IF NOT EXISTS public.machine_heartbeats (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  machine_id TEXT NOT NULL REFERENCES public.machines(machine_id) ON DELETE CASCADE,
  "timestamp" TIMESTAMPTZ NOT NULL DEFAULT timezone('utc', now()),
  operating_status TEXT NOT NULL
    CHECK (operating_status IN ('running', 'idle', 'stopped', 'warning', 'error')),
  software_version TEXT,
  ai_model_version TEXT,
  cpu_usage_pct DOUBLE PRECISION CHECK (cpu_usage_pct IS NULL OR (cpu_usage_pct >= 0 AND cpu_usage_pct <= 100)),
  memory_usage_pct DOUBLE PRECISION CHECK (memory_usage_pct IS NULL OR (memory_usage_pct >= 0 AND memory_usage_pct <= 100)),
  temperature_c DOUBLE PRECISION,
  fps DOUBLE PRECISION CHECK (fps IS NULL OR fps >= 0),
  uptime_seconds DOUBLE PRECISION CHECK (uptime_seconds IS NULL OR uptime_seconds >= 0),
  ip_address TEXT,
  payload JSONB NOT NULL DEFAULT '{}'::jsonb,
  is_sample BOOLEAN NOT NULL DEFAULT FALSE,
  created_at TIMESTAMPTZ NOT NULL DEFAULT timezone('utc', now())
);

CREATE INDEX IF NOT EXISTS idx_machine_heartbeats_machine_ts ON public.machine_heartbeats (machine_id, "timestamp" DESC);

-- 7. Machine operating sessions
CREATE TABLE IF NOT EXISTS public.machine_sessions (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  machine_id TEXT NOT NULL REFERENCES public.machines(machine_id) ON DELETE CASCADE,
  started_at TIMESTAMPTZ NOT NULL DEFAULT timezone('utc', now()),
  ended_at TIMESTAMPTZ,
  status TEXT NOT NULL DEFAULT 'active'
    CHECK (status IN ('active', 'ended', 'interrupted')),
  operating_status TEXT NOT NULL DEFAULT 'running'
    CHECK (operating_status IN ('running', 'idle', 'stopped', 'warning', 'error')),
  software_version TEXT,
  ai_model_version TEXT,
  total_detected INTEGER NOT NULL DEFAULT 0 CHECK (total_detected >= 0),
  total_weight_kg DOUBLE PRECISION NOT NULL DEFAULT 0 CHECK (total_weight_kg >= 0),
  running_seconds DOUBLE PRECISION NOT NULL DEFAULT 0 CHECK (running_seconds >= 0),
  is_sample BOOLEAN NOT NULL DEFAULT FALSE,
  created_at TIMESTAMPTZ NOT NULL DEFAULT timezone('utc', now()),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT timezone('utc', now())
);

CREATE INDEX IF NOT EXISTS idx_machine_sessions_machine_started ON public.machine_sessions (machine_id, started_at DESC);
CREATE INDEX IF NOT EXISTS idx_machine_sessions_active ON public.machine_sessions (machine_id, status) WHERE status = 'active';

-- 8. Machine audit & operational events
CREATE TABLE IF NOT EXISTS public.machine_events (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  machine_id TEXT NOT NULL REFERENCES public.machines(machine_id) ON DELETE CASCADE,
  event_type TEXT NOT NULL,
  severity TEXT NOT NULL DEFAULT 'info'
    CHECK (severity IN ('info', 'warning', 'error', 'critical')),
  message TEXT NOT NULL,
  details JSONB NOT NULL DEFAULT '{}'::jsonb,
  occurred_at TIMESTAMPTZ NOT NULL DEFAULT timezone('utc', now()),
  is_sample BOOLEAN NOT NULL DEFAULT FALSE
);

CREATE INDEX IF NOT EXISTS idx_machine_events_machine_occurred ON public.machine_events (machine_id, occurred_at DESC);
CREATE INDEX IF NOT EXISTS idx_machine_events_severity ON public.machine_events (severity, occurred_at DESC);

-- Updated-at trigger helper
CREATE OR REPLACE FUNCTION public.set_updated_at_utc()
RETURNS TRIGGER AS $$
BEGIN
  NEW.updated_at = timezone('utc', now());
  RETURN NEW;
END;
$$ LANGUAGE plpgsql;

DROP TRIGGER IF EXISTS trg_machines_updated_at ON public.machines;
CREATE TRIGGER trg_machines_updated_at
  BEFORE UPDATE ON public.machines
  FOR EACH ROW EXECUTE FUNCTION public.set_updated_at_utc();

DROP TRIGGER IF EXISTS trg_grade_definitions_updated_at ON public.grade_definitions;
CREATE TRIGGER trg_grade_definitions_updated_at
  BEFORE UPDATE ON public.grade_definitions
  FOR EACH ROW EXECUTE FUNCTION public.set_updated_at_utc();

DROP TRIGGER IF EXISTS trg_machine_sessions_updated_at ON public.machine_sessions;
CREATE TRIGGER trg_machine_sessions_updated_at
  BEFORE UPDATE ON public.machine_sessions
  FOR EACH ROW EXECUTE FUNCTION public.set_updated_at_utc();

-- Row Level Security (RLS)
ALTER TABLE public.system_settings ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.machines ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.machine_credentials ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.grade_definitions ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.production_logs ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.machine_heartbeats ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.machine_sessions ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.machine_events ENABLE ROW LEVEL SECURITY;

-- Critical security control:
-- machine_credentials MUST NEVER be accessible via browser Data API (anon / authenticated).
REVOKE ALL ON TABLE public.machine_credentials FROM anon, authenticated;

-- Read-only policies for Realtime / browser dashboard (only non-secret telemetry & status tables).
-- Note: Mutations and credential management happen strictly on the server via service_role.
DROP POLICY IF EXISTS "Allow read system_settings" ON public.system_settings;
CREATE POLICY "Allow read system_settings" ON public.system_settings
  FOR SELECT TO anon, authenticated USING (true);

DROP POLICY IF EXISTS "Allow read machines" ON public.machines;
CREATE POLICY "Allow read machines" ON public.machines
  FOR SELECT TO anon, authenticated USING (true);

DROP POLICY IF EXISTS "Allow read grade_definitions" ON public.grade_definitions;
CREATE POLICY "Allow read grade_definitions" ON public.grade_definitions
  FOR SELECT TO anon, authenticated USING (true);

DROP POLICY IF EXISTS "Allow read production_logs" ON public.production_logs;
CREATE POLICY "Allow read production_logs" ON public.production_logs
  FOR SELECT TO anon, authenticated USING (true);

DROP POLICY IF EXISTS "Allow read machine_heartbeats" ON public.machine_heartbeats;
CREATE POLICY "Allow read machine_heartbeats" ON public.machine_heartbeats
  FOR SELECT TO anon, authenticated USING (true);

DROP POLICY IF EXISTS "Allow read machine_sessions" ON public.machine_sessions;
CREATE POLICY "Allow read machine_sessions" ON public.machine_sessions
  FOR SELECT TO anon, authenticated USING (true);

DROP POLICY IF EXISTS "Allow read machine_events" ON public.machine_events;
CREATE POLICY "Allow read machine_events" ON public.machine_events
  FOR SELECT TO anon, authenticated USING (true);

-- Enable Supabase Realtime publications for live dashboard updates
DO $$
BEGIN
  IF EXISTS (SELECT 1 FROM pg_publication WHERE pubname = 'supabase_realtime') THEN
    BEGIN
      ALTER PUBLICATION supabase_realtime ADD TABLE public.machines;
    EXCEPTION WHEN duplicate_object THEN NULL;
    END;
    BEGIN
      ALTER PUBLICATION supabase_realtime ADD TABLE public.production_logs;
    EXCEPTION WHEN duplicate_object THEN NULL;
    END;
    BEGIN
      ALTER PUBLICATION supabase_realtime ADD TABLE public.machine_heartbeats;
    EXCEPTION WHEN duplicate_object THEN NULL;
    END;
    BEGIN
      ALTER PUBLICATION supabase_realtime ADD TABLE public.machine_events;
    EXCEPTION WHEN duplicate_object THEN NULL;
    END;
    BEGIN
      ALTER PUBLICATION supabase_realtime ADD TABLE public.grade_definitions;
    EXCEPTION WHEN duplicate_object THEN NULL;
    END;
  END IF;
END $$;
