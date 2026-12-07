# MarginGuard 2.0

**Know your costs. Protect your profits.**

AI-Powered Profit Protection & Business Decision Intelligence for Indonesian Culinary MSMEs — developed by **Team MUDAY** for **TECHCOMFEST 2027** (Subtema: Economy & Digital Empowerment / UMKM, SDG 8).

> MarginGuard bukan POS atau aplikasi pembukuan generik. Aplikasi ini menghubungkan catatan harga beli bahan aktual, sinyal referensi harga pangan, kalkulasi HPP deterministik, pemisahan laba vs arus kas, simulasi keputusan berbasis baseline terkunci, dan penjelasan bisnis berbasis data.

## Status Saat Ini

- **PHASE 2.4 — FINAL UX, FUNCTIONAL & PRIVACY REFINEMENT (`branch: fixfitur`)**: **SELESAI & TERVERIFIKASI** (`0 npm vulnerabilities`, `lint` 0 error / 0 warning, `typecheck` & `build` hijau, **74 unit & integration tests** — 20 backend + 54 frontend, **39/39 Playwright E2E** desktop + mobile + 5 viewport `1440/1280/768/390/360px` + 20 kombinasi tema, `DIST_SECRET_HITS=0`, live PIHPS 30d chart terverifikasi, serta proteksi backend `AI_ALLOW_LOCAL_LIVE=false` yang memblokir pengiriman data usaha lokal nyata ke Gemini Free Tier).
- **Penyempurnaan Utama Phase 2.4 (`REV-15`–`REV-22`)**: Quick Guide **Panduan MarginGuard** via ikon buku header tanpa menu sidebar baru, **Kebijakan Privasi** & **Ketentuan Penggunaan AI** yang transparan, penghapusan global search (pencarian lokal tetap utuh), penyederhanaan jargon AI + abstraksi account-based quota siap Phase 3, pengalaman chatbot modern (auto-scroll container + *Lihat Pesan Terbaru* + drawer **Riwayat Chat**), penyederhanaan **Tambah Modal Usaha** & **Ambil Uang untuk Keperluan Pribadi** (BR09 utuh), serta perbaikan root cause grafik **Harga Pangan** & pengerasan seluruh visualisasi.
- **Status Kesiapan**: **READY FOR PHASE 3: DATABASE, AUTHENTICATION & SECURITY** *(belum dinyatakan production-ready publik sebelum autentikasi, RLS, isolasi akun, dan evaluasi layanan AI berbayar Phase 3 selesai)* — lihat [docs/UX_PRIVACY_REFINEMENT_REPORT.md](file:///c:/Users/Hype%20AMD/MARGINGUARD/docs/UX_PRIVACY_REFINEMENT_REPORT.md).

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
- [Phase 2.4 UX, Functional & Privacy Refinement Report](file:///c:/Users/Hype%20AMD/MARGINGUARD/docs/UX_PRIVACY_REFINEMENT_REPORT.md)
- [FigCraft Functional Fix & UX Refinement Report](file:///c:/Users/Hype%20AMD/MARGINGUARD/docs/FIGCRAFT_REFINEMENT_REPORT.md)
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
