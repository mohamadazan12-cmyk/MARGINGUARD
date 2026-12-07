# MarginGuard — Architecture Specification

## 1. Monorepo Workspace Layout

MarginGuard uses a single GitHub monorepo managed with **npm workspaces** (`["frontend", "backend"]`) and a single root `package-lock.json`.

```text
MARGINGUARD/
  frontend/                  # React 19 + Vite 6 + TypeScript strict + Tailwind CSS v4 + React Router
    public/
      manifest.webmanifest   # PWA Web App Manifest (standalone, icons 192/512/maskable)
      sw.js                  # Security-isolated Service Worker (public shell/static only + Web Push)
      offline.html           # Informative Indonesian offline fallback page
      icons/                 # icon-192.png, icon-512.png, icon-maskable-512.png, apple-touch-icon-180.png
      marginguard-logo.png   # Optimized 128x128 transparent navbar shield logo (17 KB)
    src/
      app/                   # AppProvider (memoized state/cloud orchestration), lazy AppShell, Router
      auth/                  # AuthProvider (Google Sign-In Only via Supabase Auth + logout SW/push cleanup)
      pages/                 # Lazy-loaded route screens (incl. dedicated /app/profil-usaha)
      components/            # Reusable primitives, PwaInstallCard, NotificationSettingsCard, NotificationBellCenter
      domain/                # Pure deterministic TS engines (units, HPP, finance, riskRadar, simulator, catalogMetadata, catalogSearch)
      repositories/          # LocalStorageAppRepository (Demo-only), SupabaseBusinessRepository (Cloud), demoSeeds
      services/              # Typed HTTP client (/api/*, configurable VITE_API_BASE_URL) + Zod + AbortSignal
      lib/                   # Formatting utilities, supabaseClient, pwa.ts (install/update/SW lifecycle)
      theme/                 # 10 color palettes x Light/Dark/System appearance engine
      tests/                 # Vitest + Testing Library unit & integration tests (74 tests)
    vercel.json              # Vercel SPA fallback, PWA headers & security headers
  backend/                   # Node.js 20+/22/24 + Express + TypeScript strict + compression + web-push
    src/
      config/                # Zod-validated env loader (Supabase, Gemini, VAPID, CRON_SECRET, Demo Quota)
      schemas/               # Upstream & internal DTO Zod schemas
      adapters/              # FoodPriceAdapter (PIHPS aggregator), GeminiAdapter, OpenAiCompatibleAdapter
      services/              # aiCache, aiPrivacyFilter, demoSession (HMAC), pushService (anti-SSRF), notificationRepository, priceAlertWorker, supabaseAuth
      middlewares/           # compression, helmet, non-wildcard CORS, rate limiters, concurrency limiter, sanitized error handler
      routes/                # /api/health, /api/market/*, /api/ai/*, /api/account/*, /api/notifications/*, /api/cron/*
      scripts/               # generateVapid.ts (CLI helper for VAPID keypair)
      tests/                 # Vitest + Supertest integration & security tests (38 tests)
    Dockerfile               # Multi-stage non-root Node 22 Alpine container
    .env.example             # Secret-free server configuration template
  supabase/migrations/       # Sequential PostgreSQL migrations 0001–0005 (26 tables, FORCE RLS, atomic RPCs)
  scripts/smoke-deploy.mjs   # Post-deployment smoke verification script
  render.yaml                # Render Blueprint for Express backend deployment
  docs/                      # Master PRD + architecture, database, security, PWA, push, AI, perf & deploy docs
  e2e/                       # Playwright Chromium desktop & mobile E2E suites
```

## 2. Strict Architectural Boundaries

