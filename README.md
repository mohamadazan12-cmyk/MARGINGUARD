# MarginGuard 2.0

**Know your costs. Protect your profits.**

AI-Powered Profit Protection & Business Decision Intelligence for Indonesian Culinary MSMEs — developed by **Team MUDAY** for **TECHCOMFEST 2027** (Subtema: Economy & Digital Empowerment / UMKM, SDG 8).

> MarginGuard bukan POS atau aplikasi pembukuan generik. Aplikasi ini menghubungkan catatan harga beli bahan aktual, sinyal referensi harga pangan, kalkulasi HPP deterministik, pemisahan laba vs arus kas, simulasi keputusan berbasis baseline terkunci, dan penjelasan bisnis berbasis data.

## Status Saat Ini

- **PHASE 1 (Core P0 + Stabilization + Live AI Integration + Final Optimization & QA)**: **SELESAI & TERVERIFIKASI** (`0 npm vulnerabilities`, `lint`/`typecheck`/`build` hijau tanpa chunk warning, **49 unit & integration tests** — 15 backend + 34 frontend dengan **93,27% domain branch coverage**, **12/12 Playwright E2E** desktop + mobile, Lighthouse Desktop **100/100/100/100** & Mobile **96/100/100/100**, serta **live AI verified**).
- **AI Business Analyst (`F09` / `T34`)**: Terintegrasi live secara server-side melalui `AiProviderAdapter` + `OpenAiCompatibleAdapter` (`AI_PROVIDER_MODE=openai-compatible`, `AI_MODEL=deepseek-v4.1-flash-1017`), dilengkapi pure context builder (`aiContextBuilder.ts`), validasi fakta bisnis (`aiFactValidator.ts`), consent privasi lokal, serta rule-based fallback transparan saat provider tidak tersedia atau terkena rate limit.
- **PHASE 2 (Desain Visual UI/UX Final)**: Siap diintegrasikan menggunakan panduan [docs/UX_HANDOFF.md](file:///c:/Users/Hype%20AMD/MARGINGUARD/docs/UX_HANDOFF.md).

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
