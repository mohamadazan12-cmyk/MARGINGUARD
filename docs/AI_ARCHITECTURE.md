# MarginGuard â€” AI Architecture & Operations Guide

**Tanggal:** 5 Desember 2026  
**Branding Pengguna:** `MarginGuard AI` / `Asisten Bisnis MarginGuard`  
**Provider Aktif (Backend Only):** Google Gemini API (`AI_PROVIDER_MODE=gemini`, single `GEMINI_API_KEY`, tanpa rotasi multi-akun/multi-key)

---

## 1. Prinsip Arsitektur

1. **Business Engine adalah Sumber Kebenaran Tunggal**: HPP, margin, omzet, laba operasional, arus kas bersih, proyeksi risiko, dan perhitungan Decision Simulator dihitung secara deterministik di [frontend/src/domain/](../frontend/src/domain/types.ts).
2. **AI Sebagai Lapisan Penjelas & Pendamping Keputusan**: `MarginGuard AI` menjelaskan angka hasil mesin bisnis, membantu memahami trade-off, mengurutkan langkah tindak lanjut, dan menjawab pertanyaan kontekstual â€” **tidak pernah** mengubah transaksi, resep, harga jual, atau pengaturan secara otomatis.
3. **Server-Side Isolation**: Kunci API (`GEMINI_API_KEY`) hanya berada di `backend/.env`, tidak pernah masuk bundle frontend, tidak pernah dikirim ke browser, dan tidak pernah dicatat pada log.
4. **On-Demand Only**: AI dipanggil hanya saat pengguna menekan tombol analisis atau mengirim pertanyaan. Tidak ada pemanggilan otomatis saat Dashboard dibuka, halaman berpindah, komponen re-render, sinkronisasi harga, atau pengaturan berubah.

---

## 2. Empat Titik Integrasi Utama AI

| # | Halaman | `kind` | Sumber Konteks Minimum |
|---|---|---|---|
| 1 | **Dashboard** (`DashboardPage.tsx`) | `health_analysis` | Ringkasan keuangan periode terpilih (`revenue`, `estimated_cogs`, `gross_profit`, `weighted_gross_margin_pct`, `operating_expenses`, `operating_profit`, `purchases_cash_out`, `net_cashflow`), status demo/lokal, dan risiko aktif bila ada. |
| 2 | **Profit Risk Radar** (`RiskRadarPage.tsx`) | `risk_explanation` | Hanya risiko yang sedang dibuka (`focusedAlert`), bahan terdampak, dan produk terkait â€” membedakan tegas proyeksi pasar (`hpp_projected`) vs perubahan harga aktual (`hpp_actual`). |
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
  - `summary` (ringkas â‰¤ 700 karakter, jawaban langsung terlebih dahulu)
  - `priority` (`high` | `medium` | `low`)
  - `findings[]` (`title`, `severity`, `metricIds[]` wajib cocok persis dengan `context.metrics`, `reason`)
  - `actions[]` (`type` terbatas pada whitelist rute aplikasi, `label`, `reason`, `priority`)
  - `assumptions[]`, `limitations[]`, `suggestedQuestions[]`
- **Optimasi Token**: `compactTrustedContext` membuang array kosong, riwayat percakapan dibatasi 4 turn terakhir (teks asisten dipotong maks 320 char), dan `maxOutputTokens` disesuaikan dengan kompleksitas `kind` (`1024`â€“`1280`).

---

## 6. Validasi Faktual (`backend/src/services/aiFactValidator.ts`)

Validator tidak pernah dinonaktifkan dan memverifikasi setiap respons model sebelum dikirim ke UI:

1. **Ekstraksi & Skema**: Strip `<think>` / markdown fence â†’ parse JSON â†’ validasi `AiModelRawOutputSchema`.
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
| `401` / `403` | 0Ã— | Langsung fallback deterministik | *"Layanan AI sedang tidak tersedia karena konfigurasi akses. Berikut analisis otomatis berdasarkan data usaha Anda."* |
| `429` Sementara | 0Ã— | Hormati header `Retry-After` â†’ fallback | *"Layanan AI sedang mencapai batas penggunaan sementara. Berikut analisis otomatis berdasarkan data usaha Anda."* |
| `429` Kuota Harian Habis (`RESOURCE_EXHAUSTED` / `RPD`) | 0Ã— | Tandai `GEMINI_429_DAILY_QUOTA` â†’ fallback | *"Layanan AI sedang mencapai batas penggunaan harian. Berikut analisis otomatis berdasarkan data usaha Anda."* |
| `404` / `500` / `503` / Network / Empty | 0Ã— | Langsung fallback (tidak di-cache) | *"Layanan AI sedang tidak tersedia. Berikut analisis otomatis berdasarkan data usaha Anda."* |
| Timeout (`AbortError`) | 0Ã— | Langsung fallback | *"Layanan AI membutuhkan waktu terlalu lama. Berikut analisis otomatis berdasarkan data usaha Anda."* |
| JSON/Skema/Validasi Faktual Gagal | Maks 1Ã— (*repair retry* dengan `repairHint`, bila kuota mengizinkan) | Bila percobaan ke-2 tetap gagal â†’ fallback | *"Hasil analisis AI belum sesuai data usaha sehingga dialihkan ke analisis otomatis sederhana."* |
| `AI_ENABLED=false` / Key kosong / `placeholder` | 0Ã— | Langsung fallback (0 panggilan jaringan) | *"Layanan AI belum diaktifkan. Berikut analisis otomatis berdasarkan data usaha Anda."* |

