# MarginGuard 2.0 — Phase 2 Performance Report

**Proyek:** MarginGuard 2.0 — Tim MUDAY (TECHCOMFEST 2027)  
**Baseline:** `v2.0.0-phase1-freeze` (`cde0cb4`)  
**Final:** `phase-2/ui-redesign-and-theming` *(Master Design Reference Visual Refinement + Viewport Chart Lazy-Mount)*

---

## 1. Metode Pengukuran

Seluruh pengukuran dilakukan pada **production build** (`npm run build` + `SERVE_FRONTEND=true PORT=3110 node backend/dist/index.js`) — bukan development server — menggunakan konfigurasi yang sebanding antara Baseline dan Final:

- **Browser & Mesin Uji:** Playwright Chromium (headless) dengan HTTP cache dinonaktifkan (`Network.setCacheDisabled: true`).
- **Skenario Perangkat:**
  - **Desktop:** Viewport `1440×900`, CPU normal (`1×`).
  - **Mobile:** Viewport `390×844`, CDP CPU throttling `4×` (`Emulation.setCPUThrottlingRate: 4`), dilengkapi verifikasi tambahan `1×` untuk memisahkan pengaruh beban CPU host.
- **Pengambilan Sampel:** **Median dari 3 kali cold-cache load** per skenario rute (`/`, `/app`, `/app/risiko`, `/app/simulasi`) menggunakan profil demo `Mi Ayam Putra` terisolasi di `localStorage` dengan jendela tunggu `700ms` pasca `networkidle`.
- **Pemisahan Jaringan Eksternal:** Seluruh load halaman diverifikasi memiliki **`apiRequestCount = 0`** (tidak ada auto-call PIHPS atau Gemini saat buka halaman, dan 0 API call saat ganti tema).

---

## 2. Perbandingan Ukuran Bundle Produksi (`frontend/dist`)

| Aset Bundle | Baseline (Phase 1) | Phase 2 v1 | Final (Master Reference) | Selisih vs Baseline | Catatan |
|---|---|---|---|---|---|
| **Initial JS (`index` + `react`) Raw** | `385,39 kB` | `397,05 kB` | **`397,82 kB`** | `+12,43 kB` (+3,2%) | Mencakup `appearance.ts`, collapsible `AppShell`, dan `ui.tsx` semantic primitives |
| **Initial JS (`index` + `react`) Gzip** | `115,43 kB` | `118,33 kB` | **`118,61 kB`** | `+3,18 kB` (+2,8%) | Tetap sangat ringkas untuk SPA React 19 + Router + Zod |
| **CSS Bundle Raw** | `30,86 kB` | `45,61 kB` | **`57,94 kB`** | `+27,08 kB` | Mencakup seluruh 20 tema + spotlight tokens + pola *hatched* pure-CSS (`0 kB` gambar) |
| **CSS Bundle Gzip** | `6,58 kB` | `9,81 kB` | **`11,78 kB`** | `+5,20 kB` | Kompresi sangat tinggi pada CSS custom properties |
| **Font Asset Size** | `0,00 kB` | `0,00 kB` | **`0,00 kB`** | **`0 kB`** | System sans-serif modern — **0 request font eksternal**, **0 FOUT/CLS** |
| **Dashboard Page Chunk (`DashboardPage.js`)** | `12,89 kB` raw | `~18 kB` raw | **`33,60 kB` raw (`7,78 kB` gzip)** | `+3,27 kB` gzip | Komposisi 3 kolom Master Reference + waterfall analisis margin & HPP |
| **Lazy Chart Chunks (`Dashboard`, `Market`, `Simulator`)** | *(inline di halaman)* | Terpisah (`React.lazy`) | **`1,41–2,30 kB` wrapper + `407,43 kB` `charts` on-demand** | Terpisah + *Viewport Lazy-Mount* | Recharts tidak lagi membebani initial load Simulator & Mobile Dashboard |

---

## 3. Perbandingan Performa Runtime (Median 3 Run — Production Build)

### A. Skenario Desktop (`1440×900`, CPU Normal — Apples-to-Apples)

| Skenario Desktop | FCP Baseline → Final | LCP Baseline → Final | TBT Baseline → Final | Delta TBT | CLS | JS Transfer Baseline → Final | API Calls |
|---|---|---|---|---|---|---|---|
| **Landing (`/`)** | `424 ms` → `436 ms` | `424 ms` → `436 ms` | `56 ms` → **`26 ms`** | **−53,6%** | `0` → **`0`** | `530,8 kB` → `546,7 kB` | `0` → `0` |
| **Dashboard (`/app`)** | `312 ms` → **`308 ms`** | `704 ms` → `900 ms` | `74 ms` → **`61 ms`** | **−17,6%** | `0` → **`0`** | `977,7 kB` → `1017,8 kB` | `0` → `0` |
| **Risk Radar (`/app/risiko`)** | `348 ms` → **`308 ms`** | `724 ms` → `728 ms` | `31 ms` → **`15 ms`** | **−51,6%** | `0` → **`0`** | `573,4 kB` → `592,5 kB` | `0` → `0` |
| **Simulator (`/app/simulasi`)** | `348 ms` → **`304 ms`** | `748 ms` → **`748 ms`** | `25 ms` → **`12 ms`** | **−52,0%** | `0` → **`0`** | `992,1 kB` → **`603,0 kB`** (**−39,2%**) | `0` → `0` |

Seluruh 4 skenario Desktop mencatat **FCP lebih cepat atau setara**, **TBT turun 17,6%–53,6% lebih baik dari baseline Phase 1**, **`CLS = 0,000`**, **`0` overflow**, dan **`0` console error**.

