# MarginGuard 2.0 — API Contract & Upstream Verification

## 1. Upstream Food Price API Verification (Actual Probe: 2026-12-05)

Provider: `https://harga-pangan.fly.dev` (agregator tidak resmi bersumber dari PIHPS Bank Indonesia — Pasar Tradisional).

| Upstream Endpoint | Status Aktual | Latensi | Temuan Penting |
|---|---:|---:|---|
| `GET /health` | 200 OK | ~1069 ms | `{"status":"ok","service":"harga-pangan"}` |
| `GET /openapi.json` | 200 OK | ~288 ms | OpenAPI 3.1.0, dokumentasi parameter `komoditas`, `provinsi`, `kota`, `hari` (maks 90) |
| `GET /komoditas` | 200 OK | ~250 ms | **21 komoditas** (`com_1` s.d. `com_21`). **Penting**: Minyak Goreng (`com_17`–`com_19`) dikembalikan dengan `satuan: "kg"` oleh upstream! |
| `GET /wilayah?level=provinsi` | 200 OK | ~250 ms | **34 provinsi** |
| `GET /wilayah?level=kabupaten_kota` | 200 OK | ~237 ms | **110 kabupaten/kota**. Di Banten tersedia: `Kota Cilegon`, `Kota Serang`, `Kota Tangerang` (**Tangerang Selatan tidak tersedia**). |
| `GET /harga/terbaru?komoditas=com_7&provinsi=Banten` | 200 OK | ~236 ms | Mengembalikan `tanggal: "2026-12-04"`, provinsi Banten (Rp39.900/kg) + 3 kota Banten sekaligus → adapter wajib cocokkan level & nama persis. |
| `GET /harga/terbaru?komoditas=com_7&kota=Tangerang%20Selatan` | 200 OK | ~235 ms | Mengembalikan `tanggal: null, data: []` → adapter mengembalikan `status: "unavailable"` + `fallbackSuggestion` eksplisit ke `province:Banten`. |
| `GET /harga/historis?komoditas=ayam&provinsi=Banten&hari=7` | 200 OK | ~240 ms | Query teks `ayam` mengembalikan `com_10` (Telur) di index 0 sebelum `com_7` (Daging Ayam) → adapter wajib memakai ID katalog terverifikasi (`com_7`) dan exact match! |

### Penanganan Satuan Minyak Goreng
Karena metadata upstream mengembalikan `satuan: "kg"` untuk `com_17`–`com_19`, sistem mempertahankan satuan aktual dari provider (`kg`) dan **melarang konversi massa-volume otomatis** ke `liter` (`BR02`). Jika bahan pengguna memakai satuan `l`/`ml`, mode `Direct Match` diblokir dan pengguna diarahkan ke `Proxy` atau `Manual`.

## 2. Internal Backend API Contract (`localhost:3001`)

Seluruh endpoint mengembalikan header keamanan Helmet dan format error terstruktur `{ "error": { "code", "message", "retryable" } }`.

| Method & Path | Query / Body | Response Shape & Status |
|---|---|---|
| `GET /api/health` | — | `200`: `{ status, ready, appVersion, timestamp, market: { provider, configured, endpoints }, ai: { enabled, configured, status, model, lastVerifiedAt } }` |
| `GET /api/market/catalog` | `refresh?=true\|false` | `200` (atau `503` bila unavailable tanpa cache): `{ data: NormalizedCommodity[], meta }` |
| `GET /api/market/regions` | `level?=province\|city`, `province?`, `refresh?` | `200` / `400` / `503`: `{ data: NormalizedRegion[], meta }` |
| `GET /api/market/latest` | `commodityId` (`^com_\d{1,3}$`), `regionKey` (`province:<Nama>` \| `city:<Prov>:<Kota>`), `refresh?` | `200` (live/cached/stale atau unavailable dengan `fallbackSuggestion`), `400`, `503`: `{ data: NormalizedObservation \| null, meta }` |
| `GET /api/market/history` | `commodityId`, `regionKey`, `days` (`7\|30\|90`), `refresh?` | `200`, `400`, `503`: `{ data: NormalizedObservation[], meta }` |
| `GET /api/ai/health` | — | `200`: `{ enabled, configured, providerMode, providerLabel, model, status, providerReachable, lastVerifiedAt, lastLatencyMs, lastErrorCode, message }` (tidak memanggil endpoint generasi; status: `disabled\|missing_config\|deferred_placeholder\|configured_unverified\|available\|provider_unavailable\|fallback_active`) |
| `POST /api/ai/analyze` | `{ kind, question? (<=800 char), conversationHistory? (<=6 turns), context (<=25 metrics, <=10 products, <=15 ingredients, <=5 risks, <=4 scenarios) }` (batas body **32 KB**) | `200`: `{ mode: 'ai_live'\|'rule_fallback', provider?, model?, latencyMs?, usage?, retryAfterSec?, fallbackReason?, priority?, summary, findings[], actions[], assumptions[], limitations[], suggestedQuestions[], generatedAt }`; `400` invalid schema; `413` >32KB; `429` rate limit / concurrency limit |

### Normalized `meta` Envelope
```json
{
  "source": "PIHPS Bank Indonesia",
  "marketType": "pasar_tradisional",
  "fetchedAt": "2026-12-05T06:00:00.000Z",
  "observedAt": "2026-12-04",
  "status": "live_fresh | cached_fresh | stale | unavailable",
  "reason": "Optional human-readable explanation",
  "disclaimer": "Agregator tidak resmi...",
  "fallbackSuggestion": {
    "regionKey": "province:Banten",
    "regionName": "Banten",
    "message": "..."
  }
}
```

## 3. AI Provider Guardrails, Grounding & Fallback

- **Key security**: `AI_API_KEY` (mode `openai-compatible`, default gateway `https://bansos.gratis/v1`, model `deepseek-v4.1-flash-1017`) hanya dibaca dari `backend/.env` dan dikirim server-side lewat header `Authorization: Bearer` (atau `x-goog-api-key` untuk kompatibilitas mode `gemini`). Tidak pernah dikirim ke browser, bundle, query string, maupun log server.
- **Output & Fact Validation (`aiFactValidator.ts`)**: Server mengekstrak JSON secara aman (menghapus `<think>` dan markdown fences tanpa `eval`), memvalidasi terhadap `AiModelRawOutputSchema` (Zod v4), memeriksa keberadaan seluruh `metricIds` di `context.metrics`, memvalidasi seluruh klaim nominal `Rp...` terhadap himpunan angka tepercaya dari business engine, memeriksa konsistensi polaritas laba/arus kas, dan memastikan `actions[].type` berada pada enum yang diizinkan (`open_risk`, `open_ingredients`, `open_finances`, `open_scenario`, `ask_for_data`).
- **Bounded Repair & Fallback**: Kegagalan parsing/grounding mendapat maksimal **1 kali** bounded repair retry; error upstream (`401`/`403`/`404`/`429`/`5xx`/timeout) tidak di-retry secara berulang. Pada seluruh kondisi gagal atau ketika `AI_ENABLED=false` / `AI_PROVIDER_MODE=placeholder`, server mengembalikan HTTP `200` dengan `mode: "rule_fallback"`, `provider: "rule_fallback"`, alasan yang disanitasi, `retryAfterSec` (bila ada dari 429), serta label transparan **`Analisis Berbasis Aturan (Fallback)`**.