---

## 9. Strategi Privasi & Branding

- **Branding Konsisten**: UI pengguna menampilkan **`Analisis MarginGuard AI`** (saat `mode === 'ai_live'`) dan **`Analisis Otomatis Sederhana`** (saat `mode === 'rule_fallback'`). Nama model (`gemini-3.5-flash-lite`), endpoint provider, API key, dan stack trace **tidak pernah** ditampilkan di UI pengguna biasa.
- **Consent Profil Lokal**: Profil lokal memerlukan centang persetujuan eksplisit (`ai-privacy-consent-checkbox`) sebelum ringkasan metrik dikirim ke layanan AI eksternal. Fitur non-AI tetap bekerja 100% tanpa izin AI.
- **Riwayat Percakapan Opsional**: Default penyimpanan persisten adalah **OFF** (hanya sesi aktif). Jika pengguna mengaktifkan *"Simpan riwayat percakapan di perangkat ini"*, data disimpan terpisah per profil di `marginguard:v2:ai_history:<businessId>` dan benar-benar dihapus dari `localStorage` (+ pembersihan cache backend) saat pengguna menonaktifkan opsi atau menghapus riwayat.
- **Data Free Tier**: Untuk pengujian & demo kompetisi, gunakan data demo/sintetis dan hindari memasukkan data pribadi atau rekening sensitif.

---

## 10. Konfigurasi & Cara Penggantian API Key Secara Manual

Contoh placeholder aman (lihat [backend/.env.example](../backend/.env.example); **jangan pernah** menaruh API key asli di repository atau dokumentasi):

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

- **Single-Instance vs Persistence**: `AiResponseCache` dan `AiRequestDeduplicator` berjalan di memori per proses Node.js, sedangkan kuota akun (`20/hari` WIB via `ai_daily_usage`), kuota sesi Mode Demo (`5/hari` WIB via `ai_demo_session_usage`), rate limit demo (`2 RPM` via `demo_session_rpm`), dan plafon global demo (`50/hari` WIB via `demo_global_rpd`) tersimpan persisten di PostgreSQL Supabase (Migrasi `0005`).
- **Penyimpanan Data Lokal (LocalStorage)**: Isolasi antarprofil usaha Mode Demo berlaku di sisi klien (`localStorage`) dan **bukan** autentikasi multi-tenant tingkat server.
- **Ketersediaan Layanan Eksternal**: Respons live Gemini bergantung pada ketersediaan endpoint Google Gemini API (`gemini-3.5-flash-lite`). Bila provider sibuk, timeout, atau kuota habis, aplikasi turun ke `rule_fallback` deterministik lokal tanpa meng-cache error dan tanpa memotong kuota pengguna.

---

## 12. Kebijakan Privasi, Data Minimization & Kuota Mode Demo (Terkonsolidasi)

- **Fail-Closed Policy (`AI_DATA_POLICY`)**:
  - `demo_only` *(default aman di template)*: AI eksternal hanya diizinkan untuk profil demo sintetis (`demo-putra`, `demo-rani`); data usaha nyata (`mode: 'local'`) dijawab lokal (`0` panggilan keluar).
  - `production`: Diaktifkan setelah penyedia & ketentuan privasi memenuhi syarat; tetap mewajibkan JWT terverifikasi, kepemilikan `businessId` di DB, dan opt-in eksplisit `privacy_consents.ai_external_processing = true` di Supabase.
- **Data Minimization & Anti-PII**: `minimizeAiRequestPayload()` hanya mengirim ringkasan metrik allowlist (tanpa email, token, API key, nama pemasok, atau daftar transaksi mentah). `redactSensitiveText()` menyamarkan pola token, email, nomor HP, NIK, dan kata sandi, sementara `detectPromptInjection()` menahan pola injeksi instruksi sebelum request keluar.
- **Perlindungan Anti-Bypass Mode Demo**:
  - Cookie `HttpOnly; SameSite=Lax` (`mg_demo_sid`) bertandatangan HMAC-SHA256 + header `X-MG-Demo-Session`.
  - Batas per sesi `5/hari` WIB (`AI_DEMO_DAILY_SESSION_QUOTA=5`), `2 RPM` (`AI_DEMO_RATE_LIMIT_RPM=2`), guard cookieless berbasis IP (`5/hari`, `6 RPM`), dan plafon global Mode Demo `50/hari` WIB (`AI_DEMO_GLOBAL_RPD=50`) dengan reservasi atomik tahan race condition.
  - Mode Demo terpisah penuh dari kuota akun terverifikasi (`AI_DAILY_USER_QUOTA=20` per hari WIB).
- **Atribusi AI**: Seluruh respons AI dilabeli transparan (*Analisis MarginGuard AI* vs *Analisis Otomatis Sederhana*), menyertakan asumsi dan keterbatasan, dan **tidak pernah** mengubah catatan transaksi atau perhitungan HPP deterministik.
