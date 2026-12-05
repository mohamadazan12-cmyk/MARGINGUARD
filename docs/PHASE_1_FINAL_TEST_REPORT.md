# MarginGuard 2.0 — Phase 1 Final Test Report

**Tanggal Pengujian:** 5 Desember 2026  
**Environment:** Windows (PowerShell 5.1), Node.js `v24.18.0`, npm `12.2.0`, Vitest `5.1.2`, Zod `4.6.7`, Playwright `1.65.2` (Desktop Chromium 1440×900 & Mobile Chromium 390×844).

> **Prinsip Kejujuran Pelaporan**: Hasil **Automated Tests (Mock)** dipisahkan tegas dari **Live Integration Smoke Tests**. Tidak ada mock test yang diklaim sebagai verifikasi live eksternal.

---

## 1. Baseline vs Hasil Akhir

| Metrik Verifikasi | Baseline Pra-Refinement | Hasil Akhir Phase 1 Final | Status |
|---|---|---|---|
| `npm run typecheck` | PASS (0 error) | **PASS** (0 error di `backend` & `frontend`) | **PASS** |
| `npm run lint` | PASS (0 error, 0 warning) | **PASS** (0 error, 0 warning di `backend` & `frontend`) | **PASS** |
| Backend Automated Tests (`vitest`) | 15 / 15 PASS | **18 / 18 PASS** (`ai.test.ts`: 12, `market.test.ts`: 6) | **PASS** |
| Frontend Automated Tests (`vitest --coverage`) | 34 / 34 PASS | **37 / 37 PASS** (5 test files) | **PASS** |
| Playwright E2E (`npm run test:e2e`) | 12 / 12 PASS | **16 / 16 PASS** (8 skenario × desktop & mobile) | **PASS** |
| Production Build (`npm run build`) | PASS (`index.js` 120,81 kB) | **PASS** (`index.js` 130,53 kB / 34,49 kB gzip, 0 error) | **PASS** |
| Dependency Security (`npm audit`) | 0 vulnerabilities | **0 vulnerabilities** | **PASS** |
| Secret Scan (`frontend/dist`, `src`, `.env.example`, `docs`) | 0 hits | **0 hits (`SECRET_SCAN_CLEAN`)** | **PASS** |
| Integritas `docs/PRD.md` (SHA-256) | `24EAF5CF...72BEF328` | **`24EAF5CF...72BEF328`** (100% utuh) | **PASS** |

---

## 2. Domain Coverage Report (`frontend/src/domain/**`)

| File | % Stmts | % Branch | % Funcs | % Lines | Catatan |
|---|---:|---:|---:|---:|---|
| **All files** | **93.05%** | **86.93%** | **91.82%** | **95.03%** | Seluruh modul kalkulasi finansial/HPP/Risk/Simulator/Units/Pricing ≥ 90% branch |
| `math.ts` | 100.00% | 100.00% | 100.00% | 100.00% | Fixed-point BigInt |
| `schemas.ts` | 100.00% | 100.00% | 100.00% | 100.00% | Skema Zod v4 |
| `types.ts` | 100.00% | 100.00% | 100.00% | 100.00% | Kontrak domain |
| `units.ts` | 96.15% | 97.33% | 100.00% | 97.77% | Konversi BR01–BR02 |
| `hpp.ts` | 98.03% | 95.50% | 100.00% | 98.01% | Smart HPP & coverage BR03–BR06, BR17 |
| `pricing.ts` | 97.22% | 93.10% | 100.00% | 100.00% | Harga terbaru & stale BR12 |
| `simulator.ts` | 99.20% | 90.90% | 100.00% | 99.13% | Decision Simulator BR18–BR19 |
| `riskRadar.ts` | 96.53% | 90.74% | 100.00% | 99.01% | Profit Risk Radar + tren 7 hari + prioritas laba |
| `finance.ts` | 97.26% | 90.00% | 100.00% | 98.58% | Keuangan & sinyal kesehatan BR07–BR10, BR24 |
| `aiContextBuilder.ts` | 93.54% | 87.95% | 87.50% | 94.27% | Context builder + 4 kategori saran + pre-router lokal |
| `catalogSearch.ts` | 60.37% | 53.27% | 63.15% | 67.04% | Cabang fuzzy fallback Fuse.js jarang terpanggil karena exact/synonym/prefix & head-noun guard sudah menyelesaikan mayoritas query secara presisi |

---

## 3. Matriks Pengujian Automated (Mock / Deterministik) — Groups A–G & Skenario Kompetisi

