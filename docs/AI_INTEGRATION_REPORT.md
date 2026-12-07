# MarginGuard — AI Integration Report (Phase 1 Completion)

**Tanggal:** 5 Desember 2026  
**Tim:** MUDAY  
**Workspace:** `MARGINGUARD` (npm workspaces: `backend`, `frontend`, `e2e`)  
**Status:** **READY FOR PHASE 2 (Integrasi AI Live Selesai & Terverifikasi)**

---

## 1. Executive Summary

Integrasi AI final MarginGuard telah berhasil diselesaikan, menggantikan mode placeholder sementara (`deferred_placeholder`) dengan koneksi live ke gateway OpenAI-compatible (`https://bansos.gratis/v1`) menggunakan model `deepseek-v4.1-flash-1017` melalui arsitektur backend-only `AiProviderAdapter`.

Pencapaian utama berbasis bukti aktual:
- **Live AI End-to-End Terverifikasi**: Seluruh **6/6 live AI smoke tests** (Putra baseline health, Putra konfirmasi harga beli aktual Rp44.000/kg, Putra market shock +20% projected vs actual, Putra Scenario Lab Rp13.000×55, Bu Rani profit +Rp90.000 vs cashflow −Rp80.000, serta profil lokal kosong) berhasil mengembalikan `HTTP 200` dengan `mode: "ai_live"` dan `model: "deepseek-v4.1-flash-1017"`, **0 critical failure**, serta terverifikasi langsung melalui browser live UI (`Analisis AI (deepseek-v4.1-flash-1017) • 13.0 dtk`).
- **Anti-Halusinasi & Grounding Ketat**: Seluruh perhitungan HPP, margin, dampak risiko, laba operasional, arus kas, dan skenario tetap 100% dikerjakan oleh domain engine deterministik (`frontend/src/domain/*`). Backend memvalidasi keluaran model dengan `aiFactValidator.ts` (pengecekan skema Zod, referensi `metricIds`, nominal Rupiah terhadap trusted pool, serta polaritas laba/arus kas) sebelum diteruskan ke UI.
- **Keamanan, Privasi & Resiliensi**: `AI_API_KEY` hanya dibaca di backend dari `backend/.env` (ter-ignore oleh `.gitignore`), **0 temuan secret** pada `frontend/dist/assets/*` maupun server logs, `npm audit` = **0 vulnerabilities**, mekanisme persetujuan privasi eksplisit + data minimization aktif untuk profil lokal, rate limiter + concurrency limiter aktif, dan rule-based fallback transparan menangani 401/403/404/429/5xx/timeout/invalid JSON tanpa merusak fitur non-AI.
- **Verifikasi Penuh**: `lint` PASS, `typecheck` PASS, **14/14** backend tests PASS, **28/28** frontend tests PASS (**95,86% branch coverage** pada `aiContextBuilder.ts`, **92,89% statement / 84,44% branch** pada seluruh `frontend/src/domain/**`), **10/10** Playwright E2E PASS (desktop 1440px + mobile 390px), dan `build` PASS.

---

## 2. Initial Conditions

Sebelum fase integrasi AI final dimulai:
- Aplikasi MarginGuard telah menyelesaikan Phase 1 Core Engineering & Stabilization (41/45 PRD test cases PASS, 0 npm vulnerabilities, Food Price API `https://harga-pangan.fly.dev` terverifikasi live).
- Fitur AI (`F09` / `T34`) berada dalam status `deferred_placeholder` dengan `AI_PROVIDER_MODE=placeholder` yang mengembalikan fallback aturan deterministik tanpa panggilan model eksternal.
- File `backend/.env` telah dikonfigurasi secara lokal oleh pengguna dengan kunci environment: `PORT`, `FOOD_PRICE_API_BASE_URL`, `MARKET_REQUEST_TIMEOUT_MS`, `AI_PROVIDER_MODE=openai-compatible`, `AI_ENABLED=true`, `AI_BASE_URL=https://bansos.gratis/v1`, `AI_API_KEY` (terisi, panjang 51 karakter — tidak pernah dibaca mentah ke log/output), `AI_MODEL=deepseek-v4.1-flash-1017`, dan `AI_REQUEST_TIMEOUT_MS=30000`.
- `docs/PRD.md` tetap utuh tanpa perubahan (SHA-256: `24EAF5CFDEE718D5BFD032191452A70788008095978AF052A344A49372BEF328`).

---

## 3. Provider Configuration (Tanpa Secret)

Konfigurasi diaktifkan melalui `backend/.env` (ter-ignore Git) dan didokumentasikan tanpa kredensial di `backend/.env.example`:

| Variabel Environment | Nilai Contoh / Aktif (Non-Secret) | Keterangan |
|---|---|---|
| `AI_PROVIDER_MODE` | `openai-compatible` | Mode provider (`placeholder` \| `openai-compatible` \| `gemini`) |
| `AI_ENABLED` | `true` (default `false` di `.env.example`) | Sakelar eksplisit aktivasi panggilan AI eksternal |
| `AI_BASE_URL` | `https://bansos.gratis/v1` | Base URL gateway OpenAI-compatible (dikonfigurasi server-only; tidak pernah menerima input pengguna) |
| `AI_API_KEY` | `<REDACTED — server-only secret>` | Hanya disimpan di `backend/.env`, dikirim lewat header `Authorization: Bearer` |
| `AI_MODEL` | `deepseek-v4.1-flash-1017` | Model ID yang diteruskan pada body `/chat/completions` |
| `AI_REQUEST_TIMEOUT_MS` | `30000` | Timeout per permintaan upstream via `AbortController` (wajib ≥20–30 dtk untuk reasoning overhead model) |