- **Domain purity (`frontend/src/domain/`)**: Zero dependency on React, DOM, LocalStorage, HTTP, or AI SDKs. All financial formulas (`BR01`–`BR25`) live exclusively here and use scaled fixed-point arithmetic (`domain/math.ts`) to prevent floating-point drift.
- **Frontend ↔ Backend isolation**: Neither workspace imports internal source files from the other. Integration happens strictly across typed HTTP contracts (`/api/*`) validated by Zod on both sides.
- **No secrets in browser**: `GEMINI_API_KEY`, `SUPABASE_SECRET_KEY`, `VAPID_PRIVATE_KEY`, `CRON_SECRET`, and `DEMO_SESSION_SECRET` exist solely in `backend/.env` (ignored by Git) and are never exposed in `VITE_*` variables, client bundles, responses, or logs.
- **Configurable API Origin (`VITE_API_BASE_URL`)**: Local dev uses Vite proxy (`""` → same-origin `/api/*`), single-host production uses `SERVE_FRONTEND=true`, and split production deployment sets `VITE_API_BASE_URL=https://<backend-host>` with strict non-wildcard `CORS_ALLOWED_ORIGINS`.

## 3. Cloud Dual-Mode & Security Architecture (Phase 3 → 3.1)

```mermaid
flowchart LR
  User["MSME Owner / Visitor Browser (PWA)"] --> SW["Service Worker (Public Shell Only + Web Push)"]
  User --> UI["React SPA (Lazy Routes & Charts)"]
  UI --> Auth["AuthProvider (Google Sign-In Only)"]
  UI --> Provider["AppProvider (Mode & Epoch Isolation)"]
  Provider -->|Usaha Saya| CloudRepo["SupabaseBusinessRepository (JWT + FORCE RLS)"]
  Provider -->|Mode Demo| DemoRepo["LocalStorageAppRepository (Putra & Bu Rani Only)"]
  CloudRepo --> SB["Supabase PostgreSQL (26 Tables, FORCE RLS, Atomic RPCs)"]
  UI --> ApiClient["Typed /api/* Client (VITE_API_BASE_URL + Zod)"]
  ApiClient --> Express["Express Backend (Helmet + Compression + CORS Allowlist)"]
  Express --> Market["FoodPriceAdapter (Shared PIHPS Cache)"]
  Express --> AI["AI Privacy Gate + Demo HMAC Session + Atomic Quota + GeminiAdapter"]
  Express --> Notif["/api/notifications/* (Auth + Ownership + Anti-SSRF Push)"]
  Cron["External Scheduler (GitHub Actions / Cron)"] -->|X-Cron-Secret| Worker["POST /api/cron/price-alerts (Deterministic Risk Worker)"]
  Worker --> Market
  Worker --> SB
  Worker -->|VAPID Web Push| PushSvc["FCM / Mozilla / Apple / WNS Push Services"]
  PushSvc --> SW
```

## 4. Phase 3.1 Architectural Additions

### A. Security-Isolated Installable PWA
- **Manifest & Icons**: `frontend/public/manifest.webmanifest` (`display: standalone`, `MarginGuard` branding) paired with `192×192`, `512×512`, `maskable 512×512`, and `apple-touch-icon-180` icons.
- **Strict Cache Isolation (`frontend/public/sw.js`)**: Precaches only public shell files (`/offline.html`, `/manifest.webmanifest`, `/favicon.png`, `/marginguard-logo.png`) and caches only same-origin static `/assets/*` and `/icons/*`. Requests to `/api/*`, `/auth/*`, OAuth query params (`code`, `access_token`), `Authorization` headers, non-GET mutations, cross-origin URLs (Supabase/Google/PIHPS), or responses with `no-store`/`private`/`Set-Cookie` bypass the Service Worker completely.
- **Logout Hygiene**: Signing out via `AuthProvider.signOut()` unsubscribes active browser push subscriptions (`DELETE /api/notifications/subscriptions`) and dispatches `CLEAR_RUNTIME_CACHES` to the Service Worker so shared devices never retain cached UI assets or visible notifications from a previous account.
- **Safe Updates**: Service Worker does not auto-reload unpredictably; a non-intrusive update banner lets the user explicitly click **Perbarui Sekarang** (`SKIP_WAITING`).