| Grup | Test Case Utama | Expected Result | Actual Result | Status | Bukti |
|---|---|---|---|---|---|
| **A — Bahan & Pembelian** | Cari `"sawi"`, `"sawi hijau"`, `"mi telur"`, `"kecap"`, `"kemasan"` | Return `[]` (tidak mencocokkan Minyak Sawit / Sapi / Telur); tampil pemberitahuan tidak tersedia di API | Return `[]`; UI menampilkan `Harga sawi belum tersedia dalam data harga pangan` | **PASS** | `units-and-hpp.test.ts`, `marginguard.spec.ts` |
| **A — Bahan & Pembelian** | Cari `"ayam"`, `"ayam potong"`, `"aym"`, `"telr"`, `"gula pasir"` | Mencocokkan komoditas PIHPS valid dan memerlukan konfirmasi eksplisit | Cocok `com_7`, `com_10`, `com_21`; simpan hanya setelah konfirmasi | **PASS** | `units-and-hpp.test.ts`, `marginguard.spec.ts` |
| **A — Bahan & Pembelian** | Konversi `kg↔g`, `l↔ml`, tolak lintas dimensi (`kg→ml`/`pcs`), validasi Rp0, quote vs purchase, konfirmasi hapus + batal | 5 kg === 5.000 g = Rp40k/kg; lintas dimensi ditolak; quote 0 kas; batal hapus mempertahankan bahan; bahan di resep tampilkan daftar produk & soft-delete aman | Seluruh skenario lulus | **PASS** | `units-and-hpp.test.ts`, `repository-and-isolation.test.tsx`, `marginguard.spec.ts` |
| **B — Product & HPP** | Resep per porsi (Mi Ayam Rp6.500) & per batch (Es Kopi Susu Batch 10 = Rp40.000/batch → Rp4.000/porsi), tambahan biaya, margin, target harga, jual 0, snapshot historis immutable | Kalkulasi akurat tanpa floating drift; snapshot lama tidak berubah setelah harga bahan naik | Mi Ayam Rp6.500 → Rp6.700, snapshot lama tetap Rp6.500; Es Kopi Batch Rp4.000/porsi | **PASS** | `units-and-hpp.test.ts`, `repository-and-isolation.test.tsx`, `marginguard.spec.ts` |
| **C — Profit Risk Radar** | Harga stabil/naik/turun, bahan tak dipakai, proxy tren, perbedaan harga pasar vs beli aktual, tren 7 hari, prioritas dampak laba, API kosong/stale/503, dedup, 4 aksi penyelesaian (`supplier_unchanged` dll.), prefill ke Simulator | Proyeksi Rp6.500→Rp6.900 tanpa mengubah HPP aktual; 7d +22,22% dari histori nyata (`null` bila tidak ada); alert dampak laba besar di atas `%` besar dampak kecil; klik *Simulasikan Solusi* membawa `?productId=&alertId=` | Seluruh skenario lulus | **PASS** | `finance-risk-simulator.test.ts`, `domain-edge-cases.test.ts`, `marginguard.spec.ts` |
| **D — Keuangan** | Penjualan, pembelian, biaya operasional, filter periode WIB, laba operasional vs arus kas (Bu Rani +Rp90k vs −Rp80k), snapshot historis, isolasi profil, empty state | Laba ≠ kas saat beli stok tunai; profil baru tampil *"Belum cukup data untuk menilai kondisi usaha Anda"* | Seluruh skenario lulus | **PASS** | `finance-risk-simulator.test.ts`, `domain-edge-cases.test.ts`, `marginguard.spec.ts` |
| **E — Decision Simulator** | Kunci kondisi awal + konfirmasi kunci ulang, simulasi naik harga/naik HPP/turun volume, volume minimum BR18 (`51 porsi`), harga ≤ HPP warning, hapus skenario (modal konfirmasi), bawa konteks dari Risk Radar, 0 mutasi aktual | Baseline terkunci; Opsi A Rp296.500 (+Rp28.500), min 51 porsi; transaksi aktual utuh; hapus skenario butuh konfirmasi | Seluruh skenario lulus | **PASS** | `finance-risk-simulator.test.ts`, `domain-edge-cases.test.ts`, `repository-and-isolation.test.tsx`, `marginguard.spec.ts` |
| **F — AI (Mock & Contract)** | 4 jenis analisis, validasi `Rp1.000` & `Rp27.500` diterima, nominal palsu & selisih acak ditolak, salah label metrik (`METRIC_LABEL_MISMATCH`), salah profil & periode (`CONTEXT_MISMATCH`), proyeksi diklaim aktual (`PROJECTION_AS_ACTUAL`), format Rupiah ID | Semua valid diterima; semua pelanggaran ditolak dengan kode error spesifik | 12/12 backend `ai.test.ts` PASS | **PASS** | `backend/src/tests/ai.test.ts` |
| **F — AI (Error, Cache, Quota, Privacy)** | Gemini 200/401/403/404/429 temp & daily/500/503/timeout/network/empty/malformed+1× repair retry; cache hit/invalidation/isolation/no-fallback-cache/clear; in-flight dedup; RPM & RPD limiter; chatbot local shortcut (sawi & di luar scope = 0 API call); 4 kategori rekomendasi adaptif (0 pertanyaan ayam di Kedai Kopi/Es Teh); riwayat opsional + hapus satuan/semua; zero model name di UI; zero key di log/bundle | Semua lulus ketat tanpa leak dan tanpa menampilkan `gemini-3.5-flash-lite` atau `deepseek-...` di UI pengguna | Seluruh assertion PASS di Vitest & Playwright | **PASS** | `backend/src/tests/ai.test.ts`, `frontend/src/tests/ai-context.test.ts`, `e2e/marginguard.spec.ts` |
| **G — UX & Responsivitas** | Label tombol jelas (`Edit`, `Hapus`, dll.), modal konfirmasi hapus + Batal, tidak ada checkbox arsip membingungkan, bahasa UMKM sederhana, loading/error/retry/cancel/empty states, keyboard `Escape`, 5 viewport (360–1440 px × 9 halaman), 0 console error | 0 overflow horizontal; 0 `pageerror`; semua modal & kontrol bekerja desktop & mobile | 16/16 Playwright E2E PASS | **PASS** | `e2e/marginguard.spec.ts` |
| **Skenario Kompetisi 1 & 2** | **Mi Ayam Putra (21 langkah)** + **Kedai Kopi Nusantara (batch recipe, konversi g/ml, tanpa ayam)** | Kedua skenario UMKM berbeda berjalan end-to-end tanpa error di desktop & mobile | PASS pada Desktop Chromium & Mobile Chromium | **PASS** | `e2e/marginguard.spec.ts` |

