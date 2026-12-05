# MarginGuard 2.0 — Phase 1 Feature Freeze Specification

**STATUS:** **`PHASE 1 FEATURE FREEZE — READY FOR PHASE 2`**  
**Tanggal Penetapan:** 5 Desember 2026  
**Tim:** MUDAY — TECHCOMFEST 2027  
**Baseline PRD:** [docs/PRD.md](file:///c:/Users/Hype%20AMD/MARGINGUARD/docs/PRD.md) (SHA-256 `24EAF5CFDEE718D5BFD032191452A70788008095978AF052A344A49372BEF328`, utuh tanpa modifikasi)

---

## 1. Arti Feature Freeze

Dengan ditetapkannya **PHASE 1 FEATURE FREEZE**, seluruh fitur bisnis, business rules, kontrak data, dan integrasi API/AI **dikunci**. Tidak ada penambahan fitur bisnis baru di luar kebutuhan penting yang disetujui tim.

**Fokus Eksklusif Phase 2:**
1. Implementasi desain visual UI/UX final dari desainer tim MUDAY.
2. **Light Mode, Dark Mode, dan System Mode** *(tambahan requirement resmi Phase 2 — belum diimplementasikan di Phase 1)*.
3. Konsistensi visual & responsivitas di seluruh breakpoint (360–1440+ px).
4. Penyempurnaan aksesibilitas (kontras warna untuk Light & Dark Mode, focus ring, posisi toast agar tidak menutup tombol header).
5. Perbaikan bug visual, keamanan, atau regresi yang ditemukan kemudian.

---

## 2. Daftar Fitur Final yang Dikunci (F01–F10)

| ID | Fitur | Status | Lokasi Kode Terkunci |
|---|---|---|---|
| **F01** | Onboarding, Profil Usaha & Mode Demo (Mi Ayam Putra & Kedai Es Teh Bu Rani) | **FROZEN (PASS)** | [demoSeeds.ts](file:///c:/Users/Hype%20AMD/MARGINGUARD/frontend/src/repositories/demoSeeds.ts), [useCases.ts](file:///c:/Users/Hype%20AMD/MARGINGUARD/frontend/src/repositories/useCases.ts), [AppProvider.tsx](file:///c:/Users/Hype%20AMD/MARGINGUARD/frontend/src/app/AppProvider.tsx) |
| **F02** | Hybrid Ingredient Intelligence (Pencarian batas kata aman `sawi`/`mi telur`, Manual vs Pantau Otomatis, konversi satuan, quote vs cash purchase, konfirmasi hapus, tanpa UX arsip) | **FROZEN (PASS)** | [catalogSearch.ts](file:///c:/Users/Hype%20AMD/MARGINGUARD/frontend/src/domain/catalogSearch.ts), [units.ts](file:///c:/Users/Hype%20AMD/MARGINGUARD/frontend/src/domain/units.ts), [pricing.ts](file:///c:/Users/Hype%20AMD/MARGINGUARD/frontend/src/domain/pricing.ts) |
| **F03** | Smart HPP & Pricing Engine (Per porsi & per batch, biaya tambahan, incomplete guard, target margin calculator, cakupan referensi biaya BR17) | **FROZEN (PASS)** | [hpp.ts](file:///c:/Users/Hype%20AMD/MARGINGUARD/frontend/src/domain/hpp.ts), [math.ts](file:///c:/Users/Hype%20AMD/MARGINGUARD/frontend/src/domain/math.ts) |
| **F04** | Market Intelligence (`harga-pangan.fly.dev` / PIHPS Bank Indonesia, exact ID/region match, cache `live_fresh`→`cached_fresh`→`stale`, banner kegagalan parsial jujur, visibility-aware sync) | **FROZEN (PASS)** | [foodPriceAdapter.ts](file:///c:/Users/Hype%20AMD/MARGINGUARD/backend/src/adapters/foodPriceAdapter.ts), [routes/market.ts](file:///c:/Users/Hype%20AMD/MARGINGUARD/backend/src/routes/market.ts) |
| **F05** | Profit Risk Radar (Proyeksi BR15 tanpa mengubah harga aktual, tren kumulatif 7 hari dari histori nyata, prioritas dampak laba terbesar, deduplikasi, 4 aksi penyelesaian, prefill ke Simulator) | **FROZEN (PASS)** | [riskRadar.ts](file:///c:/Users/Hype%20AMD/MARGINGUARD/frontend/src/domain/riskRadar.ts) |
| **F06** | Financial Records (Penjualan dengan snapshot HPP immutable + koreksi beralasan, pembelian 1-to-1, biaya operasional vs kas produksi, modal/prive, idempotency, konfirmasi hapus) | **FROZEN (PASS)** | [finance.ts](file:///c:/Users/Hype%20AMD/MARGINGUARD/frontend/src/domain/finance.ts), [useCases.ts](file:///c:/Users/Hype%20AMD/MARGINGUARD/frontend/src/repositories/useCases.ts) |
| **F07** | Financial Health Dashboard (KPI lengkap, filter WIB, pemisahan laba operasional vs arus kas bersih, sinyal kesehatan spesifik data aktual & empty state jujur) | **FROZEN (PASS)** | [finance.ts](file:///c:/Users/Hype%20AMD/MARGINGUARD/frontend/src/domain/finance.ts) |
| **F08** | Decision Simulator (Kondisi Awal terkunci + konfirmasi kunci ulang, prefill `?productId=&alertId=`, stres bahan multi-item, volume minimum BR18, 0 mutasi transaksi aktual) | **FROZEN (PASS)** | [simulator.ts](file:///c:/Users/Hype%20AMD/MARGINGUARD/frontend/src/domain/simulator.ts) |
| **F09** | MarginGuard AI Business Analyst (4 integrasi live Gemini single-key, Context Engine minimum, Factual & Semantic Validator `Rp1.000`/`Rp27.500`, pre-router lokal 0 kuota, 4 kategori saran, riwayat opsional per profil, Cache + Deduplication + RPM/RPD Limiter, Fallback jujur, branding bersih tanpa nama model) | **FROZEN (PASS)** | [aiContextBuilder.ts](file:///c:/Users/Hype%20AMD/MARGINGUARD/frontend/src/domain/aiContextBuilder.ts), [geminiAdapter.ts](file:///c:/Users/Hype%20AMD/MARGINGUARD/backend/src/adapters/geminiAdapter.ts), [aiFactValidator.ts](file:///c:/Users/Hype%20AMD/MARGINGUARD/backend/src/services/aiFactValidator.ts), [aiCache.ts](file:///c:/Users/Hype%20AMD/MARGINGUARD/backend/src/services/aiCache.ts), [aiFallback.ts](file:///c:/Users/Hype%20AMD/MARGINGUARD/backend/src/services/aiFallback.ts) |
| **F10** | Struktur UI/UX, Responsivitas 360–1440 px, Aksesibilitas Dasar & Bahasa UMKM | **FROZEN (SIAP PHASE 2 VISUAL)** | [frontend/src/pages/](file:///c:/Users/Hype%20AMD/MARGINGUARD/frontend/src/pages/DashboardPage.tsx), [frontend/src/components/](file:///c:/Users/Hype%20AMD/MARGINGUARD/frontend/src/components/ui.tsx) |

---

## 3. Business Rules & Kontrak yang Dikunci

Seluruh 25 Business Rules (**BR01–BR25**) + Addendum Phase 1 Final di [docs/BUSINESS_RULES.md](file:///c:/Users/Hype%20AMD/MARGINGUARD/docs/BUSINESS_RULES.md) dikunci penuh, mencakup:
- Aritmetika presisi `BigInt` (`math.ts`), larangan konversi lintas dimensi (`BR02`), penolakan HPP parsial (`BR04`), pemisahan laba operasional vs arus kas bersih (`BR08`–`BR09`), margin tertimbang (`BR10`), harga terbaru berbasis `actualDate DESC` (`BR12`), proyeksi referensi pasar read-only (`BR15`), volume minimum hanya bila kontribusi $> 0$ (`BR18`), snapshot penjualan immutable (`BR20`), kepemilikan `businessId` & soft-delete internal (`BR21`), serta pemisahan provenance `live`/`cached`/`stale`/`demo_simulation` (`BR22`).

### Kontrak Data & API Terkunci
- **Storage LocalStorage**: Key utama `marginguard:v2:state` (tervalidasi ketat oleh `PersistedAppStateSchema` Zod v4 di [schemas.ts](file:///c:/Users/Hype%20AMD/MARGINGUARD/frontend/src/domain/schemas.ts) dengan karantina korup otomatis), consent AI lokal, dan riwayat percakapan opsional `marginguard:v2:ai_history:<businessId>`.
- **Backend HTTP API** (relative same-origin `/api/*`):
  - `GET /api/health`
  - `GET /api/market/catalog`, `GET /api/market/regions`, `GET /api/market/latest`, `GET /api/market/history`
  - `GET /api/ai/health`, `POST /api/ai/analyze` (limit 32 KB + Zod + Cache + Dedup + RPM/RPD), `POST /api/ai/cache/clear`
- **Isolasi Profil**: `profileEpochRef` membatalkan permintaan AI *in-flight* saat profil berpindah; cache AI backend menyertakan `businessId` dan `mode` dalam hash SHA-256.

---

## 4. Batasan Perubahan Phase 2

### DILARANG Diubah pada Phase 2 (Kecuali Bug Fix Terverifikasi)
- `frontend/src/domain/*`
- `frontend/src/repositories/*`
- `frontend/src/services/apiClient.ts`
- `frontend/src/app/AppProvider.tsx`
- Seluruh `backend/src/*` dan `backend/.env*`
- Seluruh `data-testid` pada [docs/UX_HANDOFF.md](file:///c:/Users/Hype%20AMD/MARGINGUARD/docs/UX_HANDOFF.md) dan aturan transparansi / branding (`Analisis MarginGuard AI`, `Analisis Otomatis Sederhana`, 0 nama model di UI pengguna).

### DIIZINKAN pada Phase 2
- Design tokens (`frontend/src/styles/tokens.css`, `index.css`) termasuk implementasi **Light Mode, Dark Mode, dan System Mode** (dengan penyimpanan preferensi lokal yang tidak mengganggu `marginguard:v2:state`).
- Komponen presentasional (`ui.tsx`, `AppShell.tsx`, `AiExplainDrawer.tsx`) dan tata letak visual halaman di `frontend/src/pages/*`.
- Perbaikan aksesibilitas, kontras tema terang/gelap, dan posisi notifikasi toast.

---

## 5. Outstanding Issues & Kesiapan Phase 2

- **Critical / High Blockers**: **0**
- **Outstanding Non-Blockers**:
  1. Persetujuan UAT manual singkat oleh anggota tim manusia sebelum merge Phase 2.
  2. Posisi toast kanan-atas yang sesaat menutupi tombol header kanan-atas (perbaikan visual Phase 2).
  3. Batasan arsitektur yang disadari: single-instance in-memory AI cache/limiter, penyimpanan klien `localStorage`, sinkronisasi non-24 jam, serta item deferred PRD (`T39` deployment publik, `T43` backup P1, `T45` riset lapangan UMKM).
- **Keputusan Akhir**: **`FEATURE FREEZE — READY FOR PHASE 2`**.