> Validasi environment pada `backend/src/config/env.ts` dipisahkan antara variabel non-AI dan variabel AI. Jika konfigurasi AI invalid atau API key kosong, backend **tidak crash** — fitur non-AI (Health, Market Price API) tetap berjalan penuh sementara AI otomatis turun ke status `missing_config` / fallback deterministik.

---

## 4. Provider Connectivity Results

Pengujian konektivitas dilakukan langsung dari backend/Node.js menggunakan kredensial pada `backend/.env` tanpa mengekspos kunci:

| Uji Konektivitas | Endpoint | HTTP Status | Latency Aktual | Hasil |
|---|---|---:|---:|---|
| Daftar Model | `GET https://bansos.gratis/v1/models` | `200 OK` | `220 ms` | Mengembalikan 9 model; mengonfirmasi keberadaan `deepseek-v4.1-flash-1017` |
| Chat Completion Minimal | `POST https://bansos.gratis/v1/chat/completions` | `200 OK` | `13.559 ms` | Mengembalikan `"MarginGuard AI Connected"`, `finish_reason: "stop"`, `model: "deepseek-v4.1-flash-1017"` (41 `reasoning_tokens` / 54 `completion_tokens`) |
| Probe Cepat Beruntun | `POST https://bansos.gratis/v1/chat/completions` | `429 Too Many Requests` | `213 ms` | Mengonfirmasi gateway memberlakukan pembatasan RPM jendela pendek |

---

## 5. Model ID yang Digunakan

- **Gateway Endpoint**: `https://bansos.gratis/v1` (OpenAI-compatible third-party gateway)
- **Model ID Terkonfigurasi & Dilaporkan Gateway**: `deepseek-v4.1-flash-1017`
- **Catatan Transparansi**: MarginGuard melaporkan secara jujur bahwa permintaan dilayani melalui gateway OpenAI-compatible (`https://bansos.gratis/v1`) dengan model ID `deepseek-v4.1-flash-1017` sebagaimana dikembalikan oleh respons gateway. MarginGuard **tidak mengklaim** bahwa endpoint tersebut merupakan hosting resmi langsung dari DeepSeek.

---

## 6. API Compatibility dan Keterbatasan

Observasi teknis dari pengujian aktual terhadap gateway `https://bansos.gratis/v1`:
1. **Format OpenAI Chat Completions**: Kompatibel dengan `POST /v1/chat/completions` (`messages`, `model`, `temperature`, `max_tokens`) dan `Authorization: Bearer <token>`.
2. **Overhead `reasoning_tokens`**: Model `deepseek-v4.1-flash-1017` menghasilkan `reasoning_tokens` internal sebelum token jawaban JSON final (41 reasoning tokens bahkan untuk balasan 3 kata; total `completion_tokens` 860–1.777 pada respons JSON terstruktur). Oleh karena itu:
   - `max_tokens` disetel ke `2048` agar JSON terstruktur tidak pernah terpotong oleh reasoning internal.
   - `AI_REQUEST_TIMEOUT_MS` disarankan `30000` ms (30 detik).
3. **Pembatasan Rate Limit Jendela Pendek (`HTTP 429`)**: Gateway menolak permintaan beruntun terlalu cepat dengan `HTTP 429`. Adapter menangani ini tanpa retry storm (0 retry pada 429, langsung fallback aturan + meneruskan `retryAfterSec` bila tersedia).
4. **Prompt Token Accounting Gateway**: Respons live mencatat `prompt_tokens` ~9.995–10.470 walaupun payload konteks MarginGuard + system prompt hanya ~1.500–2.000 token — mengindikasikan adanya prefix/accounting sisi gateway yang berada di luar kendali aplikasi.
5. **Structured Output Parsing**: Untuk kompatibilitas maksimal lintas gateway OpenAI-compatible (yang tidak selalu mendukung `response_format: { type: "json_schema" }`), sistem menggunakan instruksi JSON ketat di system prompt + ekstraksi JSON aman (`strip <think>`, markdown fence stripping, brace matching tanpa `eval`) + validasi Zod ketat + maksimal 1 bounded repair retry khusus untuk error JSON/validasi.

---

## 7. Architecture

```mermaid
flowchart LR
  UI["React UI (Dashboard, Risk Radar, Simulator, AI Analyst, Settings)"] --> Builder["aiContextBuilder.ts (Pure Deterministic Context + Suggested Questions)"]
  Builder --> Provider["AppProvider (Profile Epoch, Consent Guard, Inflight Dedup, Bounded Chat History)"]
  Provider --> ApiClient["apiClient.ts (POST /api/ai/analyze & GET /api/ai/health + Zod)"]
  ApiClient --> Middleware["Express Middlewares (Helmet, 32KB Guard, Per-IP/Global Rate Limit, Concurrency Cap)"]
  Middleware --> Route["routes/ai.ts (AiAnalyzeRequestSchema Validation)"]
  Route --> Adapter["AiProviderAdapter (OpenAiCompatibleAdapter / GeminiAdapter / Placeholder)"]
  Adapter --> Prompts["aiPrompts.ts (23-Rule System Prompt)"]
  Adapter --> Gateway["OpenAI-Compatible Gateway (/chat/completions)"]
  Gateway --> Validator["aiFactValidator.ts (JSON Extract + Zod + MetricId + Rupiah Grounding + Polarity)"]
  Validator -->|"Valid"| LiveOut["mode: ai_live"]
  Validator -->|"Invalid after 1 bounded repair / Upstream error"| Fallback["aiFallback.ts (mode: rule_fallback)"]
```