### B. Smart Web Push & Scheduled Monitoring Architecture
- **Subscription & Preferences (`/api/notifications/*`)**: Strictly authenticated via Supabase JWT + business ownership check (`403 FORBIDDEN_BUSINESS_ACCESS` on IDOR). `POST /api/notifications/subscriptions` validates endpoints via a strict HTTPS allowlist (`fcm.googleapis.com`, `updates.push.services.mozilla.com`, `web.push.apple.com`, `*.notify.windows.com`, `*.push.samsungosp.com`) blocking private IPs, localhost, HTTP, credentials, and untrusted hosts (anti-SSRF). Re-registering an endpoint under User B automatically deactivates User A's subscription on that endpoint.
- **Scheduled Price Alert Worker (`POST /api/cron/price-alerts`)**: Protected fail-closed by `CRON_SECRET` (timing-safe comparison; returns `503` if unconfigured, `401` if invalid, `409` if already running). Fetches PIHPS market prices **once per unique `(regionKey, commodityId)` pair** across all monitored businesses, runs deterministic HPP & margin projection without mutating actual prices/HPP and without invoking AI, enforces dedup (`dedup_key`) and per-business cooldown (`cooldown_until`), sanitizes lock-screen push payloads (`sanitizeLockScreenPushPayload` strips any currency `Rp`, emails, or JWTs and constrains click URLs to `/app*`), and automatically deactivates expired `404`/`410` subscriptions.
- **Mode Demo Isolation**: Mode Demo never queries or writes to Supabase push tables and never sends real-business device pushes; Settings offers only a clearly labeled in-app **`Simulasi`** notification button connected to `NotificationBellCenter`.

### C. Hardened AI Mode Demo Session & Quota Architecture
- **Server-Signed Demo Identity (`backend/src/services/demoSession.ts`)**: Issues HMAC-SHA256 signed `HttpOnly` cookie `mg_demo_sid` + `X-MG-Demo-Session` header, surviving page refresh and Demo Putra ↔ Bu Rani switches.
- **Layered Abuse Protection**:
  1. Per-session RPM (`AI_DEMO_RATE_LIMIT_RPM=2`) + shared-network IP RPM layer (`6 RPM`).
  2. Per-session daily quota (`AI_DEMO_DAILY_SESSION_QUOTA=5`, reset `00.00 WIB` / `Asia/Jakarta`) with atomic concurrency-safe reservation (`used + pending < limit`), backed by PostgreSQL RPC `reserve_ai_demo_quota` when migration `0005` is applied + cookieless IP guard preventing raw curl bypass.
  3. Global Mode Demo daily ceiling (`AI_DEMO_GLOBAL_RPD=50`) capping total provider usage across all visitors/incognito sessions.
  4. Strict separation from authenticated account quota (`AI_DAILY_USER_QUOTA=20` WIB).
  5. Visitor PII blocking (`email`, `phone`, `NIK`) under `mode: 'demo'` and server-authored canonical synthetic profile metadata.

### D. Production Deployment Topology
- **Frontend**: Static Vite build deployed on **Vercel** (`frontend/vercel.json`) with automatic Brotli/Gzip CDN compression, immutable `/assets/*` caching, `no-cache` for `/sw.js` & `/index.html`, and SPA route fallback.
- **Backend**: Express + TypeScript container deployed on **Render** (`render.yaml` / `backend/Dockerfile`) or equivalent Node server supporting persistent HTTP connections, `compression` gzip middleware, `VAPID_*` keys, and `POST /api/cron/price-alerts`.
- **Database & Auth**: **Supabase Cloud** PostgreSQL (`ap-southeast-1`) + Google OAuth provider.
- **Cron Trigger**: External scheduler (e.g., GitHub Actions scheduled workflow or `cron-job.org`) invoking `POST https://<backend>/api/cron/price-alerts` with `X-Cron-Secret` header every 6 hours, avoiding reliance on always-on free-tier background loops.
