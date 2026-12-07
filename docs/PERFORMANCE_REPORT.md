# MarginGuard — Performance, Optimization & Final QA Report

**Tanggal:** 5 Desember 2026  
**Tim:** MUDAY  
**Workspace:** `MARGINGUARD` (npm workspaces: `backend`, `frontend`, `e2e`)  
**Status:** **SIAP MANUAL USER ACCEPTANCE TESTING & SIAP PHASE 2 (DESAIN UI/UX FINAL)**

---

## 1. Kondisi Sebelum Optimasi (Baseline Aktual)

Diukur langsung pada workspace sebelum sesi optimasi ini dimulai:
- **Frontend Production Bundle**:
  - Entry chunk utama `dist/assets/index-BxIm04RM.js`: **`503.01 kB`** (`135.74 kB` gzip) — memicu peringatan Vite/Rollup `> 500 kB`.
  - Seluruh 11 halaman di-import secara statis di `App.tsx`, sehingga `charts-B_jkEsBO.js` (`407.42 kB` / `111.21 kB` gzip) dan seluruh modul aplikasi ikut dimuat pada halaman publik `/` dan `/onboarding` (total JS awal dimuat pada `/`: **`1,098.75 kB` raw / `306.88 kB` transfer**).
  - Terdapat 2 dependency tidak terpakai di `frontend/package.json` (`react-hook-form`, `@hookform/resolvers`, 0 referensi).
- **Lighthouse Baseline (Production Build via `vite preview` lokal)**:
  - Landing Desktop (`/`): Performance `100`, Accessibility `100`, Best Practices `96` (`404 /favicon.ico`), SEO `91` (`robots.txt` tidak ada), TBT `32 ms`, total transfer `315.1 kB`.
  - Landing Mobile (`/`): Performance **`90`**, Accessibility `100`, Best Practices `96`, SEO `91`, **TBT `398 ms`**, FCP/LCP `767 ms`.
  - Onboarding Desktop (`/onboarding`): Performance `100`, Accessibility **`97`** (`landmark-one-main`), Best Practices `96`, SEO `91`.
- **AI Latency Baseline** (`deepseek-v4.1-flash-1017` via `https://bansos.gratis/v1`):
  - 6 live smoke tests: rata-rata **`15,13 dtk`** (min `9,84 dtk`, maks `23,24 dtk`), `completion_tokens` `860–1.777`, `prompt_tokens` `9.995–10.470`.
  - Rata-rata 3 kasus pembanding (`SMOKE_1`, `SMOKE_3`, `SMOKE_5`): **`17.308 ms` (`17,31 dtk`)**, `completion_tokens` rata-rata `1.623`, `prompt_tokens` rata-rata `10.304`.
- **Domain Branch Coverage Baseline**:
  - `riskRadar.ts`: **`70.05%`**, `simulator.ts`: **`74.74%`**, `finance.ts`: **`79.12%`**, All files: **`84.44%`**.
- **Bug Produksi Ditemukan Saat Pengukuran**:
  - `backend/src/app.ts` baris 133 memakai `path.resolve(__dirname, '../../..', 'frontend', 'dist')` (naik 3 tingkat, seharusnya 2 tingkat `../..`), menyebabkan `SERVE_FRONTEND=true` mengembalikan HTTP `404` pada `/`.

---

## 2. Perubahan yang Diterapkan