Komponen kunci:
- **Provider-agnostic interface**: `backend/src/adapters/aiProvider.ts` (`AiProviderAdapter`, `AiHealthSnapshot`, `createAiProviderFromEnv`).
- **OpenAI-compatible adapter**: `backend/src/adapters/openAiCompatibleAdapter.ts`.
- **Legacy Gemini compatibility**: `backend/src/adapters/geminiAdapter.ts` (diselaraskan dengan kontrak `AiProviderAdapter`).
- **System prompt modular**: `backend/src/services/aiPrompts.ts`.
- **Grounding & fact validator**: `backend/src/services/aiFactValidator.ts`.
- **Deterministic fallback**: `backend/src/services/aiFallback.ts`.
- **Pure frontend context builder**: `frontend/src/domain/aiContextBuilder.ts`.

---

## 8. Implemented AI Capabilities

Seluruh fitur AI pada PRD (`F09`) dan spesifikasi Phase 1 telah terhubung ke arsitektur live AI:

| Fitur | Entry Point UI | `kind` Payload | Status |
|---|---|---|---|
| **Feature A — AI Business Analyst** | `/app/asisten` | `health_analysis` / `general_qa` | **PASS (Live Verified)** |
| **Feature B — Profit Risk Explanation** | `/app/risiko` ("Jelaskan Risiko Ini") & `/app/asisten` | `risk_explanation` | **PASS (Live Verified)** |
| **Feature C — Financial Health Analysis** | `/app` ("Analisis Kesehatan dengan AI") & `/app/asisten` | `health_analysis` | **PASS (Live Verified)** |
| **Feature D — Scenario Lab Analysis** | `/app/simulasi` ("Bandingkan dengan AI") | `scenario_comparison` | **PASS (Live Verified)** |
| **Feature E — Context-Aware Business Chat** | `/app/asisten` (bounded history maks 6 turns / 4 pertukaran per profil, follow-up, clear confirmation) | `general_qa` / contextual | **PASS (E2E + Live Verified)** |
| **Intelligent Suggested Questions** | `/app/asisten` (aturan deterministik 0 kuota AI) + pertanyaan lanjutan dari respons AI | Deterministic rules + AI follow-ups | **PASS (Unit + E2E Verified)** |

---

## 9. Context Builder

`frontend/src/domain/aiContextBuilder.ts` adalah modul murni deterministik (0 ketergantungan React/DOM/network):
- **Profile Isolation Ketat**: Seluruh bahan, entri harga, alert, dan skenario difilter ketat berdasarkan `business.id`. Pengujian unit memverifikasi tidak ada data Bu Rani yang bocor ke konteks Putra (atau sebaliknya).
- **Data Minimization**: Hanya mengirim ringkasan terhitung yang relevan (`metrics <= 25`, `products <= 10`, `ingredients <= 15`, `risks <= 5`, `scenarios <= 4`, `assumptions <= 10`, `dataWarnings <= 10`). Tidak pernah mengirim nama pemasok (`supplier`), catatan pribadi, API key, atau dump `localStorage`.
- **Null Preservation**: Data yang belum ada (misalnya profil lokal tanpa transaksi penjualan) dikirim sebagai `null` dengan `dataAvailability.hasSales = false`, tidak pernah diubah menjadi `0` palsu.
- **Explicit Data Basis**: Setiap metrik diberi label `basis: 'actual' | 'projected' | 'reference' | 'simulation'` agar model dan pengguna tidak mencampur harga referensi pasar dengan harga beli aktual, maupun skenario dengan transaksi nyata.
- **Deterministic Suggested Questions**: `buildDeterministicSuggestedQuestions` menghasilkan hingga 4 saran pertanyaan kontekstual (alert aktif, margin di bawah target, laba positif vs kas negatif, skenario tersimpan, atau profil kosong) menggunakan **0 request AI**.

---

## 10. Grounding Mechanism

Untuk mencegah halusinasi angka (persyaratan kritis):
1. **Zero Model Arithmetic Replacement**: Seluruh angka HPP, margin, dampak risiko, laba operasional, arus kas, dan break-even tetap dihitung oleh domain engine (`hpp.ts`, `finance.ts`, `riskRadar.ts`, `simulator.ts`).
2. **Deterministic Metric Chips di UI**: `AiAnalysisResultView` merender nilai angka metrik langsung dari objek `context.metrics` berdasarkan `metricIds` yang telah divalidasi — bukan hanya teks bebas model.
3. **Trusted Rupiah Pool Validation (`aiFactValidator.ts`)**:
   - Membangun himpunan nominal Rupiah yang sah dari `context.metrics`, selisih antar-metrik kontekstual, harga produk/bahan, dampak risiko (termasuk ekstrapolasi ×30 hari), subtotal deterministik skenario (`sellingPrice * dailyVolume`, `hpp * dailyVolume`, `grossProfit`, `delta * 30`), serta angka eksplisit di pertanyaan/asumsi/peringatan.
   - Mengekstrak seluruh klaim nominal `Rp...` (termasuk format `Rp6.700`, `Rp 28.500`, `Rp24 ribu`, `Rp1,5 juta`) dari `summary`, `findings`, dan `actions`. Nominal di luar pool tepercaya langsung ditolak.
