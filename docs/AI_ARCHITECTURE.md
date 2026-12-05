# MarginGuard 2.0 — AI Architecture & Operations Guide

**Tanggal:** 5 Desember 2026  
**Branding Pengguna:** `MarginGuard AI` / `Asisten Bisnis MarginGuard`  
**Provider Aktif (Backend Only):** Google Gemini API (`AI_PROVIDER_MODE=gemini`, single `GEMINI_API_KEY`, tanpa rotasi multi-akun/multi-key)

---

## 1. Prinsip Arsitektur

1. **Business Engine adalah Sumber Kebenaran Tunggal**: HPP, margin, omzet, laba operasional, arus kas bersih, proyeksi risiko, dan perhitungan Decision Simulator dihitung secara deterministik di [frontend/src/domain/](file:///c:/Users/Hype%20AMD/MARGINGUARD/frontend/src/domain/types.ts).
2. **AI Sebagai Lapisan Penjelas & Pendamping Keputusan**: `MarginGuard AI` menjelaskan angka hasil mesin bisnis, membantu memahami trade-off, mengurutkan langkah tindak lanjut, dan menjawab pertanyaan kontekstual — **tidak pernah** mengubah transaksi, resep, harga jual, atau pengaturan secara otomatis.
3. **Server-Side Isolation**: Kunci API (`GEMINI_API_KEY`) hanya berada di `backend/.env`, tidak pernah masuk bundle frontend, tidak pernah dikirim ke browser, dan tidak pernah dicatat pada log.
4. **On-Demand Only**: AI dipanggil hanya saat pengguna menekan tombol analisis atau mengirim pertanyaan. Tidak ada pemanggilan otomatis saat Dashboard dibuka, halaman berpindah, komponen re-render, sinkronisasi harga, atau pengaturan berubah.

---

## 2. Empat Titik Integrasi Utama AI

| # | Halaman | `kind` | Sumber Konteks Minimum |
|---|---|---|---|
| 1 | **Dashboard** (`DashboardPage.tsx`) | `health_analysis` | Ringkasan keuangan periode terpilih (`revenue`, `estimated_cogs`, `gross_profit`, `weighted_gross_margin_pct`, `operating_expenses`, `operating_profit`, `purchases_cash_out`, `net_cashflow`), status demo/lokal, dan risiko aktif bila ada. |
| 2 | **Profit Risk Radar** (`RiskRadarPage.tsx`) | `risk_explanation` | Hanya risiko yang sedang dibuka (`focusedAlert`), bahan terdampak, dan produk terkait — membedakan tegas proyeksi pasar (`hpp_projected`) vs perubahan harga aktual (`hpp_actual`). |
| 3 | **Decision Simulator** (`SimulatorPage.tsx`) | `scenario_comparison` | Kondisi awal terkunci (`baseline`) dan skenario pembanding dengan field eksplisit (`baselineSellingPriceRp`, `sellingPriceDeltaRp`, `baselineHppRp`, `hppDeltaRp`, `baselineOperatingProfitRp`, `deltaVsBaselineRp`, `minVolumeToMatchBaseline`). |
| 4 | **MarginGuard AI Chatbot** (`AiAnalystPage.tsx`) | `general_qa` (atau `kind` sesuai pertanyaan) | Konteks minimum profil aktif + maksimal 4 turn terakhir riwayat percakapan. Pertanyaan di luar scope, input ambigu, dan cek harga bahan manual non-API (mis. `"Harga sawi berapa?"`) ditangani **lokal (0 kuota Gemini)** oleh `evaluateLocalChatShortcut`. |

---

## 3. Alur Request End-to-End

```mermaid
flowchart LR
  UI["Frontend UI\n(MarginGuard AI)"] --> LocalCheck{"Local Pre-Router\n(Scope / Ambigu / Manual Price)"}
  LocalCheck -- "Ditangani Lokal\n(0 Kuota AI)" --> UI
  LocalCheck -- "Butuh AI" --> Builder["aiContextBuilder.ts\n(Konteks Minimum + Data Fingerprint)"]
  Builder --> ApiRoute["POST /api/ai/analyze\n(Zod 32KB + IP & Concurrency Guard)"]
  ApiRoute --> Cache{"AiResponseCache\n(Profile + Fingerprint + PromptVer)"}
  Cache -- "Cache Hit\n(ai_live only)" --> UI
  Cache -- "Miss" --> Dedup["AiRequestDeduplicator\n(Coalesce Concurrent Requests)"]
  Dedup --> Quota{"AiQuotaLimiter\n(Configurable RPM & RPD)"}
  Quota -- "Blocked" --> Fallback["aiFallback.ts\n(Analisis Otomatis Sederhana)"]
  Quota -- "Allowed" --> Gemini["GeminiAdapter\n(Single GEMINI_API_KEY)"]
  Gemini --> Validator["aiFactValidator.ts\n(JSON + Schema + Grounding + Semantik)"]
  Validator -- "Valid" --> CacheSave["Simpan Cache (TTL)"] --> UI
  Validator -- "Gagal (max 1 repair retry)" --> Fallback --> UI
```

---

## 4. Context Engine (`frontend/src/domain/aiContextBuilder.ts`)

- Mengisolasi data ketat berdasarkan `business.id` (mencegah kebocoran antarprofil).
- Tidak mengirim seluruh `localStorage`, tidak mengirim daftar transaksi mentah, tidak mengirim nama pemasok/PII.
- Mempertahankan `null` secara eksplisit saat data penjualan belum tersedia (tidak pernah mengubah data hilang menjadi `Rp0`).
- Menyertakan `businessId`, `businessName`, `dataFingerprint`, `entityId`, `period`, `mode` (`demo` | `local`), `metrics`, serta potongan relevan `products`/`ingredients`/`risks`/`scenarios`.

---

## 5. Prompt & Response Contract (`backend/src/services/aiPrompts.ts` & `backend/src/schemas/ai.ts`)

- **Versi Prompt**: `AI_PROMPT_VERSION = 'v2.1'` (termasuk dalam cache key sehingga pembaruan prompt otomatis membatalkan cache lama).
- **Prompt Injection Defense**: `untrustedUserQuestion` dan payload JSON dibungkus sebagai data tidak tepercaya; `systemInstruction` melarang pengungkapan secret/system prompt/profil lain serta melarang eksekusi mutasi data.
- **Kontrak Output JSON (`AiModelRawOutputSchema`)**:
  - `summary` (ringkas ≤ 700 karakter, jawaban langsung terlebih dahulu)
  - `priority` (`high` | `medium` | `low`)
  - `findings[]` (`title`, `severity`, `metricIds[]` wajib cocok persis dengan `context.metrics`, `reason`)
  - `actions[]` (`type` terbatas pada whitelist rute aplikasi, `label`, `reason`, `priority`)
  - `assumptions[]`, `limitations[]`, `suggestedQuestions[]`
- **Optimasi Token**: `compactTrustedContext` membuang array kosong, riwayat percakapan dibatasi 4 turn terakhir (teks asisten dipotong maks 320 char), dan `maxOutputTokens` disesuaikan dengan kompleksitas `kind` (`1024`–`1280`).

---

## 6. Validasi Faktual (`backend/src/services/aiFactValidator.ts`)

Validator tidak pernah dinonaktifkan dan memverifikasi setiap respons model sebelum dikirim ke UI:

1. **Ekstraksi & Skema**: Strip `<think>` / markdown fence → parse JSON → validasi `AiModelRawOutputSchema`.
2. **Grounding `metricIds`**: Setiap `metricId` pada `findings` wajib eksis di `context.metrics`.
3. **Grounding Nominal Rupiah (Perbaikan Bug `Rp1.000` Decision Simulator)**:
   - Loop selisih acak antar semua metrik (`metricNums[i] - metricNums[j]`) telah **dihapus**.
   - Nominal yang diizinkan berasal hanya dari field terstruktur resmi mesin bisnis (`metrics`, `products`, `ingredients`, `risks`, serta field skenario eksplisit `baselineSellingPriceRp`, `sellingPriceDeltaRp`, `baselineHppRp`, `hppDeltaRp`, `baselineOperatingProfitRp`, `deltaVsBaselineRp`, `dailyOperatingExpenseRp`) dan angka hipotetis yang memang ditulis pengguna pada `req.question`.
   - Mendukung format Rupiah Indonesia (`Rp1.000`, `Rp 27.500`, `Rp6.500,00`, `Rp24 ribu`, `Rp1,5 juta`, `IDR 12.000`).
4. **Validasi Semantik Ketat**:
   - `METRIC_LABEL_MISMATCH`: Menolak angka benar yang dipasangkan ke label metrik salah (mis. menyebut nilai omzet `Rp720.000` sebagai `"laba operasional Rp720.000"` atau harga jual `Rp12.000` sebagai `"HPP Rp12.000"`).
   - `CONTEXT_MISMATCH` (Profil & Periode): Menolak referensi nama profil lain (mis. nama profil demo bocor ke profil lokal) dan tanggal/bulan-tahun di luar rentang periode konteks.
   - `PROJECTION_AS_ACTUAL`: Menolak klaim `"kerugian aktual"`, `"HPP aktual sudah naik"`, atau `"harga beli otomatis berubah"` ketika risiko berasal dari sinyal referensi pasar (`market_reference`).
   - `FACT_CONTRADICTION`: Menolak kontradiksi polaritas (`net_cashflow < 0` diklaim positif, `operating_profit` terbalik).

---

## 7. Optimasi Kuota: Cache, Deduplication, Rate Limiting & Observability

### A. Cache (`AiResponseCache` di `backend/src/services/aiCache.ts`)
- **Cache Key**: SHA-256 dari `businessId`, `mode`, `kind`, `question` ternormalisasi, `period`, `entityId`, `dataFingerprint`, `metrics`, `risks`, `scenarios`, `ingredients`, `products`, 4 turn `conversationHistory`, `AI_PROMPT_VERSION`, `providerMode`, dan `model`.
- **TTL**: `scenario_comparison` 10 menit, `risk_explanation` & `health_analysis` 5 menit, `general_qa` 3 menit (maks 200 entri LRU).
- **Aturan Ketat**: Tidak pernah meng-cache `rule_fallback` / error; tidak pernah berbagi cache lintas profil; otomatis invalid saat `dataFingerprint` atau angka metrik berubah; mendukung pembersihan per profil via `POST /api/ai/cache/clear` saat pengguna menghapus riwayat percakapan.

### B. Request Deduplication (`AiRequestDeduplicator`)
- Menggabungkan (*coalesce*) beberapa request identik yang datang bersamaan saat request pertama masih *in-flight* agar hanya mengirim **1 request upstream** ke Gemini.
- Di frontend, `aiInflightRef` juga mencegah *double-click* dan *multiple submission*.

### C. Rate Limiting Terkonfigurasi (`AiQuotaLimiter`)
- Variabel environment:
  - `AI_RATE_LIMIT_RPM` (default konservatif: `10` request/menit)
  - `AI_RATE_LIMIT_RPD` (default konservatif: `400` request/hari, reset harian mengikuti kalender Pacific Time sesuai jadwal reset kuota Google AI Studio)
- Menghitung **percobaan upstream nyata** (termasuk repair retry bila terjadi).
- Bila batas internal tercapai, backend langsung mengembalikan `rule_fallback` yang jujur beserta `retryAfterSec` tanpa memanggil Gemini.

### D. Observability Aman
- Log non-sensitif pada `routes/ai.ts`:
  `[ai.analyze] kind=... status=... cacheHit=... coalesced=... fallbackType=... upstreamAttempts=... durationMs=... promptTokens=... completionTokens=... totalTokens=...`
- **Tidak pernah** mencatat API key, header auth, teks pertanyaan pengguna, atau data bisnis sensitif.

---

## 8. Penanganan Error & Fallback (`GeminiAdapter` & `aiFallback.ts`)

| Kondisi | Retry Upstream | Perilaku | Pesan ke Pengguna |
|---|---|---|---|
| `401` / `403` | 0× | Langsung fallback deterministik | *"Layanan AI sedang tidak tersedia karena konfigurasi akses. Berikut analisis otomatis berdasarkan data usaha Anda."* |
| `429` Sementara | 0× | Hormati header `Retry-After` → fallback | *"Layanan AI sedang mencapai batas penggunaan sementara. Berikut analisis otomatis berdasarkan data usaha Anda."* |
| `429` Kuota Harian Habis (`RESOURCE_EXHAUSTED` / `RPD`) | 0× | Tandai `GEMINI_429_DAILY_QUOTA` → fallback | *"Layanan AI sedang mencapai batas penggunaan harian. Berikut analisis otomatis berdasarkan data usaha Anda."* |
| `404` / `500` / `503` / Network / Empty | 0× | Langsung fallback (tidak di-cache) | *"Layanan AI sedang tidak tersedia. Berikut analisis otomatis berdasarkan data usaha Anda."* |
| Timeout (`AbortError`) | 0× | Langsung fallback | *"Layanan AI membutuhkan waktu terlalu lama. Berikut analisis otomatis berdasarkan data usaha Anda."* |
| JSON/Skema/Validasi Faktual Gagal | Maks 1× (*repair retry* dengan `repairHint`, bila kuota mengizinkan) | Bila percobaan ke-2 tetap gagal → fallback | *"Hasil analisis AI belum sesuai data usaha sehingga dialihkan ke analisis otomatis sederhana."* |
| `AI_ENABLED=false` / Key kosong / `placeholder` | 0× | Langsung fallback (0 panggilan jaringan) | *"Layanan AI belum diaktifkan. Berikut analisis otomatis berdasarkan data usaha Anda."* |

---

## 9. Strategi Privasi & Branding

- **Branding Konsisten**: UI pengguna menampilkan **`Analisis MarginGuard AI`** (saat `mode === 'ai_live'`) dan **`Analisis Otomatis Sederhana`** (saat `mode === 'rule_fallback'`). Nama model (`gemini-3.5-flash-lite`), endpoint provider, API key, dan stack trace **tidak pernah** ditampilkan di UI pengguna biasa.
- **Consent Profil Lokal**: Profil lokal memerlukan centang persetujuan eksplisit (`ai-privacy-consent-checkbox`) sebelum ringkasan metrik dikirim ke layanan AI eksternal. Fitur non-AI tetap bekerja 100% tanpa izin AI.
- **Riwayat Percakapan Opsional**: Default penyimpanan persisten adalah **OFF** (hanya sesi aktif). Jika pengguna mengaktifkan *"Simpan riwayat percakapan di perangkat ini"*, data disimpan terpisah per profil di `marginguard:v2:ai_history:<businessId>` dan benar-benar dihapus dari `localStorage` (+ pembersihan cache backend) saat pengguna menonaktifkan opsi atau menghapus riwayat.
- **Data Free Tier**: Untuk pengujian & demo kompetisi, gunakan data demo/sintetis dan hindari memasukkan data pribadi atau rekening sensitif.

---

## 10. Konfigurasi & Cara Penggantian API Key Secara Manual

Contoh placeholder aman (lihat [backend/.env.example](file:///c:/Users/Hype%20AMD/MARGINGUARD/backend/.env.example); **jangan pernah** menaruh API key asli di repository atau dokumentasi):

```env
AI_PROVIDER_MODE=gemini
AI_ENABLED=true
GEMINI_API_KEY=<ISI_API_KEY_GEMINI_ANDA>
GEMINI_MODEL=gemini-3.5-flash-lite
AI_REQUEST_TIMEOUT_MS=30000
AI_RATE_LIMIT_RPM=10
AI_RATE_LIMIT_RPD=400
```

**Cara Mengganti API Key Secara Manual:**
1. Hentikan proses backend yang sedang berjalan.
2. Buka file lokal `backend/.env` (yang terdaftar di `.gitignore` dan tidak di-commit ke Git).
3. Ganti nilai `GEMINI_API_KEY=` dengan key baru dari Google AI Studio Anda (satu key aktif saja; aplikasi tidak mendukung rotasi multi-key).
4. Sesuaikan `AI_RATE_LIMIT_RPM` dan `AI_RATE_LIMIT_RPD` secara konservatif sesuai kuota akun Anda.
5. Jalankan ulang backend (`npm run dev:backend` atau `npm start --workspace backend`) dan verifikasi status pada `GET /api/ai/health`.

---

## 11. Keterbatasan Deployment Saat Ini

- **Single-Instance In-Memory Cache & Limiter**: `AiResponseCache`, `AiRequestDeduplicator`, dan `AiQuotaLimiter` tersimpan di memori satu proses Node.js. Pada deployment multi-instance / horizontal scaling di masa depan, limiter & cache ini tidak tersinkronisasi secara global antar-instance (memerlukan store bersama seperti Redis).
- **Penyimpanan Data Lokal (LocalStorage)**: Isolasi antarprofil usaha berlaku di sisi klien (`localStorage`) dan **bukan** autentikasi atau isolasi multi-tenant tingkat server.
- **Ketersediaan Layanan Eksternal**: Respons live Gemini bergantung pada ketersediaan endpoint Google Gemini API (pada live smoke test terobservasi 2× transient `GEMINI_HTTP_503` yang ditangani bersih oleh fallback tanpa meng-cache error).