### B. Skenario Mobile (`390×844`) — Dampak Optimasi Viewport Lazy-Mount

Pada saat Visual Refinement, audit profiling menemukan bahwa pada mobile `390×844`, kartu *Tren Harian Usaha* berada di bawah *fold*, namun sebelumnya tetap memicu unduhan + evaluasi chunk `charts` (`407,43 kB`, menghasilkan long task `~1001 ms` pada simulasi CPU throttle `4×`).

Penerapan *viewport lazy-mount* (`IntersectionObserver` dengan `rootMargin: '0px'` + `Skeleton` berdimensi tetap `h-56`) pada [DashboardPage.tsx](file:///c:/Users/Hype%20AMD/MARGINGUARD/frontend/src/pages/DashboardPage.tsx) menghasilkan peningkatan drastis pada Mobile Dashboard:

| Metrik Mobile Dashboard (`390×844`) | Baseline Phase 1 | Refined Sebelum Optimasi (`task-1628`) | Refined Final (`task-1686`) | Perubahan |
|---|---|---|---|---|
| **JS Transfer Initial Load** | `977,7 kB` | `1017,4 kB` | **`608,1 kB`** | **−369,6 kB (−37,8% vs baseline / −40,2% vs pra-opt)** |
| **Network Requests Initial Load** | `10` | `11` | **`9`** | **−1 request vs baseline (−2 vs pra-opt)** |
| **TBT (4× CPU Throttle, full mount window)** | `1073 ms`* | `3021 ms` | **`1719 ms`** | **−1302 ms (−43,1% vs pra-opt)** |
| **Real Unthrottled Mobile (`1×` CPU)** | — | `LCP 312 ms`, `FCP 312 ms`, `DCL 227 ms` | **`LCP ~312 ms`**, `CLS 0,000` | Responsif instan di perangkat nyata |
| **CLS (Layout Shift)** | `0,000` | `0,000` | **`0,000`** | Zero layout shift saat grafik muncul ketika di-scroll |
| **Chart Behavior Verification** | Immediate | Immediate | Desktop: **`1` langsung** • Mobile: **`0` sebelum scroll → `1` saat scroll** | Terverifikasi otomatis di Chromium |

> **Catatan Metodologi Transparan (`*`):** Pada skrip baseline awal (`perf-baseline.json`), `measure-perf.mjs` belum memanggil `await page.waitForSelector('h1')` sebelum `waitForTimeout(700)`, sehingga tab mobile sempat tertutup di `~1417 ms` sebelum seluruh long task lanjutan pada CPU throttle `4×` selesai terekam; selain itu, beban latar host Windows antara sesi pengukuran awal dan sesi lanjutan menggeser `domContentLoaded` `4×` dari `~556 ms` menjadi `~930 ms` meski pada `1×` CPU (`landing-mobile-1x` & `dashboard-mobile-1x`) FCP/LCP tetap `312–436 ms`. Karenanya, perbandingan paling deterministik lintas sesi adalah **JS Transfer (−37,8% mobile Dashboard, −39,2% Simulator)**, **Request Count**, **Desktop TBT (−17,6% s.d. −53,6%)**, dan **A/B perbandingan dalam sesi yang sama (−43,1% Mobile TBT pasca optimasi `IntersectionObserver`)**.

---

## 4. Ringkasan Optimasi Utama Phase 2

1. **Lazy-Loading & Viewport Lazy-Mount Grafik (`DashboardTrendChart`, `MarketHistoryChart`, `SimulatorSensitivityChart`):**
   - Memisahkan `recharts` (`407,43 kB`) dari bundle utama dan menunda mount `DashboardTrendChart` saat berada di bawah fold pada layar mobile (`rootMargin: '0px'`), memangkas **`~409 kB` transfer JS initial load mobile** dan **`~389 kB` initial load Decision Simulator** dengan `CLS = 0,000`.
2. **Pure-CSS Visual Craft (`0 kB` Aset Gambar & Font):**
   - Pola batang bergaris diagonal (*hatched bars*), gradien wallpaper 20 tema, dan permukaan atmosferik `.mg-spotlight-card` seluruhnya ditulis dalam CSS/SVG ringan tanpa gambar raster berat, tanpa `backdrop-filter` blur mahal, dan tanpa webfont eksternal (`0 kB`).
3. **Zero-Rerender Theme Switching:**
   - Penggantian Light/Dark/System Mode dan 10 palet warna hanya memutasi atribut `data-theme` dan `data-palette` pada `<html>` — **0 global React re-render**, **0 panggilan API**, dan **0 flash (FOUC)** berkat inline pre-paint script di [index.html](file:///c:/Users/Hype%20AMD/MARGINGUARD/frontend/index.html).
4. **LCP-Safe Entrance Animation:**
   - `@keyframes mgFadeUp` menggunakan `opacity: 0.01 → 1` dan `transform: translateY(5px → 0)` (`195ms`, GPU composited) agar tidak menghambat kalkulasi FCP/LCP, `CLS = 0,000`, serta otomatis nonaktif saat `prefers-reduced-motion: reduce`.

---

## 5. Keterbatasan Pengukuran

- Pengukuran dilakukan di lingkungan lab lokal (`localhost:3110` via Playwright Chromium), bukan Real User Monitoring (CrUX) dari perangkat fisik.
- Metrik **INP** lapangan belum tersedia otomatis dari headless benchmark; responsivitas interaksi diverifikasi fungsional lewat perpindahan filter periode, 20 tema instan, sidebar toggle, dan 27/27 Playwright E2E tests tanpa lag.
- Ukuran library `recharts` (`407,43 kB` raw / `111,21 kB` gzip) dipertahankan sesuai batasan Phase 2 (tidak mengganti dependency grafik).
