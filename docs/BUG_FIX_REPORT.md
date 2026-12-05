# MarginGuard 2.0 — Bug Fix & Regression Report

**Tanggal:** 5 Desember 2026  
**Scope:** Stabilisasi pra-PHASE 2 (Security, Functional Audit, Business Logic, AI Placeholder, Automated Testing)

## 1. Ringkasan Klasifikasi Bug

| Severity | Ditemukan | Diperbaiki | Sisa Aktif |
|---|---:|---:|---:|
| **Critical** | 1 | 1 | 0 |
| **High** | 5 | 5 | 0 |
| **Medium** | 11 | 11 | 0 |
| **Low** | 5 | 5 | 0 |
| **Total** | **22** | **22** | **0** |

---

## 2. Daftar Lengkap Bug, Root Cause, Perbaikan & Regresi

### Critical

#### BUG-01 — Dev Dependency RCE Gadget (`tinypool <= 2.1.1` via `vitest@3.x`)
- **Severity**: Critical (dev/test runner chain; muncul di `npm audit`)
- **Root Cause**: `vitest@3.0.9` / `3.2.7` menarik `tinypool <= 2.1.1` (`GHSA-5gmw-xhrv-c9v3`, `GHSA-85c8-ppgw-ccpr`) serta `@vitest/mocker`, `glob`, `minimatch` rentan.
- **Perbaikan**: Upgrade terkontrol `vitest` dan `@vitest/coverage-v8` ke `^5.1.2` (kompatibel penuh dengan `vite@6.4.6`), penambahan [backend/vitest.config.ts](file:///c:/Users/Hype%20AMD/MARGINGUARD/backend/vitest.config.ts) untuk mengecualikan `dist/`, serta penyesuaian [frontend/src/tests/setup.ts](file:///c:/Users/Hype%20AMD/MARGINGUARD/frontend/src/tests/setup.ts) untuk resolusi matcher Vitest v5 dalam npm workspaces.
- **Verifikasi Regresi**: `npm audit` → **0 vulnerabilities**; 11 backend tests + 24 frontend tests lulus.

---

### High

#### BUG-02 — High Vulnerability pada `zod < 4.6.6` (`GHSA-mrhx-c7xc-m3w5`)
- **Severity**: High (runtime dependency di backend & frontend)
- **Root Cause**: `zod@3.24.2` memiliki potensi memory exhaustion saat memvalidasi koleksi besar.
- **Perbaikan**: Upgrade `zod` ke `^4.6.7` di [backend/package.json](file:///c:/Users/Hype%20AMD/MARGINGUARD/backend/package.json) dan [frontend/package.json](file:///c:/Users/Hype%20AMD/MARGINGUARD/frontend/package.json) (serta `react-hook-form` ke `^7.55.0` agar peerDependencies `@hookform/resolvers` konsisten), verifikasi seluruh skema Zod v4.
- **Verifikasi Regresi**: `npm audit` → **0 vulnerabilities**, `npm run typecheck`, `npm run test`, `npm run build`, dan live backend smoke test lulus.

#### BUG-03 — `alerts` & `scenarios` pada `PersistedAppStateSchema` Masih Memakai `z.any()`
- **Severity**: High (Data Integrity / Crash Risk)
- **Root Cause**: Pada [frontend/src/domain/schemas.ts](file:///c:/Users/Hype%20AMD/MARGINGUARD/frontend/src/domain/schemas.ts), field `alerts` dan `scenarios` awalnya memakai `z.array(z.any())`, sehingga data alert/skenario yang korup di LocalStorage lolos validasi saat `load()` dan berisiko membuat halaman Risk Radar atau Simulator crash.
- **Perbaikan**: Menambahkan skema Zod ketat lengkap: `AlertSourceSnapshotSchema`, `ProductImpactSnapshotSchema`, `AlertSchema`, `ScenarioBaselineSnapshotSchema`, `ScenarioCandidateInputSchema`, `ScenarioResultSnapshotSchema`, dan `ScenarioSchema`.
- **Verifikasi Regresi**: Ditambahkan unit test `BUG-02` di [repository-and-isolation.test.tsx](file:///c:/Users/Hype%20AMD/MARGINGUARD/frontend/src/tests/repository-and-isolation.test.tsx) yang memverifikasi object alert rusak dikarantina dengan aman saat `load()`.

#### BUG-04 — Simulasi Lonjakan Harga Demo Tidak Idempoten Bila Dijalankan Dua Kali di Hari yang Sama
- **Severity**: High (Data Integrity / Demo Math Drift)
- **Root Cause**: `simulateDemoMarketShockState` di [frontend/src/repositories/useCases.ts](file:///c:/Users/Hype%20AMD/MARGINGUARD/frontend/src/repositories/useCases.ts) mengambil elemen terakhir `demoObservations` tanpa mengecualikan tanggal `today`. Klik kedua `+20%` di hari yang sama menghitung `48.000 × 1,2 = 57.600` (menimpa observasi hari ini dengan lonjakan +44%).
- **Perbaikan**: Memilih observasi terbaru yang ketat sebelum hari ini (`o.observedDate < today`) sebagai harga referensi dasar simulasi, sehingga eksekusi berulang di hari yang sama selalu menghasilkan tepat `Rp48.000` (100% idempoten).
- **Verifikasi Regresi**: Ditambahkan test regresi `BUG-12` di [repository-and-isolation.test.tsx](file:///c:/Users/Hype%20AMD/MARGINGUARD/frontend/src/tests/repository-and-isolation.test.tsx).

#### BUG-05 — AI Analyst Belum Memiliki Guard Eksplisit Mode Placeholder Tertunda
- **Severity**: High (Scope & Policy Compliance)
- **Root Cause**: Adapter AI sebelumnya dapat mencoba panggilan eksternal bila env berubah dan label UI hanya menyatakan "Gemini tidak tersedia", bukan status penundaan/placeholder sementara.
- **Perbaikan**: Menambahkan `AI_PROVIDER_MODE=placeholder` default di [env.ts](file:///c:/Users/Hype%20AMD/MARGINGUARD/backend/src/config/env.ts), [.env.example](file:///c:/Users/Hype%20AMD/MARGINGUARD/backend/.env.example), dan [geminiAdapter.ts](file:///c:/Users/Hype%20AMD/MARGINGUARD/backend/src/adapters/geminiAdapter.ts) yang menjamin **0 request eksternal**, mengembalikan status `deferred_placeholder` pada `/api/ai/health`, serta memperjelas badge & banner placeholder pada [AiAnalystPage.tsx](file:///c:/Users/Hype%20AMD/MARGINGUARD/frontend/src/pages/AiAnalystPage.tsx), [AiExplainDrawer.tsx](file:///c:/Users/Hype%20AMD/MARGINGUARD/frontend/src/components/AiExplainDrawer.tsx), dan [SettingsPage.tsx](file:///c:/Users/Hype%20AMD/MARGINGUARD/frontend/src/pages/SettingsPage.tsx).
- **Verifikasi Regresi**: Unit test [ai.test.ts](file:///c:/Users/Hype%20AMD/MARGINGUARD/backend/src/tests/ai.test.ts) memverifikasi `fetchSpy` tidak pernah dipanggil pada mode `placeholder`, ditambah verifikasi E2E pada `/app/asisten`.

---

### Medium

#### BUG-06 — Halaman Pengaturan Tidak Mendukung Pemilihan Kota/Kabupaten (F01.3)
- **Severity**: Medium
- **Root Cause**: [SettingsPage.tsx](file:///c:/Users/Hype%20AMD/MARGINGUARD/frontend/src/pages/SettingsPage.tsx) hanya memuat dropdown provinsi, tidak memuat daftar kota/kabupaten seperti [OnboardingPage.tsx](file:///c:/Users/Hype%20AMD/MARGINGUARD/frontend/src/pages/OnboardingPage.tsx).
- **Perbaikan**: Menambahkan pemilih Provinsi + Kota/Kabupaten opsional dari `/api/market/regions?level=city&province=...` dengan opsi eksplisit tingkat provinsi bila kota tidak tersedia.

#### BUG-07 — Perubahan Satuan di Form Tambah Bahan Tidak Otomatis Menurunkan Mode `Direct` Bila Dimensi Berbeda
- **Severity**: Medium
- **Root Cause**: Di [IngredientsPage.tsx](file:///c:/Users/Hype%20AMD/MARGINGUARD/frontend/src/pages/IngredientsPage.tsx), mengubah satuan `kg` → `l` setelah memilih komoditas `kg` membuat radio `direct` ter-disable tetapi state `mappingType` tetap `'direct'`.
- **Perbaikan**: Handler `onChange` satuan kini otomatis menurunkan `mappingType` ke `'proxy'` dan mereset `mappingConfirmed` bila dimensi satuan berubah menjadi tidak sepadan.

#### BUG-08 — Modal Edit Mapping Bahan Kurang Proteksi Dimensi & Inline Error
- **Severity**: Medium
- **Root Cause**: Modal Edit Mapping di [IngredientsPage.tsx](file:///c:/Users/Hype%20AMD/MARGINGUARD/frontend/src/pages/IngredientsPage.tsx) belum mendisable radio `Direct Match` untuk dimensi tidak cocok dan belum menampilkan error inline bila konfirmasi belum dicentang.
- **Perbaikan**: Menambahkan pengecekan `areUnitsCompatible(editMapIng.baseUnit, editExtUnit)`, catatan BR02, dan `InlineAlert` validasi di dalam modal.

#### BUG-09 — Resep Memungkinkan Bahan Duplikat pada Dua Baris Berbeda
- **Severity**: Medium
- **Root Cause**: `saveProductWithRecipeState` dan editor resep di [ProductsPage.tsx](file:///c:/Users/Hype%20AMD/MARGINGUARD/frontend/src/pages/ProductsPage.tsx) tidak memblokir duplikasi `ingredientId` dalam satu resep.
- **Perbaikan**: Menambahkan penolakan duplikat `ingredientId` di [useCases.ts](file:///c:/Users/Hype%20AMD/MARGINGUARD/frontend/src/repositories/useCases.ts) dan validasi inline di [ProductsPage.tsx](file:///c:/Users/Hype%20AMD/MARGINGUARD/frontend/src/pages/ProductsPage.tsx).
- **Verifikasi Regresi**: Unit test `BUG-09` di [repository-and-isolation.test.tsx](file:///c:/Users/Hype%20AMD/MARGINGUARD/frontend/src/tests/repository-and-isolation.test.tsx).

#### BUG-10 — Coverage Pasar Tidak Bernilai 0% Bila Profil Tanpa Wilayah Referensi
- **Severity**: Medium
- **Root Cause**: [ProductsPage.tsx](file:///c:/Users/Hype%20AMD/MARGINGUARD/frontend/src/pages/ProductsPage.tsx) mengirim `availableCommodityIds: undefined` saat observasi kosong, sehingga profil tanpa wilayah referensi tetap menghitung bahan direct-mapped sebagai terpantau.
- **Perbaikan**: Mengirim `new Set<string>()` ketika `activeBusiness.referenceRegion === null` sehingga coverage jujur bernilai `0%`.

#### BUG-11 — Validasi Inline Modal Koreksi & Catat Penjualan Belum Lengkap
- **Severity**: Medium
- **Root Cause**: Modal Catat Penjualan belum memvalidasi inline `sellPrice <= 0` / `manualHpp < 0`, dan modal Koreksi Penjualan di [FinancialsPage.tsx](file:///c:/Users/Hype%20AMD/MARGINGUARD/frontend/src/pages/FinancialsPage.tsx) tidak menampilkan `InlineAlert` validasi saat alasan koreksi kosong atau angka tidak valid.
- **Perbaikan**: Menambahkan validasi inline lengkap pada kedua modal.

#### BUG-12 — Mengunci Ulang Baseline Simulator Belum Meminta Konfirmasi (F08.2)
- **Severity**: Medium
- **Root Cause**: Klik "Kunci Ulang Baseline" di [SimulatorPage.tsx](file:///c:/Users/Hype%20AMD/MARGINGUARD/frontend/src/pages/SimulatorPage.tsx) langsung menimpa snapshot baseline & mereset draft kandidat.
- **Perbaikan**: Menambahkan modal konfirmasi (`confirm-relock-baseline-btn`) sebelum mengganti baseline terkunci, serta memperluas slider stres harga bahan (±30%) agar mendukung multi-bahan pada resep.
- **Verifikasi Regresi**: Diverifikasi langsung di Playwright E2E ([marginguard.spec.ts](file:///c:/Users/Hype%20AMD/MARGINGUARD/e2e/marginguard.spec.ts)).

---

### Low

#### BUG-13 — Penulisan Rumus `BR15`, `BR09`, `BR17`, `BR18` di `docs/BUSINESS_RULES.md` Kurang Presisi
- **Severity**: Low (Dokumentasi)
- **Root Cause**: `BR15` menulis `harga aktual × (1 + perubahan pasar)` tanpa memperjelas pembagian 100 (pecahan $\Delta\% / 100$); `BR09` belum merinci `productionCashPayment`; `BR17` belum mencantumkan `× 100%` dan kasus `N/A`.
- **Perbaikan**: Seluruh rumus di [docs/BUSINESS_RULES.md](file:///c:/Users/Hype%20AMD/MARGINGUARD/docs/BUSINESS_RULES.md) dikoreksi penuh beserta pembuktian aritmetika independen fixture Putra & Bu Rani. Selain itu [riskRadar.ts](file:///c:/Users/Hype%20AMD/MARGINGUARD/frontend/src/domain/riskRadar.ts) diperbaiki memakai pecahan eksak `(current - previous) / previous` agar tidak terjadi pembulatan ganda pada proyeksi harga.

#### BUG-14 — Formatting Persen Redundan di `backend/src/services/aiFallback.ts`
- **Severity**: Low (Code Quality)
- **Root Cause**: Baris 118 memakai `.replace('.', '%').replace('%', ',')` yang tidak perlu.
- **Perbaikan**: Disederhanakan menjadi `.replace('.', ',')` dan diverifikasi di [ai.test.ts](file:///c:/Users/Hype%20AMD/MARGINGUARD/backend/src/tests/ai.test.ts) (`60,00%`).

#### BUG-15 — Label Dropdown `(Demo)` Ganda & Standarisasi Lokasi `docs/PRD.md`
- **Severity**: Low (UI Copy & Struktur Docs)
- **Root Cause**: Dropdown profil di [AppShell.tsx](file:///c:/Users/Hype%20AMD/MARGINGUARD/frontend/src/app/AppShell.tsx) sempat menampilkan `(Demo) (Demo)` dan file PRD sebelumnya berada di `DOCS/PRD_MarginGuard_2.0_MASTER .md`.
- **Perbaikan**: Label dropdown dirapikan dan PRD dipindahkan persis byte-for-byte ke [docs/PRD.md](file:///c:/Users/Hype%20AMD/MARGINGUARD/docs/PRD.md) (SHA-256 terverifikasi identik: `24EAF5CFDEE718D5BFD032191452A70788008095978AF052A344A49372BEF328`).

---

### Bug Ditemukan & Diperbaiki Selama Final AI Integration (Phase 1 Completion)

#### BUG-16 (`BUG-AI-01`) — Guard Null Ketat pada `aiFactValidator.ts` & Deklarasi Ganda `runAiAnalysis` pada `AppProvider.tsx`
- **Severity**: Medium (TypeScript strict build & grounding precision)
- **Root Cause**: Field opsional `ing.marketReferencePriceRp` bisa bernilai `undefined` di bawah `strictNullChecks`, dan `AppContextValue` memiliki deklarasi ganda `runAiAnalysis`. Selain itu subtotal deterministik skenario (`sellingPrice * dailyVolume`, `hpp * dailyVolume`, `delta * 30`) perlu terdaftar eksplisit pada trusted Rupiah pool agar kalkulasi derivasi sah tidak memicu false-positive rejection.
- **Perbaikan**: Menambahkan `typeof ... === 'number'` guard + subtotal deterministik skenario di [aiFactValidator.ts](file:///c:/Users/Hype%20AMD/MARGINGUARD/backend/src/services/aiFactValidator.ts) dan menghapus deklarasi ganda di [AppProvider.tsx](file:///c:/Users/Hype%20AMD/MARGINGUARD/frontend/src/app/AppProvider.tsx).
- **Verifikasi Regresi**: `npm run typecheck` lulus 0 error; 6/6 live AI smoke tests lolos validasi grounding tanpa false-positive.

#### BUG-17 (`BUG-AI-02`) — Lazy Supertest Dispatch pada Uji Concurrency Limit AI (`backend/src/tests/ai.test.ts`)
- **Severity**: Medium (Automated test reliability)
- **Root Cause**: Request Supertest pertama tidak mulai dikirim sebelum `.then()` / `await`, sehingga request kedua menggantung di `slowFetch` dan memicu timeout 5 detik.
- **Perbaikan**: Mengubah pengiriman request pertama menjadi eager `.then()` dengan deterministik barrier `enteredFirst` sebelum mengirim request kedua di [ai.test.ts](file:///c:/Users/Hype%20AMD/MARGINGUARD/backend/src/tests/ai.test.ts).
- **Verifikasi Regresi**: Uji `CONCURRENCY_LIMIT_EXCEEDED (429)` lulus konsisten dalam ~300 ms.

#### BUG-18 (`BUG-AI-03`) — Navigasi Hard Reload vs In-App Profile Switching pada E2E Isolasi Chat AI
- **Severity**: Medium (E2E test design & verifikasi in-flight isolation)
- **Root Cause**: Riwayat percakapan AI sengaja disimpan pada memori sesi React (tidak ditulis ke `localStorage`) demi privasi, namun uji E2E awal memakai `page.goto()` (hard reload) saat berpindah profil.
- **Perbaikan**: Menggunakan profile switcher in-app (`#desktop-profile-switcher` & `select[aria-label="Ganti profil usaha"]`) di [e2e/marginguard.spec.ts](file:///c:/Users/Hype%20AMD/MARGINGUARD/e2e/marginguard.spec.ts) serta menambahkan skenario pembatalan permintaan AI in-flight saat berpindah profil.
- **Verifikasi Regresi**: **12/12 Playwright E2E** (6 desktop + 6 mobile) lulus hijau.

---

### Bug Ditemukan & Diperbaiki Selama Final Optimization & QA Pass

#### BUG-19 — Path `SERVE_FRONTEND=true` Salah Naik 3 Direktori (`../../..`) di `backend/src/app.ts`
- **Severity**: High (Production Static Serving / SPA Deep-Link 404)
- **Root Cause**: [backend/src/app.ts](file:///c:/Users/Hype%20AMD/MARGINGUARD/backend/src/app.ts) baris 133 memakai `path.resolve(__dirname, '../../..', 'frontend', 'dist')`, padahal baik `backend/src` maupun `backend/dist` hanya 2 level di bawah root monorepo (`../..`), sehingga `SERVE_FRONTEND=true` gagal menemukan `frontend/dist` dan mengembalikan HTTP `404` pada `/`.
- **Perbaikan**: Diperbaiki ke `path.resolve(__dirname, '../..', 'frontend', 'dist')`, dilengkapi cache immutable `1y` untuk `/assets/*` dan `no-cache` untuk `index.html`.
- **Verifikasi Regresi**: Ditambahkan unit test di [ai.test.ts](file:///c:/Users/Hype%20AMD/MARGINGUARD/backend/src/tests/ai.test.ts) dan diverifikasi live (`GET /` → `200`, `GET /app/asisten` → `200`).

#### BUG-20 — Halaman `/onboarding` Tidak Memiliki Landmark `<main>` (Lighthouse Accessibility)
- **Severity**: Medium (Accessibility)
- **Root Cause**: Container akar [OnboardingPage.tsx](file:///c:/Users/Hype%20AMD/MARGINGUARD/frontend/src/pages/OnboardingPage.tsx) menggunakan `<div>` alih-alih `<main>`, memicu kegagalan audit `landmark-one-main` (skor Accessibility 97).
- **Perbaikan**: Mengganti wrapper akar menjadi `<main>`.
- **Verifikasi Regresi**: Lighthouse Accessibility `/onboarding` naik dari `97` → **`100`**.

#### BUG-21 — 404 `/favicon.ico` & Ketiadaan `robots.txt` (Console Error & SEO)
- **Severity**: Low (Best Practices & SEO)
- **Root Cause**: Tidak ada icon di `frontend/index.html` maupun `frontend/public/robots.txt`, menimbulkan error console `404 /favicon.ico` (Best Practices 96) dan kegagalan audit `robots-txt` (SEO 91).
- **Perbaikan**: Menambahkan [favicon.svg](file:///c:/Users/Hype%20AMD/MARGINGUARD/frontend/public/favicon.svg) + link icon di [index.html](file:///c:/Users/Hype%20AMD/MARGINGUARD/frontend/index.html) serta [robots.txt](file:///c:/Users/Hype%20AMD/MARGINGUARD/frontend/public/robots.txt).
- **Verifikasi Regresi**: Lighthouse Landing Desktop & Mobile Best Practices **`100`**, SEO **`100`**.

#### BUG-22 — Dependency Tidak Terpakai, Timer Cleanup Unmount & Missing `onRetry` di Risk Radar AI
- **Severity**: Low (Code Hygiene & UX Resilience)
- **Root Cause**: `react-hook-form` dan `@hookform/resolvers` terdaftar di `frontend/package.json` dengan 0 referensi; timer toast di `AppProvider` tidak dibersihkan saat unmount; `AiAnalysisResultView` di `RiskRadarPage` belum meneruskan prop `onRetry`.
- **Perbaikan**: Menghapus kedua dependency tidak terpakai, menambahkan cleanup `AbortController` & `toastTimersRef` pada unmount di [AppProvider.tsx](file:///c:/Users/Hype%20AMD/MARGINGUARD/frontend/src/app/AppProvider.tsx), dan menambahkan `onRetry` + `onCancel` pada [RiskRadarPage.tsx](file:///c:/Users/Hype%20AMD/MARGINGUARD/frontend/src/pages/RiskRadarPage.tsx).