---

## 4. Hasil Live Integration Smoke Test (Terpisah dari Mock)

Dijalankan terhadap build produksi `backend/dist/index.js` menggunakan konfigurasi lokal `backend/.env` (`AI_PROVIDER_MODE=gemini`, single `GEMINI_API_KEY`) dan data demo sintetis (alokasi request terbatas, tanpa stress test).

### A. Live Food Price API (`https://harga-pangan.fly.dev`)

| Check | HTTP | Latency | Status Meta | Sumber & Tanggal | Hasil |
|---|---:|---:|---|---|---|
| `GET /api/market/catalog` | 200 | 1.171 ms | `live_fresh` | `PIHPS Bank Indonesia` (21 komoditas) | **PASS** |
| `GET /api/market/regions?level=province` | 200 | 378 ms | `live_fresh` | `PIHPS Bank Indonesia` (34 provinsi) | **PASS** |
| `GET /api/market/latest?commodityId=com_7&regionKey=province:Banten` | 200 | 328 ms | `live_fresh` | `PIHPS Bank Indonesia`, `observedDate=2026-12-04`, `priceRp > 0`, `unit=kg` | **PASS** |
| `GET /api/market/history?commodityId=com_7&regionKey=province:Banten&days=7` | 200 | 343 ms | `live_fresh` | `PIHPS Bank Indonesia`, 5 titik observasi hingga `2026-12-04` | **PASS** |

### B. Limited Live Gemini AI Smoke Tests (4 Integrasi Utama + Cache Check)

