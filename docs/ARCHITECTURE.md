# MarginGuard — Architecture Specification

## 1. Monorepo Workspace Layout

MarginGuard uses a single GitHub monorepo managed with **npm workspaces** (`["frontend", "backend"]`) and a single root `package-lock.json`.

```text
MARGINGUARD/
  frontend/                  # React + Vite + TypeScript strict + Tailwind CSS v4 + React Router
    src/
      app/                   # AppProvider (state/repo orchestration), AppShell, Router
      pages/                 # Route screens (zero duplicated financial formulas)
      components/            # Reusable primitives (Card, Button, KpiCard, Modal, AiAnalysisResultView)
      domain/                # Pure deterministic TS engines (units, HPP, finance, riskRadar, simulator, catalogSearch, aiContextBuilder)
      repositories/          # Repository interface, LocalStorageAppRepository, deterministic demo seeds, mutation use-cases
      services/              # Typed HTTP client (/api/*) with runtime Zod validation & AbortSignal
      lib/                   # Indonesian Rupiah/percentage/date formatting utilities
      styles/                # Semantic CSS design tokens (tokens.css) for UI/UX designer handoff
      tests/                 # Vitest + Testing Library unit & integration tests
  backend/                   # Node.js + Express + TypeScript strict
    src/
      config/                # Consistent env loader (backend/.env) with Zod validation
      schemas/               # Upstream & internal DTO Zod schemas
      adapters/              # FoodPriceAdapter (PIHPS aggregator), AiProviderAdapter (OpenAiCompatibleAdapter, GeminiAdapter)
      services/              # BoundedCoalescingCache, aiPrompts, aiFactValidator, deterministic AI rule fallback
      middlewares/           # Helmet, 32 KB payload guard, per-IP + global rate limiter, AI concurrency limiter, sanitized error handler
      routes/                # /api/health, /api/market/*, /api/ai/*
      tests/                 # Vitest + Supertest integration & security tests
    .env.example             # Secret-free server configuration template
  docs/                      # PRD (master source of truth) + team technical docs (incl. AI_INTEGRATION_REPORT.md)
  e2e/                       # Playwright Chromium desktop & mobile E2E tests
  fixtures/                  # Deterministic synthetic fixtures (Putra, Bu Rani, 21-commodity metadata)
  playwright.config.ts       # Dual webServer E2E runner (backend:3001 + frontend:5173)
  package.json               # Root private workspace orchestrator
  package-lock.json          # Single root lockfile
```

## 2. strict Boundaries

- **Domain purity (`frontend/src/domain/`)**: Zero dependency on React, DOM, LocalStorage, HTTP, or Gemini. All financial formulas (`BR01`–`BR25`) live exclusively here and use scaled fixed-point arithmetic (`domain/math.ts`) to prevent floating-point drift.
- **Frontend ↔ Backend isolation**: Neither workspace imports internal source files from the other. Integration happens strictly across typed HTTP contracts (`/api/*`) validated by Zod on both sides.
- **No secrets in browser**: `AI_API_KEY` (and legacy `GEMINI_API_KEY`) exists solely in `backend/.env` (ignored by Git) and is sent server-side via the `Authorization: Bearer` (or `x-goog-api-key`) header — never in URL query parameters, client bundles, `VITE_*` variables, or logs.
- **Vite dev proxy & same-origin production**: During development, Vite (`localhost:5173`) proxies `/api` to Express (`localhost:3001`). Frontend calls relative `/api/...` URLs only. For single-host deployment, Express can serve `frontend/dist` with SPA fallback when `SERVE_FRONTEND=true`.

## 3. Data Flow & Persistence

```mermaid
flowchart LR
  UI["React Pages (UI Only)"] --> Provider["AppProvider (Session Epoch & AbortControl)"]
  Provider --> UseCases["Use Cases (Ownership BR21, Idempotency BR25)"]
  UseCases --> Domain["Pure Domain Engines (BR01–BR25)"]
  UseCases --> Repo["AppStateRepository (LocalStorageAppRepository)"]
  Provider --> ApiClient["Typed /api/* HTTP Client (Zod + AbortSignal)"]
  ApiClient --> Express["Express Backend (:3001)"]
  Express --> Market["FoodPriceAdapter + Stale Cache"]
  Express --> AI["AiProviderAdapter (OpenAI-Compatible) + Fact Validator + Rule Fallback"]
```

- **Storage key**: `marginguard:v2:state` (`schemaVersion: 2`).
- **Atomic writes**: Every mutation computes the next immutable state, validates against `PersistedAppStateSchema`, writes to LocalStorage inside `try/catch`, and only updates React state after persistence succeeds (`StoragePersistenceError` surfaces explicitly on quota failure).
- **Corrupt JSON quarantine**: Invalid/corrupt JSON is copied to `marginguard:v2:quarantine:<timestamp>` before recovering a clean baseline with a visible user notice.
- **Profile isolation**: Switching active profiles increments an epoch counter and aborts all in-flight AI and market requests so stale async responses from Profile A can never render under Profile B.
- **Future Supabase migration**: `AppStateRepository` decouples storage from use-cases and UI so Supabase + Auth + RLS can be introduced post-competition without rewriting domain math or screens.

---

## 4. Phase 3 Cloud Architecture (Database, Auth, RLS & AI Privacy)

Pada Phase 3 (`phase-3/database-auth-security`), MarginGuard memisahkan penyimpanan secara tegas menjadi dua jalur terisolasi:

```mermaid
flowchart LR
  UI["React Pages + Auth Pages"] --> Auth["AuthProvider (Supabase JS SDK)"]
  UI --> Provider["AppProvider (Mode & Epoch Isolation)"]
  Provider --> UseCases["Pure Domain Engines (BR01–BR25)"]
  Provider -->|Mode Usaha Saya| CloudRepo["SupabaseBusinessRepository (JWT + RLS + Atomic RPCs)"]
  Provider -->|Mode Demo| DemoRepo["LocalStorageAppRepository (Demo-Only Local)"]
  CloudRepo --> SB["Supabase PostgreSQL (21 Tables + FORCE RLS)"]
  Provider --> ApiClient["Typed /api/* Client (In-Memory Bearer JWT)"]
  ApiClient --> Express["Express Backend (:3001)"]
  Express --> AuthCheck["Supabase JWT Verify + Ownership & Consent Guard"]
  Express --> Privacy["Fail-Closed AI_DATA_POLICY + Allowlist Minimizer"]
  Express --> Quota["Atomic Account Quota (20/day WIB) + Separate Demo Quota"]
  Express --> Account["/api/account/delete (Re-auth + Admin Cascade)"]
```

- **Mode Usaha Saya:** Autentikasi email/password via Supabase Auth, penyimpanan persisten pada 21 tabel PostgreSQL 3NF ([`supabase/migrations/`](file:///c:/Users/Hype%20AMD/MARGINGUARD/supabase/migrations/0001_initial_schema.sql)) dengan `FORCE ROW LEVEL SECURITY` dan composite ownership FK. Data usaha cloud **tidak pernah** disimpan permanen di browser `LocalStorage`.
- **Mode Demo:** Tetap dapat diakses tanpa login menggunakan `LocalStorageAppRepository` terisolasi (Putra & Bu Rani), tidak pernah menulis ke Supabase, dan memiliki kuota AI demo terpisah (`demo_session`).
- **AI Privacy & Security:** Kunci Gemini & `SUPABASE_SECRET_KEY` hanya ada di `backend/.env`. Kebijakan bawaan `AI_DATA_POLICY=demo_only` (fail-closed) memblokir pengiriman data usaha nyata ke layanan Gemini Free Tier.

