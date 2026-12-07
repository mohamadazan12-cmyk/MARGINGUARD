# MarginGuard

**Know your costs. Protect your profits.**

AI-Powered Profit Protection & Business Decision Intelligence for Indonesian Culinary MSMEs — developed by **Team MUDAY** (Economy & Digital Empowerment / UMKM, SDG 8).

> MarginGuard bukan POS atau aplikasi pembukuan generik. Aplikasi ini menghubungkan catatan harga beli bahan aktual, sinyal referensi harga pangan, kalkulasi HPP deterministik, pemisahan laba vs arus kas, simulasi keputusan berbasis baseline terkunci, dan penjelasan bisnis berbasis data.

## Status Saat Ini

- **PHASE 3 — DATABASE, AUTHENTICATION, SECURITY & AI PRIVACY (`branch: phase-3/database-auth-security`)**: **IMPLEMENTASI LOKAL SELESAI & TERVERIFIKASI — MENUNGGU KONFIGURASI SUPABASE CLOUD UNTUK LIVE DB PEN-TEST** (`0 npm vulnerabilities`, `lint` 0 error / 0 warning, `typecheck` & `build` hijau, **89 unit & integration tests** — 27 backend + 62 frontend, **43/43 active Playwright E2E** desktop + mobile + 5 viewport `1440/1280/768/390/360px` + 20 kombinasi tema, `REAL_SECRET_HITS=0`).
- **Arsitektur Dual-Mode Permanen**:
  - **Usaha Saya (Cloud — Supabase PostgreSQL + Supabase Auth + RLS 21 tabel):** 1 usaha aktif per akun, mulai dari kondisi kosong (zero demo leakage), penyimpanan persisten lintas perangkat, 8 RPC atomik, migrasi opsional idempoten dari LocalStorage lama, dan hapus akun permanen terotorisasi (`POST /api/account/delete`).
  - **Mode Demo (Tanpa Login — Isolasi Lokal):** *Mi Ayam Putra* dan *Kedai Es Teh Bu Rani* tetap tersedia bebas login di browser tanpa pernah menyentuh database cloud atau kuota AI akun pengguna.
- **Keamanan & Privasi AI Fail-Closed**: Verifikasi JWT Supabase di backend, proteksi IDOR lintas akun (`HTTP 403`), kuota AI harian per akun (`20/hari` WIB via RPC atomik) terpisah dari kuota Mode Demo (`10/hari`), kebijakan **`AI_DATA_POLICY=demo_only`** default (fail-closed selama Gemini Free Tier), allowlist data minimization + redaksi PII + proteksi prompt injection, serta cache AI terpartisi per akun.
- **Status Kesiapan**: **SIAP UNTUK KONFIGURASI SUPABASE CLOUD & LIVE RLS VERIFICATION SEBELUM CLOSED BETA** *(jangan dinyatakan production-ready publik sebelum langkah 1–14 di [docs/SUPABASE_SETUP_GUIDE.md](file:///c:/Users/Hype%20AMD/MARGINGUARD/docs/SUPABASE_SETUP_GUIDE.md) dan checklist live RLS di [docs/CLOSED_BETA_CHECKLIST.md](file:///c:/Users/Hype%20AMD/MARGINGUARD/docs/CLOSED_BETA_CHECKLIST.md) lulus)* — lihat laporan lengkap [docs/PHASE_3_FINAL_REPORT.md](file:///c:/Users/Hype%20AMD/MARGINGUARD/docs/PHASE_3_FINAL_REPORT.md).

## Prasyarat & Instalasi

- **Node.js** `>= 20` (terverifikasi pada Node `v24.18.0`, npm `12.2.0`)
- **Playwright Chromium** (untuk pengujian E2E)
- **Project Supabase Cloud** *(opsional untuk Mode Demo; wajib untuk Mode Usaha Saya cloud — panduan lengkap di [docs/SUPABASE_SETUP_GUIDE.md](file:///c:/Users/Hype%20AMD/MARGINGUARD/docs/SUPABASE_SETUP_GUIDE.md))*

```powershell
# 1. Instalasi seluruh dependency workspaces (frontend + backend + Playwright)
npm install

# 2. Salin template konfigurasi environment tanpa secret
Copy-Item backend\.env.example backend\.env
Copy-Item frontend\.env.example frontend\.env.local
```

> **Keamanan Kredensial:** Jangan pernah menaruh `SUPABASE_SECRET_KEY` / `service_role` atau `GEMINI_API_KEY` di `frontend/.env.local` (prefix `VITE_*`) atau melakukan commit terhadap file `.env` / `.env.local`.

## Perintah Development & Verifikasi (dari Root)

```powershell
npm run dev           # Frontend (localhost:5173) + Backend (localhost:3001)
npm run dev:frontend  # Hanya frontend
npm run dev:backend   # Hanya backend
npm run lint          # ESLint backend & frontend
npm run typecheck     # TypeScript strict backend & frontend
npm run test          # Vitest backend & frontend
npm run test:e2e      # Playwright E2E (desktop 1440px & mobile 390px)
npm run build         # Production build backend & frontend
npm audit             # Audit keamanan dependency (0 vulnerabilities)
```

## Dokumentasi Proyek

### Phase 3 — Database, Authentication, Security & AI Privacy
- [Phase 3 Final Report](file:///c:/Users/Hype%20AMD/MARGINGUARD/docs/PHASE_3_FINAL_REPORT.md)
- [Phase 3 Implementation Plan](file:///c:/Users/Hype%20AMD/MARGINGUARD/docs/PHASE_3_IMPLEMENTATION_PLAN.md)
- [Supabase Setup Guide (Step-by-Step)](file:///c:/Users/Hype%20AMD/MARGINGUARD/docs/SUPABASE_SETUP_GUIDE.md)
- [Database Schema Documentation (21 Tables)](file:///c:/Users/Hype%20AMD/MARGINGUARD/docs/DATABASE.md)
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
- [AI Integration Report](file:///c:/Users/Hype%20AMD/MARGINGUARD/docs/AI_INTEGRATION_REPORT.md)
- [AI Architecture & Operations Guide](file:///c:/Users/Hype%20AMD/MARGINGUARD/docs/AI_ARCHITECTURE.md)
- [Testing Report](file:///c:/Users/Hype%20AMD/MARGINGUARD/docs/TESTING_REPORT.md)
- [Bug Fix Report](file:///c:/Users/Hype%20AMD/MARGINGUARD/docs/BUG_FIX_REPORT.md)
- [Development Progress](file:///c:/Users/Hype%20AMD/MARGINGUARD/docs/DEVELOPMENT_PROGRESS.md)
- [Phase 2.4 UX, Functional & Privacy Refinement Report](file:///c:/Users/Hype%20AMD/MARGINGUARD/docs/UX_PRIVACY_REFINEMENT_REPORT.md)
- [FigCraft Functional Fix & UX Refinement Report](file:///c:/Users/Hype%20AMD/MARGINGUARD/docs/FIGCRAFT_REFINEMENT_REPORT.md)
- [Performance & Final QA Report](file:///c:/Users/Hype%20AMD/MARGINGUARD/docs/PERFORMANCE_REPORT.md)
- [Manual UAT Test Checklist](file:///c:/Users/Hype%20AMD/MARGINGUARD/docs/MANUAL_TEST_CHECKLIST.md)
- [Audit Report](file:///c:/Users/Hype%20AMD/MARGINGUARD/docs/AUDIT_REPORT.md)
- [UX Handoff](file:///c:/Users/Hype%20AMD/MARGINGUARD/docs/UX_HANDOFF.md)