### A. AI Performance & Loading Experience (Tanpa Mengubah Model/Provider/Grounding)
1. **Prompt Deduplication & Concise Output Guidance** ([aiPrompts.ts](file:///c:/Users/Hype%20AMD/MARGINGUARD/backend/src/services/aiPrompts.ts)): Menghilangkan duplikasi aturan antara daftar aturan dan daftar batasan skema sembari mempertahankan seluruh 23 aturan grounding, anti-injection, pemisahan aktual vs proyeksi, laba vs arus kas, dan simulasi vs transaksi. Menambahkan panduan keluaran padat (1–3 findings utama, 1–3 actions, 1–2 suggestedQuestions).
2. **Context Payload Compaction & Relevance Pruning**:
   - `compactTrustedContext` di [aiPrompts.ts](file:///c:/Users/Hype%20AMD/MARGINGUARD/backend/src/services/aiPrompts.ts) menghapus array opsional kosong dan field opsional `null`/`undefined`, sambil mempertahankan `metrics[].value === null` secara utuh.
   - [aiContextBuilder.ts](file:///c:/Users/Hype%20AMD/MARGINGUARD/frontend/src/domain/aiContextBuilder.ts) menerima parameter `question` dan memangkas `ingredients[]`, `products[]`, `risks[]`, serta `scenarios[]` yang tidak relevan terhadap `kind` dan pertanyaan (peringatan `stale` tetap dihitung dari seluruh bahan aktif sebelum pemangkasan).
   - Riwayat percakapan (`conversationHistory`) dibatasi ke 4 giliran terbaru (2 pertukaran penuh) dengan ringkasan asisten maks 320 karakter.
3. **Evaluasi `max_tokens`**: Dipertahankan pada `2048` di [openAiCompatibleAdapter.ts](file:///c:/Users/Hype%20AMD/MARGINGUARD/backend/src/adapters/openAiCompatibleAdapter.ts) karena bukti empiris menunjukkan `deepseek-v4.1-flash-1017` menghasilkan hingga `1.777` total completion tokens (termasuk internal `reasoning_tokens`); menurunkannya berisiko memotong JSON terstruktur.
4. **Loading Experience & Pembatalan Eksplisit**: Menambahkan `cancelAiAnalysis()` pada [AppProvider.tsx](file:///c:/Users/Hype%20AMD/MARGINGUARD/frontend/src/app/AppProvider.tsx) dan indikator waktu berjalan + tahapan progres + tombol **"Batalkan"** (`ai-cancel-btn`) pada [AiExplainDrawer.tsx](file:///c:/Users/Hype%20AMD/MARGINGUARD/frontend/src/components/AiExplainDrawer.tsx) yang terpasang di AI Analyst, Dashboard, Risk Radar, dan Simulator.

### B. Frontend Bundle, Request Deduplication, Accessibility & Static Serving
1. **Route-Based Lazy Loading & Code Splitting**: [App.tsx](file:///c:/Users/Hype%20AMD/MARGINGUARD/frontend/src/app/App.tsx) menggunakan `React.lazy` + `Suspense` untuk seluruh 10 rute `/onboarding` dan `/app/*` (menjaga `LandingPage` 5 kB tetap eager agar LCP mobile tanpa waterfall tambahan), dan [vite.config.ts](file:///c:/Users/Hype%20AMD/MARGINGUARD/frontend/vite.config.ts) memisahkan chunk `react`, `charts` (`recharts`/`d3`), `search` (`fuse.js`), `validation` (`zod`), dan `icons` (`lucide-react`).
2. **Client GET Deduplication & Short-TTL Cache**: [apiClient.ts](file:///c:/Users/Hype%20AMD/MARGINGUARD/frontend/src/services/apiClient.ts) men-deduplikasi permintaan in-flight dan meng-cache singkat `GET /api/ai/health` (10 dtk, otomatis di-invalidate seusai `POST /api/ai/analyze` dan saat klik "Muat Ulang Status"), `/api/market/catalog` (60 dtk), dan `/api/market/regions` (60 dtk).
3. **Pembersihan Unused Dependencies & Memory Leak Guard**: Menghapus `react-hook-form` dan `@hookform/resolvers` dari [frontend/package.json](file:///c:/Users/Hype%20AMD/MARGINGUARD/frontend/package.json), serta membersihkan `AbortController` dan timer toast saat unmount di [AppProvider.tsx](file:///c:/Users/Hype%20AMD/MARGINGUARD/frontend/src/app/AppProvider.tsx).
4. **Perbaikan Audit Lighthouse & Static Serving**: Menambahkan [favicon.svg](file:///c:/Users/Hype%20AMD/MARGINGUARD/frontend/public/favicon.svg), [robots.txt](file:///c:/Users/Hype%20AMD/MARGINGUARD/frontend/public/robots.txt), landmark `<main>` pada [OnboardingPage.tsx](file:///c:/Users/Hype%20AMD/MARGINGUARD/frontend/src/pages/OnboardingPage.tsx), serta memperbaiki path `SERVE_FRONTEND=true` (`../..`) + header `Cache-Control: immutable` untuk `/assets/*` pada [backend/src/app.ts](file:///c:/Users/Hype%20AMD/MARGINGUARD/backend/src/app.ts).

---

## 3. Perbandingan Ukuran Bundle (Production Build)

| Metrik Bundle | Sebelum | Sesudah | Perubahan |
|---|---:|---:|---:|
| Main Entry Chunk (`dist/assets/index-*.js`) | `503.01 kB` (`135.74 kB` gzip) | **`120.81 kB` (`31.25 kB` gzip)** | **−76,0% raw / −77,0% gzip** |
| Peringatan Vite `> 500 kB` | Ya (1 warning) | **0 warning** | Teratasi |
| Total JS Dimuat Awal di `/` (Uncompressed) | `1.098,75 kB` | **`520,37 kB`** | **−52,6%** |
| Total JS Transfer Awal di `/` (Gzipped) | `306,88 kB` | **`156,85 kB`** | **−48,9%** |
| `charts-*.js` (`407.42 kB` / `111.21 kB` gzip) | Dimuat eager di semua rute | **Lazy-loaded khusus rute ber-grafik** | **0 kB** pada `/`, `/onboarding`, `/app/asisten`, `/app/produk`, `/app/risiko`, `/app/pengaturan` |
| Lazy Page Chunks (`/onboarding` & `/app/*`) | Monolitik di `index.js` | `0.95 kB – 31.68 kB` per rute (`0.51 – 7.78 kB` gzip) | On-demand |

---

## 4. Perbandingan Performa (Lighthouse & API Response Time)

> **Catatan Kejujuran Pengukuran**: Skor Lighthouse di bawah merupakan pengujian lab lokal terhadap production build (`vite preview`, Chrome headless, preset desktop & mobile default Lighthouse dengan throttling 4G/CPU 4×) — **bukan** data lapangan Core Web Vitals (CrUX) pengguna nyata.

### A. Lighthouse Desktop & Mobile (Sebelum vs Sesudah)

| Halaman & Form Factor | Perf (Seb → Ses) | A11y (Seb → Ses) | Best Practices (Seb → Ses) | SEO (Seb → Ses) | LCP | TBT | CLS | Total Transfer |
|---|---:|---:|---:|---:|---:|---:|---:|---:|
| `/` Landing — **Desktop** | `100` → **`100`** | `100` → **`100`** | `96` → **`100`** | `91` → **`100`** | `236` → **`239 ms`** | `32` → **`23 ms`** | `0` → **`0`** | `315,1` → **`165,6 kB`** |
| `/` Landing — **Mobile** | `90` → **`96`** | `100` → **`100`** | `96` → **`100`** | `91` → **`100`** | `767` → **`772 ms`** | `398` → **`211 ms` (−47,0%)** | `0` → **`0`** | `315,1` → **`165,6 kB`** |
| `/onboarding` — **Desktop** | `100` → **`100`** | `97` → **`100`** | `96` → `96`* | `91` → **`100`** | `610` → `642 ms` | `7` → `8 ms` | `0.0092` | `315,3` → **`168,8 kB`** |

*\*Catatan*: Pada `vite preview` tanpa backend terpasang, `/onboarding` memanggil `GET /api/market/regions` yang mengembalikan 404 sehingga Best Practices mencatat `errors-in-console` (96). Saat dijalankan same-origin melalui `backend/dist/index.js` (`SERVE_FRONTEND=true`), seluruh endpoint `/api/*` merespons `200 OK`.

### B. Backend & Static SPA API Response Time (`SERVE_FRONTEND=true`)

| Endpoint | HTTP Status | Waktu Respons Aktual |
|---|---:|---:|
| `GET /api/health` | `200` | `10 ms` |
| `GET /api/ai/health` | `200` | `12 ms` |
| `GET /api/market/catalog` (cold → upstream PIHPS) | `200` | `855 ms` |
| `GET /api/market/catalog` (cached) | `200` | `7 ms` |
| `GET /` (SPA HTML) | `200` | `25 ms` |
| `GET /app/asisten` (SPA direct deep link) | `200` | `13 ms` |

---

## 5. Perbandingan AI Latency (Sebelum vs Sesudah)

Pengujian live terbatas (3 kasus pembanding identik terhadap `backend/dist/index.js` membaca `backend/.env` asli, model `deepseek-v4.1-flash-1017` via `https://bansos.gratis/v1`, jeda 25 detik antar-permintaan, **0 HTTP 429**, **0 secret leak**):

| Kasus Uji Live | Latency Sebelum | Latency Sesudah | Perubahan Latency | Prompt Tokens (Seb → Ses) | Completion Tokens (Seb → Ses) | Mode |
|---|---:|---:|---:|---:|---:|---|
| `SMOKE_1` — Putra Kondisi Usaha | `23.240 ms` | **`11.322 ms`** | **−51,3%** | `10.222` → **`9.803`** (−419) | `1.777` → **`1.191`** (−33,0%) | `ai_live` |
| `SMOKE_3` — Putra Market Shock +20% | `18.459 ms` | **`10.040 ms`** | **−45,6%** | `10.470` → **`10.092`** (−378) | `1.714` → **`1.346`** (−21,5%) | `ai_live` |
| `SMOKE_5` — Bu Rani Profit vs Kas | `10.224 ms` | `13.506 ms` | +32,1%* | `10.220` → **`9.865`** (−355) | `1.378` → `1.765` (+28,1%)* | `ai_live` |
| **Rata-rata 3 Kasus Pembanding** | **`17.308 ms` (17,31 dtk)** | **`11.623 ms` (11,62 dtk)** | **−32,8%** | **`10.304` → `9.920` (−384)** | **`1.623` → `1.434` (−11,6%)** | **3/3 `ai_live`** |

*\*Transparansi Keterbatasan Provider*: Penghematan prompt token (`−355` hingga `−419` token per panggilan) bersifat deterministik dari pemadatan system prompt dan pemangkasan konteks tidak relevan. Namun, latensi absolut (`10–14 dtk`) dan fluktuasi kasus per kasus (seperti `SMOKE_5` yang naik karena lonjakan internal `reasoning_tokens`) **sebagian besar ditentukan oleh sisi provider dan gateway** (termasuk ~9.000 token accounting upstream pada gateway). Aplikasi memitigasi pengalaman tunggu ini lewat progress bertahap, elapsed timer, dan tombol **Batalkan**.

---

## 6. Coverage Sebelum dan Sesudah (`frontend/src/domain/**`)

Seluruh **11/11 file domain** kini melampaui target **≥ 90% branch coverage** melalui pengujian kasus bisnis bermakna di [domain-edge-cases.test.ts](file:///c:/Users/Hype%20AMD/MARGINGUARD/frontend/src/tests/domain-edge-cases.test.ts):

| File | Branch Sebelum | Branch Sesudah | Stmts Sesudah | Funcs Sesudah | Lines Sesudah | Target ≥90% |
|---|---:|---:|---:|---:|---:|---|
| **All files** | `84.44%` | **`93.27%` (+8,83 pp)** | **97.70%** | **98.38%** | **98.99%** | **TERCAPAI** |
| **`riskRadar.ts`** | `70.05%` | **`91.44%` (+21,39 pp)** | 96.82% | 100.00% | 99.39% | **TERCAPAI** |
| **`simulator.ts`** | `74.74%` | **`90.90%` (+16,16 pp)** | 99.20% | 100.00% | 99.13% | **TERCAPAI** |
| **`finance.ts`** | `79.12%` | **`93.40%` (+14,28 pp)** | 98.50% | 100.00% | 100.00% | **TERCAPAI** |
| `aiContextBuilder.ts` | `95.86%` | **`93.92%`** | 97.33% | 93.75% | 99.24% | **TERCAPAI** |
| `units.ts` | `97.33%` | **`97.33%`** | 96.15% | 100.00% | 97.77% | **TERCAPAI** |
| `hpp.ts` | `95.50%` | **`95.50%`** | 98.03% | 100.00% | 98.01% | **TERCAPAI** |
| `pricing.ts` | `93.10%` | **`93.10%`** | 97.22% | 100.00% | 100.00% | **TERCAPAI** |
| `catalogSearch.ts` | `90.32%` | **`90.32%`** | 94.11% | 100.00% | 93.10% | **TERCAPAI** |
| `math.ts` / `schemas.ts` / `types.ts` | `100.00%` | **`100.00%`** | 100.00% | 100.00% | 100.00% | **TERCAPAI** |

---

## 7. Bug yang Ditemukan dan Diperbaiki

1. **`BUG-19` (High — Production Static Serving)**: `backend/src/app.ts` baris 133 memakai `../../..` sehingga `SERVE_FRONTEND=true` mengembalikan HTTP `404`. Diperbaiki ke `../..` + cache header `/assets/*`, diverifikasi oleh unit test di `backend/src/tests/ai.test.ts` dan pengujian live HTTP `200` pada `/` dan `/app/asisten`.
2. **`BUG-20` (Medium — Accessibility)**: Halaman `/onboarding` tidak memiliki landmark `<main>` (Lighthouse Accessibility `97`). Diperbaiki ke elemen `<main>` → Accessibility **`100`**.
3. **`BUG-21` (Low — Console 404 & SEO)**: Ketiadaan `/favicon.ico` dan `/robots.txt` menyebabkan console error 404 (Best Practices `96`) dan gagal audit SEO `robots-txt` (`91`). Ditambahkan `public/favicon.svg` + `public/robots.txt` → Best Practices **`100`**, SEO **`100`**.
4. **`BUG-22` (Low — Hygiene & Resource Cleanup)**: Penghapusan 2 dependency mati (`react-hook-form`, `@hookform/resolvers`), penambahan `onRetry` pada `RiskRadarPage` AI drawer, dan pembersihan timer toast + `AbortController` saat unmount pada `AppProvider`.

---

## 8. Hasil Automated Testing (Final Regression Pipeline)

| Perintah | Status | Hasil Aktual |
|---|---|---|
| `npm run lint` | **PASS** | 0 errors, 0 warnings (`backend` + `frontend`) |
| `npm run typecheck` | **PASS** | 0 errors (`tsc --noEmit` strict di `backend` + `frontend`) |
| `npm run test --workspace backend` | **PASS** | 2 files, **15/15 tests passed** (`ai.test.ts`: 9, `market.test.ts`: 6) |
| `npm run test --workspace frontend -- --coverage` | **PASS** | 5 files, **34/34 tests passed** (97,70% Stmts / **93,27% Branch** / 98,99% Lines) |
| `npm run build` | **PASS** | `backend/dist` & `frontend/dist` bersih, **0 chunk warning** |
| `npm run test:e2e` | **PASS** | **12/12 Playwright E2E passed** (6 desktop 1440px + 6 mobile 390px, 0 page errors) |
| `npm audit` | **PASS** | **`found 0 vulnerabilities`** |
| Secret & Integrity Verification | **PASS** | `DIST_SECRET_HITS=0`, `SRC_DOC_SECRET_HITS=0`, `PRD_SHA256` utuh (`24EAF5CF...BEF328`) |

---

## 9. Hasil Browser Inspection & Responsive Functional Testing

Diverifikasi secara otomatis dan visual di Chromium pada seluruh 5 breakpoint (**360px, 390px, 768px, 1024px, 1440px**) lintas seluruh 9 rute `/app/*` plus `/` dan `/onboarding`:
- **0 horizontal overflow** (`scrollWidth - innerWidth <= 1 px`) di seluruh `5 viewport × 9 rute = 45` kombinasi.
- **Modal Containment & Keyboard Navigation**: Modal tambah bahan diuji pada layar tersempit `360px` tetap berada sepenuhnya di dalam viewport (`0 <= x` dan `x + width <= 361`) dan menutup bersih dengan tombol `Escape`.
- **Cross-Page Data Consistency (Scenario A)**: Terverifikasi penuh di E2E desktop & mobile — pembaruan pembelian aktual (`Rp40.000/kg → Rp50.000/kg`) otomatis memperbarui HPP produk (`Rp4.000 → Rp5.000`), memicu `actual_cost_update` alert di Risk Radar, dan mempertahankan snapshot HPP penjualan historis (`Rp4.000`) tetap tidak berubah.
- **Zero Console/Page Errors**: Seluruh skenario E2E mencatat `consoleErrors = []`.

---

## 10. Keterbatasan yang Tersisa & Risiko Keamanan Phase 3

1. **Latensi & Rate Limit Gateway AI**: Gateway `https://bansos.gratis/v1` tetap memerlukan `10–14 dtk` per respons live (karena `reasoning_tokens`) dan menerapkan RPM ketat (HTTP 429 pada burst rapat). Aplikasi menanganinya dengan fallback aturan transparan, `retryAfterSec`, dan tombol pembatalan.
2. **Risiko Endpoint AI pada Deployment Publik (Mitigasi Phase 3)**: Saat ini aplikasi berjalan lokal tanpa autentikasi pengguna. **CORS bukanlah mekanisme autentikasi** — siapa pun yang dapat mengakses URL publik dapat memanggil `POST /api/ai/analyze` secara langsung dari skrip jika tidak dilindungi. Sebelum deployment publik (`T39`), wajib menambahkan salah satu/kombinasi: autentikasi pengguna / session token, CAPTCHA/Turnstile ringan, kuota harian per sesi, dan reverse-proxy rate limiting.
3. **Item Sengaja Ditunda**: `T39` (public deployment), `T43` (export/import P1 opsional), dan `T45` (usability testing lapangan UMKM nyata).

---

## 11. Kesiapan Manual User Acceptance Testing
**SIAP.** Daftar uji langkah-demi-langkah berbahasa Indonesia untuk tester manusia telah tersedia di [MANUAL_TEST_CHECKLIST.md](file:///c:/Users/Hype%20AMD/MARGINGUARD/docs/MANUAL_TEST_CHECKLIST.md) (seluruh kolom hasil manual dibiarkan kosong siap diisi).

---

## 12. Kesiapan Phase 2 (Desain UI/UX Final)
**SIAP MASUK PHASE 2.** Arsitektur domain (93,27% branch coverage), integrasi live AI (teroptimasi & tervalidasi), frontend code splitting (Lighthouse Desktop 100 / Mobile 96), keamanan (`0 vulnerabilities`, `0 secret leaks`), dan 12 skenario E2E seluruhnya hijau dan stabil.

---

## 13. Phase 3.1 — Optimasi Performa & Profiling Lighthouse Nyata (8 Desember 2026)

### A. Metodologi & Kondisi Pengujian (Laboratorium vs Lapangan)
- **Target Build:** Production build aktual (`npm run build`: `backend/dist/index.js` dengan `SERVE_FRONTEND=true` menyajikan `frontend/dist` di `http://127.0.0.1:3199`).
- **Alat Profiling:** **Lighthouse CLI v13.7.0** dijalankan melalui Playwright Chromium headless (`chromium-1255`, profil Chrome terisolasi per sesi).
- **Kondisi Preset Lighthouse:**
  - **Desktop (`--preset=desktop`):** Viewport `1350 × 940`, broadband throttling `10 Mbps`, CPU `1×`.
  - **Mobile (default Lighthouse mobile):** Viewport `412 × 823` (Moto G Power emulation), simulated slow 4G (`1,6 Mbps`, RTT `150 ms`), CPU throttling **`4×`**.
- **Pembedaan Jujur Lab vs Field (CWV):** Seluruh angka di bawah adalah **metrik laboratorium (synthetic lab)** dari mesin pengembangan lokal, **bukan** Core Web Vitals lapangan (CrUX / RUM) pengguna UMKM nyata. Data lapangan nyata baru dapat dikumpulkan setelah deployment HTTPS publik dan trafik pengguna asli.

### B. Perubahan Optimasi yang Diterapkan di Phase 3.1
1. **HTTP Gzip Compression di Express ([`backend/src/app.ts`](file:///c:/Users/Hype%20AMD/MARGINGUARD/backend/src/app.ts)):** Menambahkan middleware `compression({ threshold: 1024 })` (`0 vulnerabilities`) yang langsung memangkas ukuran transfer aset statis & respons JSON dari **`994 KB` → `278–336 KB` (−66% s.d. −72%)**.
2. **Pemisahan `catalogMetadata.ts` ([`frontend/src/domain/catalogMetadata.ts`](file:///c:/Users/Hype%20AMD/MARGINGUARD/frontend/src/domain/catalogMetadata.ts)):** Memisahkan array metadata 21 komoditas dari `catalogSearch.ts` sehingga `fuse.js` (`26,90 kB`) tidak lagi terbawa ke `demoSeeds.ts` dan Landing Page `/` (0 kB di luar `/app/bahan`).
3. **Lazy-Load `AppShell` & `LegalModals` ([`frontend/src/app/App.tsx`](file:///c:/Users/Hype%20AMD/MARGINGUARD/frontend/src/app/App.tsx), [`frontend/src/pages/LandingPage.tsx`](file:///c:/Users/Hype%20AMD/MARGINGUARD/frontend/src/pages/LandingPage.tsx)):** `AppShell` (`25,28 kB`) dan modal legal (`9,54 kB`) dimuat on-demand saat dibutuhkan.
4. **Pemisahan Chunk `demo-seeds` ([`frontend/vite.config.ts`](file:///c:/Users/Hype%20AMD/MARGINGUARD/frontend/vite.config.ts)):** Memecah seed demo (`24,15 kB`) dari main entry chunk.
5. **Optimasi Logo Navbar ([`frontend/public/marginguard-logo.png`](file:///c:/Users/Hype%20AMD/MARGINGUARD/frontend/public/marginguard-logo.png)):** Resize ke `128 × 128 px` (`60,78 kB` → **`17,10 kB`**, **−71,9%**).
6. **Penghapusan Re-Parse Zod Sinkron Saat Cold First Paint ([`frontend/src/repositories/localStorageRepository.ts`](file:///c:/Users/Hype%20AMD/MARGINGUARD/frontend/src/repositories/localStorageRepository.ts)):** Seed awal deterministik dari `createInitialAppState()` ditulis langsung tanpa re-parse Zod sinkron 200+ objek pada first render (validasi Zod tetap 100% ketat untuk seluruh pembacaan storage & mutasi `save()`).
7. **Non-Blocking Service Worker & Lean Precache ([`frontend/public/sw.js`](file:///c:/Users/Hype%20AMD/MARGINGUARD/frontend/public/sw.js), [`frontend/src/lib/pwa.ts`](file:///c:/Users/Hype%20AMD/MARGINGUARD/frontend/src/lib/pwa.ts)):** Menghapus `icon-512.png` (`181 KB`) dari precache awal dan menunda registrasi SW lewat `requestIdleCallback` setelah `window.load`.
8. **Memoization Context & Cache Header API ([`frontend/src/app/AppProvider.tsx`](file:///c:/Users/Hype%20AMD/MARGINGUARD/frontend/src/app/AppProvider.tsx), [`backend/src/routes/market.ts`](file:///c:/Users/Hype%20AMD/MARGINGUARD/backend/src/routes/market.ts)):** `useMemo` pada `AppContext.Provider`, `Cache-Control: public, max-age=60, stale-while-revalidate=300` untuk katalog/wilayah PIHPS publik, serta `Cache-Control: no-store, private` untuk `/api/ai`, `/api/account`, `/api/notifications`, `/api/cron`.
9. **Optimasi Query & Index Database Cron ([`0005_notifications_push_and_demo_quota.sql`](file:///c:/Users/Hype%20AMD/MARGINGUARD/supabase/migrations/0005_notifications_push_and_demo_quota.sql), [`notificationRepository.ts`](file:///c:/Users/Hype%20AMD/MARGINGUARD/backend/src/services/notificationRepository.ts)):** Penghapusan query N+1 pada `loadMonitoredBusinesses()` (batched `IN (...)`), 2 partial index cron (`idx_businesses_reference_region_active`, `idx_ingredients_monitored_commodity`), dan shared market fetch 1× per `(regionKey, commodityId)`.

### C. Perbandingan Ukuran Bundle & Aset (Phase 3 Baseline vs Phase 3.1 Sesudah Optimasi)

| Aset / Chunk | Baseline Awal Phase 3.1 | Sesudah Optimasi Phase 3.1 | Perubahan |
|---|---:|---:|---:|
| Main Entry `index-*.js` | `223,97 kB` | **`175,55 kB` (`48,01 kB` gzip)** | **−21,6%** *(meski menambah fitur PWA, Bell, Push & Demo AI)* |
| `marginguard-logo.png` | `60,78 kB` (`256×256`) | **`17,10 kB` (`128×128`)** | **−71,9%** |
| `AppShell-*.js` | Tergabung di `index.js` | **`25,28 kB` (`6,58 kB` gzip) — Lazy** | Tidak dimuat di `/` dan `/masuk` |
| `LegalModals-*.js` | Tergabung di `LandingPage` | **`9,54 kB` (`3,14 kB` gzip) — Lazy** | Dimuat hanya saat modal dibuka |
| `search-*.js` (`fuse.js`) | Terbawa ke `/` via `demoSeeds` | **`26,90 kB` (`9,72 kB` gzip) — Lazy** | **0 kB** pada `/` dan `/masuk` |
| `charts-*.js` (`recharts`) | `418,22 kB` — Lazy | **`418,22 kB` (`112,97 kB` gzip) — Lazy** | **0 kB** di luar rute grafik |
| `supabase-*.js` | `232,04 kB` | `232,04 kB` (`60,57 kB` gzip) | Eager (kandidat lazy-split Phase 4) |
| Vite Chunk Warning `> 500 kB` | `0` | **`0`** | Terjaga |

### D. Perbandingan Lighthouse v13.7.0 (Sebelum vs Sesudah Optimasi Phase 3.1)

| Rute & Form Factor | Perf (Seb → Ses) | A11y | BP | SEO | FCP (Seb → Ses) | LCP (Seb → Ses) | TBT (Seb → Ses) | CLS | Transfer (Seb → Ses) | Target Status |
|---|---:|---:|---:|---:|---:|---:|---:|---:|---:|---|
| `/` Landing — **Desktop** | *(uncompressed)* → **`99`** | **`100`** | **`100`** | **`100`** | `309 ms` | **`743 ms`** | **`84 ms`** | **`0`** | `994` → **`294 KB`** | **TERCAPAI** (Perf ≥90, LCP ≤2,5s) |
| `/masuk` — **Desktop** | `92` → **`99`** | **`100`** | **`100`** | **`100`** | `395` → **`302 ms`** | `1.612` → **`852 ms`** | `120` → **`70 ms`** | **`0,0013`** | `992` → **`286 KB`** | **TERCAPAI** (Perf ≥90, LCP ≤2,5s) |
| `/` Landing — **Mobile** | `61` → **`81`** *(+20)* | **`100`** | **`100`** | **`100`** | `1.314` → **`967 ms`** | `6.905` → **`3.414 ms`** *(−50,6%)* | `1.366` → **`424 ms`** *(−69,0%)* | **`0`** | `994` → **`336 KB`** | A11y/BP/SEO/CLS **TERCAPAI**; Perf Mobile `81` (< 90)* |
| `/masuk` — **Mobile** | `62` → **`75`** *(+13)* | **`100`** | **`100`** | **`100`** | `1.304` → **`939 ms`** | `7.699` → **`3.735 ms`** *(−51,5%)* | `516` → `549 ms` | **`0`** | `1.050` → **`286 KB`** | A11y/BP/SEO/CLS **TERCAPAI**; Perf Mobile `75` (< 90)* |

*\*Pelaporan Jujur Kekurangan Mobile Lab:* Mobile Performance (`81` di `/`, `75` di `/masuk`) dan LCP Mobile (`3,41 s` / `3,74 s`) meningkat sangat signifikan dari baseline awal (`61` / `6,91 s`), tetapi **belum mencapai target lab Mobile ≥ 90 / LCP ≤ 2,5 s** karena `@supabase/supabase-js` (`232 kB` raw / `60,6 kB` gzip) dan `zod` (`94 kB` raw / `26,8 kB` gzip) masih dimuat secara eager oleh `AuthProvider` dan `AppProvider` di atas Landing Page. Pemisahan lazy `AuthProvider`/`AppProvider` untuk rute publik menjadi rekomendasi prioritas pertama pada Phase 4.

### E. Waktu Respons Endpoint Produksi (`backend/dist/index.js`, `SERVE_FRONTEND=true`)

| Endpoint | HTTP Status | Latency Aktual | Header `Cache-Control` |
|---|---:|---:|---|
| `GET /api/health` | `200` | `8–11 ms` | *(dinamis)* |
| `GET /api/ai/health?mode=demo` | `200` | `7–11 ms` | `no-store, private` |
| `GET /api/notifications/config` | `200` | `3–15 ms` | `no-store, private` |
| `GET /api/market/catalog` (cold → upstream PIHPS) | `200` | `335–356 ms` | `public, max-age=60, stale-while-revalidate=300` |
| `GET /api/market/catalog` (warm cache) | `200` | `9–16 ms` | `public, max-age=60, stale-while-revalidate=300` |
| `GET /manifest.webmanifest` / `/sw.js` / `/offline.html` | `200` | `8–20 ms` | `public, max-age=0` |
| `GET /` & `GET /app/pengaturan` (SPA deep link) | `200` | `13–17 ms` | `no-cache` |