| # | Integrasi | Mode | Upstream Attempts | Latency | Token Usage (P/C/Total) | Catatan Aktual | Status |
|---|---|---|---:|---:|---|---|---|
| 1 | **Dashboard Health (`health_analysis`)** | `ai_live` (`gemini`) | 1 | 5.196 ms | 1.084 / 344 / 1.428 | Lulus validasi faktual pada percobaan 1 (`Rp720.000`, `Rp280.000`, `45,83%`) | **PASS** |
| 2 | **Profit Risk Radar (`risk_explanation`)** | `ai_live` (`gemini`) | 1 | 5.733 ms | 1.196 / 491 / 1.687 | Membedakan proyeksi HPP `Rp6.500 → Rp6.900` tanpa klaim kerugian aktual | **PASS** |
| 3a | **Decision Simulator `+Rp1.000` (Percobaan Awal)** | `rule_fallback` | 1 | 906 ms | — | Endpoint Google Gemini mengembalikan transient **`GEMINI_HTTP_503`**. Aplikasi otomatis menampilkan `Analisis Otomatis Sederhana` yang akurat (`Rp280.000`, `Rp307.500`, `+Rp27.500`), **tidak** meng-cache error, dan **tidak** menampilkan kode `HTTP 503` ke pengguna. | **FALLBACK VERIFIED** (Transient 503 Eksternal) |
| 3b | **Decision Simulator `+Rp1.000` (Uji Ulang Live)** | `ai_live` (`gemini`) | 1 | 4.984 ms | 1.262 / 341 / 1.603 | **Perbaikan bug `Rp1.000` terverifikasi LIVE!** Model menyebut `Rp1.000`, `Rp13.000`, `Rp27.500`, `Rp307.500`, `51 porsi` dan lolos validasi faktual pada percobaan 1! | **PASS** |
| 4a | **Chatbot Free QA (Percobaan Awal)** | `rule_fallback` | 1 | 1.065 ms | — | Transient **`GEMINI_HTTP_503`** eksternal; tidak di-cache sehingga panggilan berikutnya dapat pulih. | **FALLBACK VERIFIED** (Transient 503 Eksternal) |
| 4b | **Chatbot Free QA (Pemulihan Live)** | `ai_live` (`gemini`) | 1 | 5.626 ms | 1.032 / 335 / 1.367 | Pulih penuh ke `ai_live` pada percobaan 1, membuktikan error tidak pernah di-cache. | **PASS** |
| 5 | **Backend Cache Hit Live (Ulang Request #3b)** | `ai_live` (`cacheHit: true`) | **0** | **12 ms** (1 ms server) | 0 | Mengembalikan jawaban tervalidasi dari cache dengan **0 pemanggilan upstream Gemini**. | **PASS** |

---

## 5. Bug Tambahan yang Ditemukan & Diperbaiki Selama Testing Pass Ini

1. **`"mi telur"` cocok ke `Telur Ayam Ras Segar` (`com_10`)**: Ditemukan oleh unit test baru (`units-and-hpp.test.ts`); diperbaiki dengan menambahkan *Indonesian head-noun guard* (`NON_API_INGREDIENT_TOKENS.has(qTokens[0])`) di [catalogSearch.ts](file:///c:/Users/Hype%20AMD/MARGINGUARD/frontend/src/domain/catalogSearch.ts).
2. **`sevenDayChangePct` terpotong oleh filter kesegaran 3 hari**: Ditemukan oleh `domain-edge-cases.test.ts` (menghasilkan `10%` alih-alih `22,22%`); diperbaiki dengan memisahkan `sevenDayHistoryMap` (rentang valid hingga 10 hari) dari gate kesegaran 3 hari untuk observasi terbaru di [riskRadar.ts](file:///c:/Users/Hype%20AMD/MARGINGUARD/frontend/src/domain/riskRadar.ts).
3. **Hapus Percakapan Satuan Menyisakan Balasan Asisten (`pairId` vs `entry.id`)**: Ditemukan oleh Playwright E2E Competition Scenario 1 (`marginguard.spec.ts`); diperbaiki di [AppProvider.tsx](file:///c:/Users/Hype%20AMD/MARGINGUARD/frontend/src/app/AppProvider.tsx) (`resolvedPairId`) dan [AiAnalystPage.tsx](file:///c:/Users/Hype%20AMD/MARGINGUARD/frontend/src/pages/AiAnalystPage.tsx) sehingga menghapus percakapan satuan menghapus pasangan pertanyaan + jawaban secara utuh.
4. **Urutan Hook `useMemo` Bersyarat di `AiAnalystPage.tsx`**: Ditemukan oleh ESLint (`react-hooks/rules-of-hooks`); diperbaiki dengan memindahkan `conversationPairs` ke atas early return.

---

## 6. Keterbatasan yang Masih Tersisa (Jujur)

- **Layanan Eksternal (Transient 503/429)**: Google Gemini API dapat sewaktu-waktu mengembalikan HTTP `503` (seperti terlihat pada live smoke #3a & #4a) atau `429` saat kuota tercapai; aplikasi aman karena fallback deterministik aktif tanpa error crash.
- **Single-Instance Limiter & Cache**: Limiter RPM/RPD dan cache AI bersifat in-memory untuk satu instance server.
- **Penyimpanan Klien (LocalStorage)**: Data dan isolasi profil tersimpan lokal di browser; bukan sistem login/multi-tenant server-side.
- **Sinkronisasi Otomatis**: Berjalan saat aplikasi dibuka (jika data > 15 menit) dan berkala tiap 15 menit saat tab aktif — bukan background job 24 jam.
- **Item Deferred PRD**: `T39` (public deployment), `T43` (export/import P1), dan `T45` (uji lapangan langsung pelaku UMKM) tetap ditunda sesuai rencana tim pasca-Phase 2.
