# MarginGuard 2.0

**Know your costs. Protect your profits.**

AI-Powered Profit Protection & Business Decision Intelligence for Indonesian Culinary MSMEs — developed by **Team MUDAY** for **TECHCOMFEST 2027** (Subtema: Economy & Digital Empowerment / UMKM, SDG 8).

> MarginGuard bukan POS atau aplikasi pembukuan generik. Aplikasi ini menghubungkan catatan harga beli bahan aktual, sinyal referensi harga pangan, kalkulasi HPP deterministik, pemisahan laba vs arus kas, simulasi keputusan berbasis baseline terkunci, dan penjelasan bisnis berbasis data.

## Status Saat Ini

- **PHASE 1 FINAL REFINEMENT (Business Logic + UMKM UX + Gemini AI + Full QA)**: **SELESAI & TERVERIFIKASI** (`0 npm vulnerabilities`, `lint`/`typecheck`/`build` hijau, **55 unit & integration tests** — 18 backend + 37 frontend dengan seluruh modul finansial/HPP/Risk/Simulator ≥ 90% branch coverage, **16/16 Playwright E2E** desktop + mobile termasuk Skenario Kompetisi Mi Ayam Putra & Kedai Kopi Nusantara, secret scan 0 hits, serta **Live Food Price API & Live Gemini AI terverifikasi**).
- **MarginGuard AI (`F09` / `T34`)**: Terintegrasi live secara server-side melalui `AiProviderAdapter` + `GeminiAdapter` (`AI_PROVIDER_MODE=gemini`, single `GEMINI_API_KEY` — tanpa rotasi multi-key), dilengkapi context engine minimum (`aiContextBuilder.ts`), validasi faktual & semantik (`aiFactValidator.ts` termasuk perbaikan nominal `Rp1.000`/`Rp27.500` Decision Simulator), pre-router chatbot lokal 0 kuota, cache terisolasi per profil + request deduplication + limiter RPM/RPD terkonfigurasi (`aiCache.ts`), riwayat percakapan opsional, branding bersih **`MarginGuard AI`** (tanpa menampilkan nama model di UI pengguna), serta `Analisis Otomatis Sederhana` fallback yang jujur.
- **PHASE 2 (Desain Visual UI/UX Final)**: **`READY FOR PHASE 2`** — lihat [docs/PHASE_2_READINESS.md](file:///c:/Users/Hype%20AMD/MARGINGUARD/docs/PHASE_2_READINESS.md) dan [docs/UX_HANDOFF.md](file:///c:/Users/Hype%20AMD/MARGINGUARD/docs/UX_HANDOFF.md).

## Prasyarat & Instalasi

- **Node.js** `>= 20` (terverifikasi pada Node `v24.18.0`, npm `12.2.0`)
- **Playwright Chromium** (untuk pengujian E2E)

```powershell
# 1. Instalasi seluruh dependency workspaces (frontend + backend + Playwright)
npm install

# 2. (Opsional) Salin template konfigurasi server tanpa secret
Copy-Item backend\.env.example backend\.env
```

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

- [Master PRD](file:///c:/Users/Hype%20AMD/MARGINGUARD/docs/PRD.md)
- [Phase 1 Final Refinement Report](file:///c:/Users/Hype%20AMD/MARGINGUARD/docs/PHASE_1_FINAL_REFINEMENT.md)
- [AI Architecture & Operations Guide](file:///c:/Users/Hype%20AMD/MARGINGUARD/docs/AI_ARCHITECTURE.md)
- [Phase 1 Final Test Report](file:///c:/Users/Hype%20AMD/MARGINGUARD/docs/PHASE_1_FINAL_TEST_REPORT.md)
- [Phase 2 Readiness Assessment](file:///c:/Users/Hype%20AMD/MARGINGUARD/docs/PHASE_2_READINESS.md)
- [Architecture](file:///c:/Users/Hype%20AMD/MARGINGUARD/docs/ARCHITECTURE.md)
- [Business Rules (BR01–BR25)](file:///c:/Users/Hype%20AMD/MARGINGUARD/docs/BUSINESS_RULES.md)
- [API Contract](file:///c:/Users/Hype%20AMD/MARGINGUARD/docs/API_CONTRACT.md)
- [Audit Report](file:///c:/Users/Hype%20AMD/MARGINGUARD/docs/AUDIT_REPORT.md)
- [Bug Fix Report](file:///c:/Users/Hype%20AMD/MARGINGUARD/docs/BUG_FIX_REPORT.md)
- [AI Integration Report (Phase 1 Completion)](file:///c:/Users/Hype%20AMD/MARGINGUARD/docs/AI_INTEGRATION_REPORT.md)
- [Performance & Final QA Report](file:///c:/Users/Hype%20AMD/MARGINGUARD/docs/PERFORMANCE_REPORT.md)
- [Manual UAT Test Checklist](file:///c:/Users/Hype%20AMD/MARGINGUARD/docs/MANUAL_TEST_CHECKLIST.md)
- [Testing Report (45-Case Traceability Matrix)](file:///c:/Users/Hype%20AMD/MARGINGUARD/docs/TESTING_REPORT.md)
- [Development Progress](file:///c:/Users/Hype%20AMD/MARGINGUARD/docs/DEVELOPMENT_PROGRESS.md)
- [UX Handoff](file:///c:/Users/Hype%20AMD/MARGINGUARD/docs/UX_HANDOFF.md)
