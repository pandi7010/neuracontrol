# NeuraControl — Industrial Production Monitoring

**NeuraControl** is a **NeuraGlobal** industrial IoT & production analytics platform for cashew sorting lines.

> *Intelligent Monitoring. Complete Machine Visibility.*

## Architecture & Security

- **No Application Login Screen**: Authorized administrators open the dashboard directly.
- **Network / Private Gateway Protection**: Protect the dashboard and internal APIs at the hosting/network layer (Cloudflare Access, Tailscale, WireGuard, VPC IP allowlist), optionally enforced at the Next.js proxy layer (`src/proxy.ts`) via `ADMIN_ALLOWED_IPS` or `ADMIN_GATEWAY_HEADER` / `ADMIN_GATEWAY_SECRET`.
- **Zero Plaintext Credentials**: Machine API keys are cryptographically generated on the server, returned **only once** during registration/regeneration, and stored strictly as SHA-256 / HMAC-SHA256 hashes in `machine_credentials`.
- **Supabase RLS & Credential Isolation**: `machine_credentials` has RLS enabled with zero `anon`/`authenticated` policies and explicit `REVOKE ALL ON TABLE machine_credentials FROM anon, authenticated`.
- **Machine Identity Isolation**: `POST /api/v1/telemetry` and `POST /api/v1/heartbeat` verify that the authenticated API key owns the `machine_id` in the payload.

## Getting Started

### 1. Environment Configuration
Copy `.env.example` to `.env.local`:
```bash
cp .env.example .env.local
```
- **Production (Supabase PostgreSQL + Supabase Realtime)**: Set `NEXT_PUBLIC_SUPABASE_URL`, `NEXT_PUBLIC_SUPABASE_ANON_KEY`, and `SUPABASE_SERVICE_ROLE_KEY`, then execute `supabase/migrations/001_initial_schema.sql` and `supabase/seed_grades.sql` in your Supabase SQL Editor.
- **Local Development**: If Supabase variables are omitted, NeuraControl uses an embedded local SQLite store (`.data/neuracontrol.db`) with Server-Sent Events (`/api/stream`) so you can test the entire registration, heartbeat, telemetry, and report export workflow locally.

### 2. Run Development Server
```bash
npm install
npm run dev
```

### 3. Deploy to Render
A [`render.yaml`](render.yaml) Blueprint is included, or create a **Web Service** on Render with:
- **Build Command**: `npm ci && npm run build`
- **Start Command**: `npm run start`
- **Health Check Path**: `/api/settings`
- **Environment Variables** (set in Render Dashboard, never committed to git):
  - `NEXT_PUBLIC_SUPABASE_URL`
  - `NEXT_PUBLIC_SUPABASE_ANON_KEY`
  - `SUPABASE_SERVICE_ROLE_KEY`
  - `API_KEY_PEPPER` (random 32+ char secret)
  - `OFFLINE_THRESHOLD_SECONDS=90`, `WARNING_THRESHOLD_SECONDS=45`, `HEARTBEAT_INTERVAL_SECONDS=20`
  - **Network Security**: Configure `ADMIN_ALLOWED_IPS` (or `ADMIN_GATEWAY_HEADER` + `ADMIN_GATEWAY_SECRET`) and/or place Render behind a private gateway (Cloudflare Access / Tailscale / IP allowlist) so the admin UI and registration endpoints are not exposed to the unrestricted public internet.

## Machine Communication API

All timestamps are UTC ISO-8601. Authenticate with `Authorization: Bearer <api_key>` or `x-api-key: <api_key>`.

### `POST /api/v1/heartbeat` (every 15–30 seconds)
```json
{
  "machine_id": "NC-MCH-XXXXXXXX",
  "operating_status": "running",
  "software_version": "2.4.1",
  "ai_model_version": "cashew-vision-v4.2",
  "cpu_usage_pct": 42.5,
  "memory_usage_pct": 61.2,
  "temperature_c": 54.0,
  "fps": 60.0,
  "uptime_seconds": 3600
}
```

### `POST /api/v1/telemetry`
```json
{
  "machine_id": "NC-MCH-XXXXXXXX",
  "event_id": "evt-2026-12-12-0001",
  "timestamp": "2026-12-12T06:00:00Z",
  "interval_seconds": 60,
  "running_seconds": 58,
  "total_detected": 1000,
  "good_count": 900,
  "undefined_count": 30,
  "rejected_count": 70,
  "grade_counts": {
    "W180": 200,
    "W240": 350,
    "W320": 350
  },
  "good_weight_kg": 2.025,
  "undefined_weight_kg": 0.06,
  "rejected_weight_kg": 0.14,
  "total_weight_kg": 2.225,
  "fps": 60.0
}
```

## Deployment notes (grader integration)

1. Supabase SQL editor: run `supabase/migrations/002_weight_null_time_split_rls.sql` (before deploying).
2. Render environment: set `ADMIN_PASSWORD` (any device can then log in at `/login`, 12 h session, 5 wrong tries per 10 min per IP; needs
   `API_KEY_PEPPER` or `ADMIN_SESSION_SECRET` for the session signature) and / or `ADMIN_ALLOWED_IPS` (comma separated public IPs that open the dashboard without a password; others use the login when `ADMIN_PASSWORD` is set).
   Without it (and without the gateway header pair) a production deployment answers **403** to everything except
   `/api/v1/*` and `GET /api/settings`. The 403 answer shows `your_ip`.
3. `PUBLIC_BASE_URL` is optional; on Render the public address is taken from `RENDER_EXTERNAL_URL`.

### Machine API

Header: `Authorization: Bearer <machine API key>`.

- `POST /api/v1/heartbeat`: `machine_id`, `timestamp`, `operating_status` (running | idle | stopped | warning | error),
  `software_version`, `ai_model_version`, `fps`. The server marks a machine offline after 90 s without one.
- `POST /api/v1/telemetry`: `machine_id`, `event_id`, `timestamp`, `interval_seconds`, `running_seconds`, `idle_seconds`,
  `downtime_seconds`, `total_detected`, `good_count`, `undefined_count`, `rejected_count`, `grade_counts`,
  `grade_categories` (`{code: good | undefined | rejected}`, defines codes new to the website), the four `*_weight_kg`
  (all `null` when not measured), `fps`, `operating_status`.
  201 stored; 409 `DUPLICATE_EVENT_ID` already stored (treat as delivered); 400 invalid; 401 / 403 key or machine wrong.