4. **MetricId Existence Validation**: Setiap `metricId` pada `findings` wajib eksis dalam `context.metrics`.
5. **Polarity Contradiction Guard**: Mendeteksi kontradiksi arah finansial (misalnya mengklaim arus kas positif saat `net_cashflow < 0`).

---

## 11. Structured Output Validation

Skema `AiModelRawOutputSchema` & `AiAnalyzeResponseSchema` (`backend/src/schemas/ai.ts`) menggunakan **Zod v4**:
- Ekstraksi JSON aman melalui `extractJsonObject()` (menghapus blok `<think>...</think>`, membersihkan markdown code fences, mengambil blok `{...}` pertama tanpa `eval`).
- Memvalidasi field wajib (`summary`, `findings`, `actions`, `assumptions`, `limitations`), enum (`priority`, `severity`, `action.type`), batas panjang string, dan batas jumlah array.
- Menolak `metricIds` tak dikenal, nominal Rupiah tak berdasar, atau kontradiksi polaritas.
- **Bounded Repair Retry**: Jika output model gagal parsing JSON atau gagal grounding pada percobaan pertama, adapter menjalankan **maksimal 1 kali** panggilan perbaikan dengan instruksi spesifik. Jika percobaan kedua tetap tidak valid, sistem langsung beralih ke `rule_fallback` — tidak ada retry tak terbatas.

---

## 12. Security

Pengamanan yang diterapkan dan diverifikasi:
- **Backend-Only Secret**: `AI_API_KEY` hanya ada di `backend/.env` (ter-ignore di `.gitignore`). Hasil pemindaian bundle `frontend/dist/*`: **0 temuan** (`DIST_SECRET_HITS=0`).
- **Log Sanitization**: Logging backend hanya mencetak `kind`, `mode`, `provider`, dan `durationMs`. Hasil pemindaian log server pada seluruh uji live & browser: **`logLeakDetected: false`**. Header `Authorization` tidak pernah dicatat atau dikembalikan ke klien.
- **No Arbitrary Outbound URL**: `AI_BASE_URL` hanya dari env server; input pengguna tidak dapat mengubah tujuan request outbound.
- **Defense-in-Depth Express**: `helmet`, CORS lokal terkonfigurasi, JSON body limit `32 KB` (`413 PAYLOAD_TOO_LARGE`), validasi Zod (`400 INVALID_AI_REQUEST` & `INVALID_JSON`), rate limiter per-IP (10 req/menit) & global (30 req/menit) (`429 RATE_LIMIT_EXCEEDED`), serta global concurrency cap (`max 5` in-flight, `429 CONCURRENCY_LIMIT_EXCEEDED`).
- **Prompt Injection Defense**: Data pengguna dibungkus sebagai data JSON terstruktur (bukan instruksi sistem), system prompt menolak override peran/permintaan secret, dan **isolasi arsitektural** menjamin model tidak memiliki tool/akses filesystem, shell, env, maupun kemampuan memutasi state usaha.
- **XSS Prevention**: Seluruh respons model dirender sebagai teks React biasa (tidak menggunakan `dangerouslySetInnerHTML` atau raw HTML).
- **Dependency Security**: `npm audit` menghasilkan **`found 0 vulnerabilities`**.

---

## 13. Privacy

- **Pemberitahuan & Persetujuan Eksplisit**: Pada `/app/asisten` dan `/app/pengaturan`, pengguna diberitahu secara transparan bahwa ringkasan metrik profil aktif diproses oleh penyedia AI eksternal.
- **Opt-In Wajib untuk Profil Lokal (`mode === 'local'`)**: Permintaan AI dari profil usaha nyata/lokal diblokir sampai pengguna menyetujui secara eksplisit (`marginguard:v2:ai_external_consent`). Profil demo sintetis (`mode === 'demo'`) menampilkan pemberitahuan transparan bahwa data bersifat sintetis.
- **Non-AI Tetap Penuh Tanpa Persetujuan**: Dashboard, HPP Engine, Market Monitoring, Profit Risk Radar, Keuangan, dan Decision Simulator tetap berjalan 100% lokal tanpa persetujuan maupun koneksi AI.
- **Kejujuran Kebijakan Pihak Ketiga**: Aplikasi tidak mengklaim kebijakan zero-retention atau sertifikasi privasi tertentu dari gateway pihak ketiga tanpa bukti.

---

## 14. Fallback Handling

Rule-based fallback deterministik (`backend/src/services/aiFallback.ts`) teruji dan aktif pada seluruh kondisi gagal:
- `AI_ENABLED=false` (`disabled`)
- API key / URL / model tidak lengkap atau config env invalid (`missing_config`)
- `AI_PROVIDER_MODE=placeholder` (`deferred_placeholder`)
- HTTP `401`, `403`, `404`, `429` (termasuk parsing header `Retry-After` menjadi `retryAfterSec`), `5xx`
- Network error / `AbortError` timeout
- Body kosong, malformed JSON, invalid Zod schema, atau gagal validasi fakta bisnis

Transparansi UI:
- Hasil model asli diberi badge hijau **`Analisis AI (deepseek-v4.1-flash-1017)`** beserta durasi aktual.
- Hasil fallback diberi badge amber **`Analisis Berbasis Aturan (Fallback)`** beserta alasan yang disanitasi dan petunjuk tunggu (`retryAfterSec`) jika terkena 429.
- `/api/ai/health` membedakan secara jujur antara **`Konfigurasi AI tersedia (belum diverifikasi)`** (`configured_unverified`) dengan **`Koneksi AI terakhir berhasil diverifikasi`** (`available`) dan **tidak pernah** menghabiskan kuota AI eksternal saat halaman dimuat.

