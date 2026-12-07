# MarginGuard — Bug Fix & Regression Report

**Tanggal:** 5 Desember 2026  
**Scope:** Stabilisasi pra-PHASE 2 (Security, Functional Audit, Business Logic, AI Placeholder, Automated Testing)

## 1. Ringkasan Klasifikasi Bug

| Severity | Ditemukan | Diperbaiki | Sisa Aktif |
|---|---:|---:|---:|
| **Critical** | 1 | 1 | 0 |
| **High** | 11 | 11 | 0 |
| **Medium** | 18 | 18 | 0 |
| **Low** | 7 | 7 | 0 |
| **Total** | **37** | **37** | **0** |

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

---

### Bug Ditemukan & Diperbaiki Selama Phase 1 Final Refinement

#### BUG-23 — Pencarian `"sawi"` Mencocokkan `"Minyak Sawit"`/`"Daging Sapi"` & `"mi telur"` Mencocokkan `"Telur Ayam"`
- **Severity**: High (Business Logic / Data Accuracy)
- **Root Cause**: [catalogSearch.ts](file:///c:/Users/Hype%20AMD/MARGINGUARD/frontend/src/domain/catalogSearch.ts) sebelumnya memakai substring `.includes(q)` + sinonim `"minyak sawit"` + Fuse.js longgar (`threshold: 0.45`), dan tanpa guard kata benda utama (*head-noun*) untuk bahan olahan/non-API (`sawi`, `mi telur`).
- **Perbaikan**: Pencocokan batas kata ketat, `NON_API_INGREDIENT_TOKENS` dengan *head-noun guard*, `VERIFIED_TYPO_ALIASES`, Fuse.js `threshold: 0.24` + Levenshtein-1 awalan identik, serta pemberitahuan jujur di [IngredientsPage.tsx](file:///c:/Users/Hype%20AMD/MARGINGUARD/frontend/src/pages/IngredientsPage.tsx).
- **Verifikasi Regresi**: `units-and-hpp.test.ts` & `e2e/marginguard.spec.ts` (Competition Scenario 1).

#### BUG-24 — Validator AI Menolak Nominal `Rp1.000` yang Valid pada Decision Simulator
- **Severity**: High (AI Reliability / Grounding Contract)
- **Root Cause**: Skenario `Opsi A: Naik Harga (+Rp1.000)` hanya menyimpan `+Rp1.000` di teks label dan tidak mengirim field terstruktur `baselineSellingPriceRp`/`sellingPriceDeltaRp`, sehingga [aiFactValidator.ts](file:///c:/Users/Hype%20AMD/MARGINGUARD/backend/src/services/aiFactValidator.ts) menolaknya sebagai `UNSUPPORTED_NUMERIC_CLAIM` dan memaksa fallback.
- **Perbaikan**: Menambahkan field skenario eksplisit di [aiContextBuilder.ts](file:///c:/Users/Hype%20AMD/MARGINGUARD/frontend/src/domain/aiContextBuilder.ts) & [backend/src/schemas/ai.ts](file:///c:/Users/Hype%20AMD/MARGINGUARD/backend/src/schemas/ai.ts), menghapus loop selisih acak antar metrik, serta menambahkan validasi semantik (`METRIC_LABEL_MISMATCH`, `CONTEXT_MISMATCH`, `PROJECTION_AS_ACTUAL`).
- **Verifikasi Regresi**: `backend/src/tests/ai.test.ts` & Live Gemini Smoke Test (`mode: ai_live`, menyebut `Rp1.000`, `Rp13.000`, `Rp27.500`, `Rp307.500`, `51 porsi`, lulus percobaan 1).

#### BUG-25 — Kegagalan Parsial Sinkronisasi Harga Pasar Ditelan & Tetap Menampilkan Toast Berhasil
- **Severity**: High (Data Honesty / Risk Radar)
- **Root Cause**: Loop sinkronisasi di [AppProvider.tsx](file:///c:/Users/Hype%20AMD/MARGINGUARD/frontend/src/app/AppProvider.tsx) menelan error per komoditas di `catch {}` dan tetap menayangkan pesan berhasil.
- **Perbaikan**: Mencatat `succeededCount`, `failedCommodities[]`, dan `partialFailure` pada `MarketSyncStatus`, menampilkan toast peringatan & banner kegagalan parsial jujur di [RiskRadarPage.tsx](file:///c:/Users/Hype%20AMD/MARGINGUARD/frontend/src/pages/RiskRadarPage.tsx) dan [MarketPage.tsx](file:///c:/Users/Hype%20AMD/MARGINGUARD/frontend/src/pages/MarketPage.tsx).

#### BUG-26 — Tren Kumulatif 7 Hari Terpotong Filter Kesegaran 3 Hari di `riskRadar.ts`
- **Severity**: Medium (Risk Radar Analytics)
- **Root Cause**: Filter kesegaran 3 hari pada `evaluateMarketRiskAlerts` membuang observasi valid berusia 4–7 hari sebelum perhitungan `sevenDayChangePct`.
- **Perbaikan**: Memisahkan `sevenDayHistoryMap` (valid hingga 10 hari) untuk menghitung `sevenDayChangePct` asli (`>= 2` hari) tanpa melonggarkan gate kesegaran 3 hari pada observasi terbaru.
- **Verifikasi Regresi**: `domain-edge-cases.test.ts` (`+22,22%` 7d vs `null` bila hanya 2 hari berurutan).

#### BUG-27 — Hapus Percakapan Satuan Menyisakan Balasan Asisten (`pairId` vs `entry.id`)
- **Severity**: Medium (Privacy / Chat History UX)
- **Root Cause**: `AiAnalystPage.tsx` mengirim `userEntry.id` sedangkan `deleteAiChatPair` hanya memfilter `entry.pairId !== id && entry.id !== id`, sehingga `assistantEntry` tertinggal.
- **Perbaikan**: Resolusi `resolvedPairId` dari entry cocok di [AppProvider.tsx](file:///c:/Users/Hype%20AMD/MARGINGUARD/frontend/src/app/AppProvider.tsx) dan penggunaan `current.pairId ?? current.id` di [AiAnalystPage.tsx](file:///c:/Users/Hype%20AMD/MARGINGUARD/frontend/src/pages/AiAnalystPage.tsx).
- **Verifikasi Regresi**: `e2e/marginguard.spec.ts` (Competition Scenario 1 desktop & mobile).

#### BUG-28 — Nama Model AI Mentah Tampil di UI Pengguna & Prioritas `GEMINI_API_KEY` pada `createAiProviderFromEnv`
- **Severity**: Medium (Branding / Config Integrity)
- **Root Cause**: `AiExplainDrawer.tsx`, `AiAnalystPage.tsx`, dan `SettingsPage.tsx` menampilkan nama model mentah (`gemini-3.5-flash-lite`/`deepseek-...`); `app.ts` memprioritaskan `AI_API_KEY` sebelum `GEMINI_API_KEY` pada mode `gemini`.
- **Perbaikan**: Menyeragamkan branding ke `"Analisis MarginGuard AI"` / `"Analisis Otomatis Sederhana"` tanpa nama model/provider di UI pengguna, serta memprioritaskan `env.GEMINI_API_KEY || env.AI_API_KEY` di [backend/src/app.ts](file:///c:/Users/Hype%20AMD/MARGINGUARD/backend/src/app.ts).

#### BUG-29 — Pemanggilan Hook `useMemo` Setelah Early Return di `AiAnalystPage.tsx`
- **Severity**: Medium (React Rules of Hooks)
- **Root Cause**: `conversationPairs` dideklarasikan setelah `if (!activeBusiness) return null;`.
- **Perbaikan**: Dipindahkan ke atas early return; `npm run lint` lulus 0 error 0 warning.

---

### Bug Ditemukan & Diperbaiki Selama Final Real-Browser UAT (Pra-Feature Freeze)

#### BUG-30 — `activeDataFingerprint` Melebihi Batas `max(128)` Skema Backend Menyebabkan HTTP 400 pada Live AI
- **Severity**: High (Live AI Integration Blocker — lolos mock test karena mock memakai `'fp-1'`)
- **Root Cause**: `AppProvider.tsx` menggabungkan 5 timestamp ISO penuh + 12 field angka (`~161` karakter) ke `activeDataFingerprint`, melebihi batas `max(128)` pada `backend/src/schemas/ai.ts`.
- **Perbaikan**: Mengubah `activeDataFingerprint` menjadi hash deterministik 64-bit ringkas (`fp-<16hex>-<sales>-<alerts>`, ≤ 36 karakter) di [AppProvider.tsx](file:///c:/Users/Hype%20AMD/MARGINGUARD/frontend/src/app/AppProvider.tsx), menaikkan batas backend ke `max(256)` di [backend/src/schemas/ai.ts](file:///c:/Users/Hype%20AMD/MARGINGUARD/backend/src/schemas/ai.ts), serta menambahkan pemotongan aman pada `assumptions`/`dataWarnings` di [aiContextBuilder.ts](file:///c:/Users/Hype%20AMD/MARGINGUARD/frontend/src/domain/aiContextBuilder.ts).
- **Verifikasi Regresi**: Regression tests ditambahkan di [backend/src/tests/ai.test.ts](file:///c:/Users/Hype%20AMD/MARGINGUARD/backend/src/tests/ai.test.ts) & [frontend/src/tests/repository-and-isolation.test.tsx](file:///c:/Users/Hype%20AMD/MARGINGUARD/frontend/src/tests/repository-and-isolation.test.tsx); 4/4 integrasi live Gemini AI + 6 pertanyaan chatbot live lulus 100% di browser nyata (`51/51` UAT PASS).

#### BUG-31 — Input Modal Koreksi Penjualan Belum Memasangkan `id` dan `htmlFor`
- **Severity**: Low (Accessibility)
- **Root Cause**: Empat field (`Qty`, `Harga Jual`, `HPP Snapshot`, `Alasan Koreksi`) pada modal koreksi penjualan di [FinancialsPage.tsx](file:///c:/Users/Hype%20AMD/MARGINGUARD/frontend/src/pages/FinancialsPage.tsx) tidak memiliki pasangan `id`/`htmlFor`.
- **Perbaikan**: Menambahkan `id` (`corr-qty`, `corr-sell`, `corr-hpp`, `corr-reason`) dan `htmlFor` yang sesuai.

---

### Bug Ditemukan & Diperbaiki Selama Phase 2.4 (`REV-15`–`REV-22`, 7 Desember 2026)

#### BUG-32 (`REV-22`) — Grafik Harga Pangan Terkunci pada 2 Titik Demo & Tidak Bereaksi Saat Filter `7/30/90 Hari` Diubah
- **Severity**: High (Functional Chart Defect)
- **Root Cause**: [MarketPage.tsx](file:///c:/Users/Hype%20AMD/MARGINGUARD/frontend/src/pages/MarketPage.tsx) menetapkan `isShowingDemoSeries = activeBusiness.mode === 'demo' && demoSeriesForSelected.length > 0`, yang selalu menimpa `liveHistory` PIHPS dengan 2 observasi demo statis; selain itu grid child `lg:col-span-2` tidak memakai `min-w-0`, `<ResponsiveContainer height="100%">` di dalam `<Suspense>` rentan ukuran 0, dan domain sumbu-Y belum berpading.
- **Perbaikan**: Memprioritaskan data PIHPS aktual dengan switcher eksplisit *Data PIHPS Aktual / Simulasi Demo*, menambah `min-w-0`, numeric `height={260}`, sanitasi data & domain Y adaptif di [chartUtils.ts](file:///c:/Users/Hype%20AMD/MARGINGUARD/frontend/src/components/charts/chartUtils.ts) dan seluruh 3 komponen chart.
- **Verifikasi Regresi**: `phase24-ux-privacy.test.tsx`, `e2e/phase24-ux-privacy.spec.ts` (Light/Dark + 7/30/90d + empty state), dan live backend smoke (20 titik PIHPS nyata).

#### BUG-33 (`REV-17`) — Endpoint `/api/ai/analyze` Belum Memblokir Konteks Profil Lokal pada Gemini Free Tier
- **Severity**: High (Privacy Protection)
- **Root Cause**: `POST /api/ai/analyze` sebelumnya meneruskan payload `context.mode === 'local'` ke `GeminiAdapter` saat `AI_ENABLED=true`.
- **Perbaikan**: Menambahkan flag `AI_ALLOW_LOCAL_LIVE=false` default di [env.ts](file:///c:/Users/Hype%20AMD/MARGINGUARD/backend/src/config/env.ts) dan guard server-side di [routes/ai.ts](file:///c:/Users/Hype%20AMD/MARGINGUARD/backend/src/routes/ai.ts) yang langsung mengembalikan analisis otomatis deterministik dengan `upstreamAttempts=0` dan `0` kuota terpotong.
- **Verifikasi Regresi**: `backend/src/tests/ai.test.ts` + live compiled backend verification.

#### BUG-34 (`REV-18`) — Jargon Teknis Backend Bocor pada Tampilan AI & Pengaturan
- **Severity**: Medium (UX Clarity)
- **Root Cause**: String `"Fallback"`, `"perangkat"`, `"pihps_aggregator"`, `"unchecked"`, dan `"AI_ENABLED=false"` muncul pada UI `AiAnalystPage.tsx`, `SettingsPage.tsx`, dan `openAiCompatibleAdapter.ts`.
- **Perbaikan**: Mengganti seluruh label pengguna ke bahasa Indonesia sederhana dan menyiapkan abstraksi `resolveQuotaSubject` untuk kuota berbasis akun Phase 3.

#### BUG-35 (`REV-20`) — Percakapan AI Tidak Memiliki Viewport Bergulir Terisolasi & Multi-Sesi Riwayat Chat
- **Severity**: Medium (Chatbot Usability)
- **Root Cause**: Thread chat dirender langsung di aliran halaman dan hanya memakai satu array flat per profil.
- **Perbaikan**: Menambahkan `AiChatSession[]` multi-sesi terisolasi per profil di [AppProvider.tsx](file:///c:/Users/Hype%20AMD/MARGINGUARD/frontend/src/app/AppProvider.tsx) (tetap in-memory bila toggle simpan nonaktif) serta viewport chat bergulir, smart auto-scroll, tombol *Lihat Pesan Terbaru*, dan modal *Riwayat Chat* di [AiAnalystPage.tsx](file:///c:/Users/Hype%20AMD/MARGINGUARD/frontend/src/pages/AiAnalystPage.tsx).

#### BUG-36 (`REV-22`) — Mock `/api/market/history` pada `e2e/phase2-ui-and-theming.spec.ts` Tidak Valid Terhadap `ObservationDtoSchema`
- **Severity**: Medium (Test Integrity)
- **Root Cause**: Mock memakai `provenance: 'live_fresh'` (seharusnya `'live'`) dan tidak menyertakan field wajib `provider`, `commodityLabel`, `regionName`, `regionLevel`, `marketType`.
- **Perbaikan**: Menyelaraskan mock penuh dengan kontrak `HistoryEnvelopeSchema`.

#### BUG-37 (`REV-15` & `REV-21`) — Istilah `Modal / Prive` Membingungkan UMKM & Pencarian Lokal Keuangan Tidak Mencocokkan Label Bahasa Indonesia
- **Severity**: Low (UMKM UX)
- **Root Cause**: Form & filter `FinancialsPage.tsx` memakai istilah `Modal / Prive` dan hanya mencocokkan string internal `capital`/`draw` pada pencarian lokal.
- **Perbaikan**: Mengubah ke **Tambah Modal Usaha** & **Ambil Uang untuk Keperluan Pribadi** dengan penjelasan & contoh Rp500.000/Rp100.000, pencarian label bahasa Indonesia, serta toast penutupan spesifik tanpa mengubah rumus BR09.

---

### Bug & Temuan QA yang Diperbaiki Selama Phase 3 (Database, Auth, Security & AI Privacy — 7 Desember 2026)

#### BUG-38 (Phase 3.1/3.12) — `@supabase/supabase-js` Masuk ke Main Chunk `index.js` (448 kB)
- **Severity**: Medium (Performance / Bundle Split)
- **Root Cause**: `frontend/vite.config.ts` belum memisahkan `@supabase/*` ke dalam `manualChunks`, sehingga keseluruhan SDK Supabase ikut dimuat dalam chunk utama `index-*.js` (`448,36 kB` / `116,76 kB` gzip).
- **Perbaikan**: Menambahkan rule `if (id.includes('/@supabase/')) return 'supabase'` di [vite.config.ts](file:///c:/Users/Hype%20AMD/MARGINGUARD/frontend/vite.config.ts).
- **Verifikasi Regresi**: Build ulang memisahkan `supabase-*.js` (`232,04 kB` / `60,57 kB` gzip) dan menurunkan main chunk `index-*.js` kembali menjadi **`215,97 kB`** (`56,62 kB` gzip, selisih hanya `+9,10 kB` gzip terhadap baseline Phase 2.4).

#### BUG-39 (Phase 3.3) — `InlineAlert` Tidak Meneruskan Atribut HTML Tambahan (`data-testid` / `aria-*`)
- **Severity**: Low (UI Component / Testability)
- **Root Cause**: Komponen `InlineAlert` pada [ui.tsx](file:///c:/Users/Hype%20AMD/MARGINGUARD/frontend/src/components/ui.tsx) hanya menerima `{ tone, title, children, className }` tanpa `...rest`, sehingga `data-testid="register-error"` dan `data-testid="login-error"` tidak menempel pada DOM.
- **Perbaikan**: Memperluas prop `InlineAlert` dengan `React.HTMLAttributes<HTMLDivElement>` dan meneruskan `...rest` ke elemen wrapper.
- **Verifikasi Regresi**: [phase3-auth-migration-isolation.test.tsx](file:///c:/Users/Hype%20AMD/MARGINGUARD/frontend/src/tests/phase3-auth-migration-isolation.test.tsx) (`6/6` passed).

#### BUG-40 (Phase 3.3) — Komponen Uji Unit Lama Memuat `<AppProvider>` Tanpa `<AuthProvider>`
- **Severity**: Medium (Backward Compatibility / Test Harness)
- **Root Cause**: 8 test suite frontend Phase 1–2 me-render `<AppProvider>` secara terisolasi tanpa membungkusnya dengan `<AuthProvider>`, yang akan melempar error jika `AppProvider` memanggil `useAuth()` ketat.
- **Perbaikan**: Menyediakan hook `useOptionalAuth()` di [AuthProvider.tsx](file:///c:/Users/Hype%20AMD/MARGINGUARD/frontend/src/auth/AuthProvider.tsx) yang mengembalikan fallback unauthenticated aman ketika tidak dibungkus `<AuthProvider>`, sementara route halaman autentikasi tetap menggunakan `useAuth()` ketat.
- **Verifikasi Regresi**: Seluruh **62/62** frontend tests (9/9 test files) lulus tanpa modifikasi paksa pada test Phase 1–2.

#### BUG-41 (Phase 3.8) — `isValidSyntheticDemoBusinessId` Terlalu Ketat terhadap ID Demo Uji Lama (`biz-a`)
- **Severity**: Medium (Backward Compatibility / Privacy Filter)
- **Root Cause**: Implementasi awal `isValidSyntheticDemoBusinessId` hanya mengizinkan prefix `demo-`, sehingga unit test cache lama (`ai.test.ts` dengan `businessId: 'biz-a'`) gagal padahal tujuan keamanan adalah memblokir UUID nyata (`00000000-0000-...`) dan prefix usaha lokal (`local-*`).
- **Perbaikan**: Memperketat validator di [aiPrivacyFilter.ts](file:///c:/Users/Hype%20AMD/MARGINGUARD/backend/src/services/aiPrivacyFilter.ts) agar secara eksplisit menolak format UUID dan `local-*`/`biz-real-*` sambil mempertahankan kompatibilitas ID demo sintetis.
- **Verifikasi Regresi**: **27/27** backend tests lulus (`ai.test.ts`: 14, `market.test.ts`: 7, `phase3-security-privacy.test.ts`: 6).

#### BUG-42 (Phase 3.3/3.6) — Pemanggilan `switchBusiness` pada Select Mobile `AppShell.tsx` & Tipe Opsional `AppProvider.tsx`
- **Severity**: Low (TypeScript Strictness)
- **Root Cause**: Pemanggilan `switchBusiness` di select mobile [AppShell.tsx](file:///c:/Users/Hype%20AMD/MARGINGUARD/frontend/src/app/AppShell.tsx) sempat belum meneruskan argumen ketiga `isCloudTarget`, serta beberapa properti opsional pada state cloud AI di [AppProvider.tsx](file:///c:/Users/Hype%20AMD/MARGINGUARD/frontend/src/app/AppProvider.tsx) belum memiliki nullish coalescing.
- **Perbaikan**: Melengkapi argumen `b.id === cloudBusinessId` dan nullish coalescing pada semua akses state.
- **Verifikasi Regresi**: `npm run typecheck` (`0 errors`) & `npm run lint` (`0 errors, 0 warnings`).

#### BUG-43 (Phase 3.2/3.5) — False-Positive Audit Statis SQL pada Komentar Header Migrasi
- **Severity**: Low (Static Security Test)
- **Root Cause**: Komentar SQL `--` di `0002_rls_policies.sql` dan `0003_atomic_rpc_functions.sql` menyebutkan frasa `USING (true)` dan `SECURITY DEFINER` sebagai dokumentasi aturan, sehingga memicu assertion regex pada `phase3-security-privacy.test.ts`.
- **Perbaikan**: Menyaring komentar `--[^\n]*` sebelum mengecek definisi SQL aktual pada [phase3-security-privacy.test.ts](file:///c:/Users/Hype%20AMD/MARGINGUARD/backend/src/tests/phase3-security-privacy.test.ts).
- **Verifikasi Regresi**: Audit statis 21 tabel RLS + 3 SECURITY DEFINER RPC lulus 100%.
