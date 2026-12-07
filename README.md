# MarginGuard

**Know your costs. Protect your profits.**

AI-Powered Profit Protection & Business Decision Intelligence for Indonesian Culinary MSMEs — developed by **Team MUDAY** (Economy & Digital Empowerment / UMKM, SDG 8).

> MarginGuard bukan POS atau aplikasi pembukuan generik. Aplikasi ini menghubungkan catatan harga beli bahan aktual, sinyal referensi harga pangan PIHPS Bank Indonesia, kalkulasi HPP deterministik, pemisahan laba vs arus kas, simulasi keputusan berbasis baseline terkunci, notifikasi peringatan harga & margin (Web Push), dan penjelasan bisnis berbasis data.

## Status Saat Ini

- **PHASE 3.1 — PWA, SMART PUSH NOTIFICATION, AI DEMO PROTECTION, PERFORMANCE & DEPLOYMENT PREP (`branch: phase4`)**: **IMPLEMENTASI LOKAL SELESAI & TERVERIFIKASI — MENUNGGU MIGRASI `0005`, KUNCI VAPID/CRON, DAN PERSETUJUAN DEPLOYMENT PENGGUNA**
  - `npm audit` & `npm audit --omit=dev`: **0 vulnerabilities** (`503` paket teraudit)
  - `npm run lint`: **0 error, 0 warning** (backend + frontend)
  - `npm run typecheck`: **0 error** (backend + frontend)
  - `npm run test`: **112/112 unit & integration tests lulus** (**38** backend + **74** frontend)
  - `npm run build`: **0 warning >500 kB** (`index-*.js` turun dari `223,97 kB` → **`175,55 kB`**, logo turun −71,9%)
  - `scripts/smoke-deploy.mjs` (local production build `SERVE_FRONTEND=true`): **5/5 PASS**
  - Bundle secret scan (`33` file `frontend/dist`): **`ACTUAL_LEAKED_SECRETS=0`**
  - Playwright E2E: **39/39 test aktif lulus** (termasuk `P31-E2E-03` PWA, notifikasi simulasi, 6 viewport `360–1440px`, dan 20 kombinasi tema Light/Dark; 6 test legacy unauth `/onboarding` Phase 1 terblokir wajar oleh auth guard saat `.env.local` aktif)
  - Lighthouse v13.7.0 (Lab Production Build): Desktop **`99/100/100/100`** (`/` LCP `743 ms`, `/masuk` LCP `852 ms`), Mobile **`81/100/100/100`** (`/` LCP `3,41 s`, CLS `0`, Transfer `278–336 KB`)
- **Arsitektur Dual-Mode Permanen**:
  - **Usaha Saya (Google Sign-In Only — Supabase PostgreSQL + FORCE RLS 26 tabel):** 1 usaha aktif per akun, mulai dari kondisi kosong (zero demo leakage), penyimpanan persisten lintas perangkat, halaman **Profil Usaha** terdedikasi (`/app/profil-usaha`), migrasi opsional dari LocalStorage lama, hapus akun permanen (`POST /api/account/delete`), dan Smart Web Push Notifications (opt-in eksplisit).
  - **Mode Demo (Tanpa Login — Isolasi Lokal):** *Mi Ayam Putra* dan *Kedai Es Teh Bu Rani* tetap tersedia bebas login tanpa pernah menulis ke Supabase, tidak pernah mengirim push usaha asli (hanya notifikasi in-app berlabel **Simulasi**), dan dilindungi kuota AI demo terpisah.
- **PWA & Smart Web Push Notifications**:
  - Installable PWA (`manifest.webmanifest`, ikon `192×192`, `512×512`, maskable `512×512`, `apple-touch-icon-180`, halaman offline `/offline.html`, Service Worker aman publik-only yang tidak pernah meng-cache token, `/api/*`, `/auth/*`, atau data privat, pembersihan cache saat logout, tombol **Instal MarginGuard** adaptif + panduan Android & iOS).
  - Smart Push backend berbasis `web-push` + VAPID, allowlist anti-SSRF endpoint push, payload layar kunci ramah privasi (nol angka `Rp`/omzet/laba/PII), worker cron deterministik `POST /api/cron/price-alerts` (berbagi cache PIHPS lintas usaha, dedup, cooldown, auto-cleanup langganan expired `404`/`410`), serta **Notification Bell Center** di header.
- **Proteksi AI Mode Demo & Kebijakan Privasi Fail-Closed**:
  - Default fail-closed `AI_DATA_POLICY=demo_only` selama memakai Gemini Free Tier.
  - Mode Demo dilindungi cookie sesi tertandatangani HMAC `HttpOnly` + header `X-MG-Demo-Session` + batas per sesi **`5/hari`** WIB (`AI_DEMO_DAILY_SESSION_QUOTA=5`), rate limit **`2 RPM`** (`AI_DEMO_RATE_LIMIT_RPM=2`), batas global Mode Demo **`50/hari`** (`AI_DEMO_GLOBAL_RPD=50`), reservasi atomik tahan race condition, pemblokiran PII pengunjung, dan isolasi penuh dari kuota akun (**`20/hari`** WIB).

## Prasyarat & Instalasi