---

## 15. Live Request Latency

Hasil latensi aktual (tidak dikarang) dari eksekusi live `POST /api/ai/analyze` ke `https://bansos.gratis/v1` (`deepseek-v4.1-flash-1017`):

| Pengujian Live | Provider Latency (`latencyMs`) | Completion Tokens | Total Tokens | Status |
|---|---:|---:|---:|---|
| Smoke 1 — Putra Kondisi Usaha | `23.240 ms` | 1.777 | 11.999 | `ai_live` |
| Smoke 2 — Putra Konfirmasi Rp44k/kg | `17.728 ms` | 1.381 | 11.800 | `ai_live` (setelah 1× 429 cooldown) |
| Smoke 3 — Putra Shock Pasar +20% | `18.459 ms` | 1.714 | 12.184 | `ai_live` |
| Smoke 4 — Putra Scenario Lab | `11.280 ms` | 1.023 | 11.291 | `ai_live` |
| Smoke 5 — Bu Rani Profit vs Kas | `10.224 ms` | 1.378 | 11.598 | `ai_live` |
| Smoke 6 — Profil Lokal Kosong | `9.841 ms` | 860 | 10.855 | `ai_live` |
| Browser UI Live Check — Putra Health | `13.000 ms` (13.0 dtk di UI) | — | — | `ai_live` |

- **Rentang Latensi Live (Baseline 6 Kasus)**: `9.84 s – 23.24 s` (rata-rata `15.13 s`, median `14.50 s`).
- **Hasil Pasca-Optimasi Prompt & Konteks (3 Kasus Pembanding Identik)**: Rata-rata turun dari **`17.31 s` → `11.62 s` (`−32,8%`)** dengan penghematan deterministik `355–419` prompt tokens per panggilan dan penambahan tombol pembatalan (`ai-cancel-btn`); lihat detail perbandingan di [PERFORMANCE_REPORT.md](file:///c:/Users/Hype%20AMD/MARGINGUARD/docs/PERFORMANCE_REPORT.md).
- **Kesesuaian Timeout**: Seluruh permintaan berada di bawah `AI_REQUEST_TIMEOUT_MS=30000`.

---

## 16. Automated Test Results

Seluruh automated test memakai deterministic mock (0 konsumsi kuota live):

| Perintah | Status | Detail Aktual |
|---|---|---|
| `npm run lint` | **PASS** | 0 errors, 0 warnings (`backend` + `frontend`) |
| `npm run typecheck` | **PASS** | `tsc --noEmit` strict + `noUncheckedIndexedAccess` lulus di kedua workspace |
| `npm run test --workspace backend` | **PASS** | 2 test files, **14/14 passed** (`ai.test.ts`: 8 tests, `market.test.ts`: 6 tests) |
| `npm run test --workspace frontend -- --coverage` | **PASS** | 4 test files, **28/28 passed** (`units-and-hpp`: 10, `finance-risk-simulator`: 6, `ai-context`: 4, `repository-and-isolation`: 8) |
| `npm run test:e2e` | **PASS** | **10/10 Playwright E2E passed** (5 desktop 1440px + 5 mobile 390px, 0 uncaught pageerror) |
| `npm run build` | **PASS** | `backend/dist/` & `frontend/dist/` sukses |
| `npm audit` | **PASS** | **`found 0 vulnerabilities`** |

---

## 17. Live Smoke Test Results

Dieksekusi melalui built backend (`node backend/dist/index.js`) membaca `backend/.env` asli:

| # | Pertanyaan Live (Section 32) | Profil & Konteks | Mode | Model | Latency | Hasil |
|---|---|---|---|---|---:|---|
| 1 | `"Bagaimana kondisi usaha saya?"` | Putra baseline (omzet Rp720k, HPP Rp390k, laba ops Rp280k, kas Rp670k, margin 45,83%) | `ai_live` | `deepseek-v4.1-flash-1017` | 23,24 dtk | **PASS** — seluruh angka persis, memisahkan laba vs kas, menyebut Mode Demo |
| 2 | `"Kenapa margin Mi Ayam Original menurun?"` | Putra Test B (konfirmasi beli Rp44k/kg → HPP Rp6.700, margin 44,17%, −Rp200/porsi, −Rp12k/hari) | `ai_live` | `deepseek-v4.1-flash-1017` | 17,73 dtk | **PASS** — akurat membedakan harga beli aktual Rp44k vs referensi pasar Rp48k; percobaan 1 juga membuktikan fallback 429 bersih |
| 3 | `"Apa dampak kenaikan harga ayam terhadap keuntungan?"` | Putra Test A (shock pasar +20% → Rp48k/kg, proyeksi HPP Rp6.900, 42,50%, −Rp24k/hari, HPP aktual tetap Rp6.500) | `ai_live` | `deepseek-v4.1-flash-1017` | 18,46 dtk | **PASS** — secara eksplisit menyatakan proyeksi vs HPP aktual Rp6.500 belum berubah |
| 4 | `"Bagaimana hasil simulasi menaikkan harga jual?"` | Putra Test C (baseline Rp268k vs skenario Rp13k×55 = Rp296.5k, +Rp28.5k, min vol 51) | `ai_live` | `deepseek-v4.1-flash-1017` | 11,28 dtk | **PASS** — menjelaskan trade-off volume 55 porsi & batas min 51 porsi tanpa menjamin kenaikan laba |
| 5 | `"Kenapa usaha saya untung tetapi arus kas negatif?"` | Bu Rani (omzet Rp200k, HPP Rp80k, laba kotor Rp120k, opex Rp30k, laba ops Rp90k, stok tunai Rp250k, kas −Rp80k) | `ai_live` | `deepseek-v4.1-flash-1017` | 10,22 dtk | **PASS** — menjelaskan akurat pemisahan pembelian persediaan tunai vs HPP terjual |
| 6 | `"Apa rekomendasi untuk usaha yang belum mempunyai data penjualan?"` | Profil lokal kosong (`revenue: null`, `hasSales: false`, `hasProducts: false`) | `ai_live` | `deepseek-v4.1-flash-1017` | 9,84 dtk | **PASS** — mengakui `null` = data belum tersedia (bukan omzet nol), menyarankan input bahan/resep/penjualan |

Transisi Health Check:
- Sebelum live smoke: `status: "configured_unverified"`, `providerReachable: null`, `lastVerifiedAt: null`.
- Sesudah live smoke: `status: "available"`, `providerReachable: true`, `lastVerifiedAt: "2026-12-05T08:19:07.184Z"`, `lastLatencyMs: 9841`.

---

## 18. AI Quality Evaluation

Evaluasi seluruh 6 respons live berdasarkan 8 kriteria (Section 26):

| Kriteria | Hasil Observasi Aktual (6 Kasus Live) | Penilaian |
|---|---|---|
| **A. Context Relevance** | Semua 6 respons langsung menjawab konteks usaha aktif (Putra / Bu Rani / Profil Kosong) tanpa topik melenceng. | **Strong (6/6)** |
| **B. Numerical Accuracy** | 100% angka sesuai business engine & lolos `aiFactValidator` (0 angka halusinasi; pada Smoke 3 model menulis `42,5%` setara `42,50%`). | **Strong (6/6)** |
| **C. Actionability** | Rekomendasi realistis bagi UMKM kuliner (konfirmasi nota pemasok, cek pemakaian resep, tinjau arus kas, uji volume di Scenario Lab). | **Good (6/6)** |
| **D. Clarity** | Bahasa Indonesia ringkas, terstruktur (ringkasan + temuan + tindakan + asumsi + keterbatasan), mudah dibaca di desktop & mobile. | **Strong (6/6)** |
| **E. Data Transparency** | Secara konsisten menyebut status Mode Demo, perbedaan referensi pasar vs harga aktual, dan simulasi vs transaksi nyata. | **Strong (6/6)** |
| **F. Uncertainty Handling** | Pada Smoke 6 secara eksplisit menulis: *"Nilai omzet periode ini null... Ini berarti omzet belum diketahui, bukan berarti omzetnya nol."* | **Strong (6/6)** |
| **G. Profile Isolation** | 0 kebocoran profil pada seluruh smoke test, unit test, dan browser E2E (termasuk pembatalan in-flight saat pindah profil). | **Strong (6/6)** |
| **H. Robustness** | Teruji terhadap 429 aktual (Smoke 2 attempt 1), input kosong, payload >32KB, prompt >800 char, invalid JSON, serta prompt injection. | **Good** (dibatasi RPM gateway untuk burst cepat) |

**Critical Failures**: **0** (tidak ada salah hitung HPP, tidak ada pencampuran laba vs cash flow, tidak ada klaim proyeksi sebagai aktual, tidak ada harga pasar karangan, tidak ada kebocoran secret/profil, tidak ada mutasi data otomatis, tidak ada fallback disamarkan sebagai AI).

---

## 19. Bug Fixes (Ditemukan & Diperbaiki Selama Integrasi AI)

1. **`BUG-AI-01` — TypeScript strict `undefined` guard pada `aiFactValidator.ts` & duplikasi `runAiAnalysis` pada `AppProvider.tsx`**: Memperketat pengecekan `typeof ing.marketReferencePriceRp === 'number'` dan menghapus deklarasi ganda `runAiAnalysis` pada `AppContextValue`, serta menambahkan subtotal deterministik skenario (`sellingPrice * dailyVolume`, `hpp * dailyVolume`, `delta * 30`) pada trusted Rupiah pool.
2. **`BUG-AI-02` — Lazy Supertest dispatch pada uji concurrency limit (`ai.test.ts`)**: Request Supertest pertama tidak terkirim sebelum `await` sehingga menyebabkan timeout 5 dtk; diperbaiki dengan eager `.then()` + deterministic `enteredFirst` barrier sehingga `CONCURRENCY_LIMIT_EXCEEDED (429)` teruji andal dalam ~300 ms.
3. **`BUG-AI-03` — Penyesuaian navigasi in-app vs hard reload pada E2E isolasi chat (`e2e/marginguard.spec.ts`)**: Karena riwayat chat AI sengaja disimpan di memori sesi (bukan `localStorage`) untuk privasi, uji E2E diperbaiki memakai profile switcher in-app (desktop & mobile) sekaligus menambah verifikasi pembatalan request in-flight saat berpindah profil.

---

## 20. Coverage Report (`frontend/src/domain/**`)

Perbandingan sebelum vs sesudah Final AI Integration:

| File | % Stmts | % Branch | % Funcs | % Lines | Status vs Target ≥90% Branch |
|---|---:|---:|---:|---:|---|
| **All files (Sebelum — Phase 1 Stabilization)** | 91.96% | 81.71% | 97.82% | 94.44% | Baseline |
| **All files (Sesudah — Final AI Integration)** | **92.89%** | **84.44%** | **97.41%** | **95.23%** | **Meningkat (+2,73 pp branch)** |
| `aiContextBuilder.ts` *(BARU)* | **98.36%** | **95.86%** | **95.83%** | **100.00%** | **Melampaui ≥90%** |
| `math.ts` | 100.00% | 100.00% | 100.00% | 100.00% | **Melampaui ≥90%** |
| `schemas.ts` | 100.00% | 100.00% | 100.00% | 100.00% | **Melampaui ≥90%** |
| `types.ts` | 100.00% | 100.00% | 100.00% | 100.00% | **Melampaui ≥90%** |
| `units.ts` | 96.15% | 97.33% | 100.00% | 97.77% | **Melampaui ≥90%** |
| `hpp.ts` | 98.03% | 95.50% | 100.00% | 98.01% | **Melampaui ≥90%** |
| `pricing.ts` | 97.22% | 93.10% | 100.00% | 100.00% | **Melampaui ≥90%** |
| `catalogSearch.ts` | 94.11% | 90.32% | 100.00% | 93.10% | **Melampaui ≥90%** |
| `finance.ts` | 89.55% | 79.12% | 95.23% | 93.02% | Cabang tersisa: guard defensive `null`/edge period |
| `simulator.ts` | 94.40% | 74.74% | 100.00% | 94.78% | Cabang tersisa: defensive optional overrides & edge tie-break |
| `riskRadar.ts` | 84.12% | 70.05% | 95.65% | 89.75% | Cabang tersisa: defensive optional chaining / empty fallback |

---

## 21. Remaining Limitations

1. **Gateway Rate Limit & Latensi**: Gateway pihak ketiga (`https://bansos.gratis/v1`) memiliki pembatasan RPM ketat (HTTP 429 bila dikirim terlalu rapat) dan latensi 10–23 detik karena `reasoning_tokens`. Aplikasi telah mengamankan ini melalui fallback deterministik transparan + `retryAfterSec`, namun penggunaan intensif saat demo panggung sebaiknya memberi jeda ~20–30 detik antar-pertanyaan live atau menyiapkan kredensial komersial berkuota lebih tinggi saat deployment publik.
2. **Keamanan Endpoint Publik (Pasca-Phase 2)**: Saat ini MarginGuard belum menggunakan autentikasi pengguna (sesuai scope Phase 1 lokal). Sebelum deployment publik (`T39`), endpoint `/api/ai/analyze` perlu dilindungi autentikasi/token sesi atau kuota ketat karena CORS bukanlah mekanisme autentikasi.
3. **Item Sengaja Ditunda**:
   - `T39` (Public deployment deep link): Ditunda hingga pasca-Phase 2.
   - `T43` (Optional backup JSON/CSV P1): Di luar scope P0 wajib.
   - `T45` (Field usability testing 3–5 UMKM): Dilaksanakan oleh tim bersama pengguna nyata.
4. **Bundle Chunking**: *(Telah Dioptimasi)* `frontend/dist/assets/index-*.js` telah diturunkan dari `503 kB` menjadi **`120.81 kB`** (`31.25 kB` gzip) melalui route-based lazy loading dan code splitting (`PERFORMANCE_REPORT.md`).

---

## 22. Readiness Status

**STATUS: PHASE 2.4 REFINED — READY FOR PHASE 3: DATABASE, AUTHENTICATION & SECURITY**

Seluruh integrasi AI backend & frontend, validasi fakta bisnis, keamanan secret, privasi, fallback resiliensi, automated testing, dan inspeksi browser telah lulus tanpa blocker.

---

## 23. Pembaruan Phase 2.4 (`REV-17`, `REV-18`, `REV-20` — 7 Desember 2026)

1. **Kebijakan Privasi, Ketentuan AI & Guard Gemini Free Tier (`REV-17`)**:
   - Akses modal **Kebijakan Privasi** & **Ketentuan Penggunaan Asisten AI** tersedia dari Pengaturan, footer Landing Page, dan halaman Asisten AI tanpa klaim keamanan tak terbukti.
   - Server menegakkan `AI_ALLOW_LOCAL_LIVE=false` secara bawaan (`backend/src/config/env.ts` & `backend/src/routes/ai.ts`) agar konteks usaha nyata (`mode: 'local'`) **tidak dikirim ke Gemini Free Tier** (`0` panggilan upstream, `0` kuota harian terpotong).
   - Klien `apiClient.ts` menambahkan sanitasi redaksi untuk kunci rahasia tak disengaja (`AIza...`, `sk-...`, `Bearer ...`) sebelum request dikirim.
2. **Penyederhanaan Jargon & Abstraksi Kuota Berbasis Akun (`REV-18`)**:
   - Seluruh jargon teknis (`Fallback`, `provider`, `API request`, `rate limit`, `device-based quota`) dihilangkan dari tampilan pengguna; pesan ketidaksediaan disederhanakan menjadi *"Asisten AI sedang tidak tersedia. Anda masih dapat menggunakan analisis otomatis MarginGuard."*
   - `resolveQuotaSubject(req, resolveAuthenticatedUserId?)` di `backend/src/routes/ai.ts` & `AiDailyUserQuotaTracker` di `backend/src/services/aiCache.ts` telah mendukung `scope: 'authenticated_account'` sebagai titik sambung langsung autentikasi Phase 3, sembari tetap melaporkan sesi lokal sementara secara jujur sebelum login aktif.
   - `aiUserQuota` disinkronkan terpusat di `AppProvider.tsx` pada seluruh 4 titik integrasi AI (bertahan saat reload, hapus riwayat, dan ganti tema; tidak berkurang saat gagal/otomatis).
3. **Pengalaman Chatbot Modern & Riwayat Sesi (`REV-20`)**:
   - Percakapan berjalan dalam container bergulir khusus berurutan natural (lama di atas, terbaru di bawah) dengan smart auto-scroll internal + tombol **"Lihat Pesan Terbaru"** saat pengguna membaca riwayat lama.
   - Modal **"Riwayat Chat"** mendukung multi-sesi terisolasi per profil (*Percakapan Baru*, buka sesi lama, hapus sesi satuan, hapus semua dengan konfirmasi) dan tetap 100% in-memory saat penyimpanan lokal dinonaktifkan.
   - Pengujian backend AI meningkat menjadi **14/14 tests PASS** (`backend/src/tests/ai.test.ts`), ditambah E2E `phase24-ux-privacy.spec.ts` desktop & mobile. Detail lengkap di [docs/UX_PRIVACY_REFINEMENT_REPORT.md](file:///c:/Users/Hype%20AMD/MARGINGUARD/docs/UX_PRIVACY_REFINEMENT_REPORT.md).

---

## 24. Pembaruan Phase 3 — AI Authentication, Account-Based Quota & Fail-Closed Privacy (7 Desember 2026)

Pada Phase 3 (`branch: phase-3/database-auth-security`), seluruh empat titik integrasi AI (Dashboard, Profit Risk Radar, Decision Simulator, Asisten AI) dan chatbot dipertahankan utuh sekaligus diperkeras dengan kontrol autentikasi, kuota berbasis akun, dan privasi fail-closed di backend:

1. **Verifikasi Identitas Supabase JWT (`Phase 3.7`)**:
   - Untuk permintaan usaha nyata (`context.mode === 'local'`), backend **wajib** memverifikasi `Authorization: Bearer <access_token>` melalui `createSupabaseBackendService` ([supabaseAuth.ts](file:///c:/Users/Hype%20AMD/MARGINGUARD/backend/src/services/supabaseAuth.ts)). Identitas pengguna semata-mata diambil dari JWT terverifikasi — **tidak pernah** dari `userId` request body.
   - Backend memverifikasi kepemilikan `businessId` (`assertBusinessOwnership`) dan status persetujuan privasi AI di tabel `privacy_consents` (`hasActiveAiConsent`) pada database; ID usaha akun lain langsung ditolak dengan `HTTP 403 Forbidden`.
2. **Kuota Akun 20/Hari WIB & Kuota Demo Terpisah (`Phase 3.7`)**:
   - Akun terautentikasi mendapatkan kuota **20 penggunaan AI live per hari** (reset `00.00 WIB` / `Asia/Jakarta`, dapat dikonfigurasi via `AI_DAILY_USER_LIMIT`), dengan reservasi atomik RPC `reserve_ai_user_quota` / `finalize_ai_user_quota` (`0003_atomic_rpc_functions.sql`) dan global bucket RPC `check_and_increment_global_ai_bucket`.
   - Mode Demo tanpa login dipisahkan ke kuota tersendiri (`AI_DEMO_DAILY_LIMIT=10`, scope `'demo_session'`), dilengkapi pembatasan per IP dan validasi ID demo sintetis (`isValidSyntheticDemoBusinessId`) sehingga tidak dapat dipakai mengakses usaha nyata maupun memakan kuota akun pengguna.
   - Cache hit, pertanyaan lokal non-upstream, analisis otomatis, dan kegagalan upstream **tidak** mengurangi kuota harian akun secara permanen.
3. **Fail-Closed `AI_DATA_POLICY` & Allowlist Data Minimization (`Phase 3.8`)**:
   - Backend menerapkan `AI_DATA_POLICY` (`demo_only` | `restricted` | `production`) secara **fail-closed** dengan default **`demo_only`** selama masih memakai Gemini Free Tier (`backend/src/config/env.ts` & [aiPrivacyFilter.ts](file:///c:/Users/Hype%20AMD/MARGINGUARD/backend/src/services/aiPrivacyFilter.ts)). Nilai tak dikenal otomatis kembali ke `demo_only`.
   - `minimizeAiRequestPayload()` menyaring payload secara allowlist: membuang `businessName` dan `businessId` untuk profil usaha nyata, melakukan redaksi terhadap pola PII/kredensial (email, nomor telepon, NIK, nomor rekening, JWT, API key, kata sandi), dan mendeteksi upaya prompt injection (`detectPromptInjection`).
   - Cache AI (`aiCache.ts`) dipartisi berdasarkan `subjectKey` + `aiDataPolicy` + `context.mode` + `businessId` + `activeDataFingerprint` serta mendukung invalidasi per akun (`clearForSubject`) saat logout atau pencabutan persetujuan.
4. **Riwayat Percakapan Cloud & Granular Consent (`Phase 3.9`)**:
   - Percakapan akun terautentikasi disimpan pada tabel `ai_conversations` dan `ai_messages` dengan RLS + pagination (`listAiConversations`, `listAiMessages`) hanya ketika preferensi `ai_chat_history` aktif. Bila nonaktif, percakapan tetap in-memory tanpa menyentuh cache persisten maupun database.
   - Detail audit kebijakan privasi AI dan keterbatasan Gemini Free Tier terdokumentasi lengkap pada [docs/AI_PRIVACY_REPORT.md](file:///c:/Users/Hype%20AMD/MARGINGUARD/docs/AI_PRIVACY_REPORT.md).