- **Node.js** `>= 20` (terverifikasi pada Node `v24.18.0`, npm `12.2.0`)
- **Playwright Chromium** (untuk pengujian E2E)
- **Project Supabase Cloud** *(opsional untuk Mode Demo; wajib untuk Mode Usaha Saya cloud — panduan di [docs/SUPABASE_SETUP_GUIDE.md](file:///c:/Users/Hype%20AMD/MARGINGUARD/docs/SUPABASE_SETUP_GUIDE.md))*

```powershell
# 1. Instalasi seluruh dependency workspaces (frontend + backend + Playwright)
npm install

# 2. Salin template konfigurasi environment tanpa secret
Copy-Item backend\.env.example backend\.env
Copy-Item frontend\.env.example frontend\.env.local

# 3. Generate kunci VAPID Web Push (opsional untuk menguji push perangkat nyata)
npm run generate:vapid --workspace backend
```

> **Keamanan Kredensial:** Jangan pernah menaruh `SUPABASE_SECRET_KEY`, `GEMINI_API_KEY`, `VAPID_PRIVATE_KEY`, `CRON_SECRET`, atau `DEMO_SESSION_SECRET` di `frontend/.env.local` (prefix `VITE_*`) atau melakukan commit terhadap file `.env` / `.env.local`.

## Perintah Development & Verifikasi (dari Root)

```powershell
npm run dev                                  # Frontend (localhost:5173) + Backend (localhost:3001)
npm run dev:frontend                         # Hanya frontend
npm run dev:backend                          # Hanya backend
npm run generate:vapid --workspace backend   # Generate pasangan kunci VAPID Web Push baru
npm run lint                                 # ESLint backend & frontend
npm run typecheck                            # TypeScript strict backend & frontend
npm run test                                 # Vitest backend (38) & frontend (74)
npm run test:e2e                             # Playwright E2E (desktop 1440px & mobile 390px)
npm run build                                # Production build backend & frontend
npm audit                                    # Audit keamanan dependency (0 vulnerabilities)
```

## Dokumentasi Proyek

### Phase 3.1 — PWA, Smart Push Notification, AI Protection, Performance & Deployment
- [Phase 3.1 Final Report](file:///c:/Users/Hype%20AMD/MARGINGUARD/docs/PHASE_3_1_FINAL_REPORT.md)
- [PWA Setup & Security Guide](file:///c:/Users/Hype%20AMD/MARGINGUARD/docs/PWA_SETUP.md)
- [Web Push Notification & Cron Setup](file:///c:/Users/Hype%20AMD/MARGINGUARD/docs/PUSH_NOTIFICATION_SETUP.md)
- [AI Quota & Mode Demo Protection Policy](file:///c:/Users/Hype%20AMD/MARGINGUARD/docs/AI_QUOTA_POLICY.md)
- [Production Security Audit Report](file:///c:/Users/Hype%20AMD/MARGINGUARD/docs/SECURITY_AUDIT_REPORT.md)
- [Performance & Profiling Report](file:///c:/Users/Hype%20AMD/MARGINGUARD/docs/PERFORMANCE_REPORT.md)
- [Deployment Guide (Vercel + Express + Supabase)](file:///c:/Users/Hype%20AMD/MARGINGUARD/docs/DEPLOYMENT_GUIDE.md)
- [Development Roadmap](file:///c:/Users/Hype%20AMD/MARGINGUARD/docs/DEVELOPMENT_ROADMAP.md)

### Phase 3 — Database, Authentication, Security & AI Privacy
- [Phase 3 Final Report](file:///c:/Users/Hype%20AMD/MARGINGUARD/docs/PHASE_3_FINAL_REPORT.md)
- [Supabase Setup Guide (Step-by-Step)](file:///c:/Users/Hype%20AMD/MARGINGUARD/docs/SUPABASE_SETUP_GUIDE.md)
- [Database Schema Documentation (26 Tables, Migrations 0001–0005)](file:///c:/Users/Hype%20AMD/MARGINGUARD/docs/DATABASE.md)
- [Entity Relationship Diagram (ERD)](file:///c:/Users/Hype%20AMD/MARGINGUARD/docs/ERD.md)
- [RLS & Database Security Report](file:///c:/Users/Hype%20AMD/MARGINGUARD/docs/RLS_SECURITY_REPORT.md)
- [AI Privacy & Data Protection Report](file:///c:/Users/Hype%20AMD/MARGINGUARD/docs/AI_PRIVACY_REPORT.md)
- [Legacy LocalStorage Data Migration Report](file:///c:/Users/Hype%20AMD/MARGINGUARD/docs/DATA_MIGRATION_REPORT.md)
- [Backup, Export & Recovery Procedure](file:///c:/Users/Hype%20AMD/MARGINGUARD/docs/BACKUP_AND_RECOVERY.md)
- [Closed Beta Readiness Checklist](file:///c:/Users/Hype%20AMD/MARGINGUARD/docs/CLOSED_BETA_CHECKLIST.md)

### Dokumentasi Inti & Fase Sebelumnya
- [Master PRD](file:///c:/Users/Hype%20AMD/MARGINGUARD/docs/PRD.md)
- [Architecture](file:///c:/Users/Hype%20AMD/MARGINGUARD/docs/ARCHITECTURE.md)
- [Business Rules (BR01–BR25)](file:///c:/Users/Hype%20AMD/MARGINGUARD/docs/BUSINESS_RULES.md)
- [API Contract](file:///c:/Users/Hype%20AMD/MARGINGUARD/docs/API_CONTRACT.md)
- [AI Architecture & Operations Guide](file:///c:/Users/Hype%20AMD/MARGINGUARD/docs/AI_ARCHITECTURE.md)
- [Development Progress](file:///c:/Users/Hype%20AMD/MARGINGUARD/docs/DEVELOPMENT_PROGRESS.md)
- [Manual UAT Test Checklist](file:///c:/Users/Hype%20AMD/MARGINGUARD/docs/MANUAL_TEST_CHECKLIST.md)
