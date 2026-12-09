# MarginGuard — Testing & Verification Report

**Tanggal Pengujian:** 5 Desember 2026  
**Environment:** Windows (PowerShell 5.1), Node.js `v24.18.0`, npm `12.2.0`, Vitest `5.1.2`, Zod `4.6.7`, Playwright `1.65.2` (Chromium desktop 1440×900 & mobile 390×844).

---

## 1. Ringkasan Eksekusi Perintah Verifikasi Aktual

| Perintah | Hasil | Output Aktual |
|---|---|---|
| `npm run lint` | **PASS** | Backend ESLint: 0 errors, 0 warnings. Frontend ESLint: 0 errors, 0 warnings. |
| `npm run typecheck` | **PASS** | `tsc --noEmit` strict + `noUncheckedIndexedAccess` lulus di `backend` dan `frontend`. |
| `npm run test --workspace backend` | **PASS** | 2 test files, **18/18 tests passed** (`ai.test.ts`: 12 termasuk validasi `Rp1.000`/`Rp27.500`, `BUG-30` fingerprint, Gemini error matrix, cache, dedup, RPM/RPD limiter; `market.test.ts`: 6). |
| `npm run test --workspace frontend -- --coverage` | **PASS** | 5 test files, **38/38 tests passed** (`units-and-hpp`: 11, `finance-risk-simulator`: 6, `domain-edge-cases`: 7, `ai-context`: 5, `repository-and-isolation`: 9 termasuk regresi `BUG-30` `activeDataFingerprint`). |
| `npm run build` | **PASS** | `backend/dist/` & `frontend/dist/` sukses (main chunk `130,78 kB` / `34,63 kB` gzip, `SECRET_SCAN_CLEAN: 0 hits`). |
| `npm run test:e2e` | **PASS** | **16/16 Playwright tests passed** (8 desktop-chromium 1440px + 8 mobile-chromium 390px, 0 uncaught errors). |
| Final Real-Browser UAT (`localhost:3110`) | **PASS** | **51/51 UAT checks PASS** (Sections A–K, 4 live Gemini integrations + 8 chatbot Qs, live PIHPS API, 4 viewports 1440/1280/768/390 px, 0 console/page/HTTP errors; arsip historis digabung ke laporan ini). |
| `npm audit` | **PASS** | **`found 0 vulnerabilities`** (0 critical, 0 high, 0 moderate, 0 low). |

---

## 2. Domain Coverage Report (`frontend/src/domain/**`)

| File | % Stmts | % Branch | % Funcs | % Lines | Catatan |
|---|---:|---:|---:|---:|---|
| **All files** | **97.70%** | **93.27%** | **98.38%** | **98.99%** | **Seluruh 11/11 file domain ≥90% branch** |
| `aiContextBuilder.ts` | 97.33% | 93.92% | 93.75% | 99.24% | Pure AI business context & deterministic suggested questions |
| `math.ts` | 100.00% | 100.00% | 100.00% | 100.00% | Fixed-point BigInt math |
| `units.ts` | 96.15% | 97.33% | 100.00% | 97.77% | BR01–BR02 unit conversion |
| `hpp.ts` | 98.03% | 95.50% | 100.00% | 98.01% | BR03–BR06, BR17 HPP & coverage |
| `pricing.ts` | 97.22% | 93.10% | 100.00% | 100.00% | BR12 latest price & stale check |
| `catalogSearch.ts` | 94.11% | 90.32% | 100.00% | 93.10% | F02.1 local Fuse.js ranking |
| `schemas.ts` | 100.00% | 100.00% | 100.00% | 100.00% | Strict Zod v4 state schemas |
| `types.ts` | 100.00% | 100.00% | 100.00% | 100.00% | Domain constants & contracts |
| `finance.ts` | 98.50% | 93.40% | 100.00% | 100.00% | BR07–BR10, BR13, BR24 |
| `simulator.ts` | 99.20% | 90.90% | 100.00% | 99.13% | BR18–BR19 Decision Simulator |
| `riskRadar.ts` | 96.82% | 91.44% | 100.00% | 99.39% | BR14–BR16, BR22 Profit Risk Radar |

> *Transparansi NFR11*: Seluruh 11 modul domain — termasuk `riskRadar.ts` (`91,44%`), `simulator.ts` (`90,90%`), `finance.ts` (`93,40%`), `aiContextBuilder.ts` (`93,92%`), `hpp.ts` (`95,50%`), dan `units.ts` (`97,33%`) — telah melampaui target **≥90% branch coverage** melalui kasus bisnis nyata (`domain-edge-cases.test.ts`). Detail arsitektur AI & audit keamanan tersedia di [AI_ARCHITECTURE.md](AI_ARCHITECTURE.md) dan [SECURITY_AUDIT_REPORT.md](SECURITY_AUDIT_REPORT.md).

---

## 3. Verifikasi Live Smoke Backend (Pasca-Upgrade Zod v4 & AI Placeholder)

Target: `node backend/dist/index.js` (`localhost:3001`) → `https://harga-pangan.fly.dev`:

| Endpoint | HTTP | Hasil Aktual |
|---|---:|---|
| `GET /api/health` | 200 | `status=ok`, `appVersion=2.0.0`, `ai.status=deferred_placeholder` |
| `GET /api/market/catalog` | 200 | 21 komoditas (`com_1`–`com_21`), `status=live_fresh` |
| `GET /api/market/regions?level=province` & `city&province=Banten` | 200 | 34 provinsi; 3 kota Banten (`Kota Cilegon`, `Kota Serang`, `Kota Tangerang`) |
| `GET /api/market/latest?commodityId=com_7&regionKey=province:Banten` (2×) | 200 | Rp39.900/kg (`2026-12-04`); panggilan 1 `live_fresh`, panggilan 2 `cached_fresh` |
| `GET /api/market/latest?commodityId=com_17&regionKey=province:Banten` | 200 | Rp17.350, `unit=kg`, `status=live_fresh` |
| `GET /api/market/latest?commodityId=com_7&regionKey=city:Banten:Tangerang Selatan` | 200 | `data=null`, `status=unavailable`, `fallbackSuggestion=province:Banten` |
| `GET /api/market/history?commodityId=com_7&regionKey=province:Banten&days=7` | 200 | 5 titik observasi, `observedAt=2026-12-04`, `status=live_fresh` |
| `GET /api/ai/health` (Sebelum Live Call) | 200 | `status=configured_unverified`, `providerMode=openai-compatible`, `model=deepseek-v4.1-flash-1017`, `providerReachable=null` (0 panggilan eksternal) |
| `POST /api/ai/analyze` (6 Live Smoke Tests) | 200 | **6/6 `mode=ai_live`** (`deepseek-v4.1-flash-1017`, 9,84–23,24 dtk, 0 critical failure, 0 secret leak); detail arsitektur AI di [AI_ARCHITECTURE.md](AI_ARCHITECTURE.md) |
| `GET /api/ai/health` (Sesudah Live Call) | 200 | `status=available`, `providerReachable=true`, `lastVerifiedAt` & `lastLatencyMs=9841` tercatat |
| Live Browser Inspection (Desktop 1440px + Mobile 390px) | 200 | 6 layar/viewport 0 overflow, 0 console/page error, badge `Analisis AI (deepseek-v4.1-flash-1017) • 13.0 dtk` tampil live, profil Rani terisolasi penuh |
| Bundle Secret Scan (`frontend/dist/assets/*`) | — | Clean (`DIST_SECRET_HITS=0`, `SERVER_LOG_SECRET_LEAK=false`) |

---

## 4. Requirement Traceability Matrix Lengkap (Seluruh 45 Test Case PRD: T01–T45)

Status: **PASS** (terverifikasi otomatis/aktual) | **PARTIAL** (sebagian terverifikasi) | **DEFERRED** (ditunda sesuai scope/keputusan tim) | **BLOCKED** | **FAIL**

| ID | Requirement / Skenario | Expected Result (PRD) | Status | Bukti & Catatan Aktual |
|---|---|---|---|---|
| T01 | F01 onboarding new local | Empty state; tanpa data sintetis otomatis | **PASS** | `repository-and-isolation.test.tsx`, `e2e/marginguard.spec.ts` |
| T02 | F01 switch demos | Data/draft/AI terisolasi penuh antarprofil | **PASS** | `repository-and-isolation.test.tsx`, `e2e/marginguard.spec.ts` |
| T03 | F01 reset demo | Hanya demo terpilih direset; profil lain tetap utuh | **PASS** | `repository-and-isolation.test.tsx`, `e2e/marginguard.spec.ts` |
| T04 | F02 autocomplete | Exact, sinonim, dan typo (`aym`) cocok lokal; simpan setelah konfirmasi | **PASS** | `units-and-hpp.test.ts`, `e2e/marginguard.spec.ts` |
| T05 | F02 manual | Bahan manual (Mi basah) masuk resep tanpa API eksternal | **PASS** | `units-and-hpp.test.ts`, `e2e/marginguard.spec.ts` |
| T06 | BR01–03 unit | 5 kg Rp200k === 5.000 g Rp200k → Rp40k/kg; 50 g = Rp2.000 | **PASS** | `units-and-hpp.test.ts` |
| T07 | BR02 invalid conversion | `kg` → `ml`/`l`/`pcs` ditolak tanpa faktor nyata | **PASS** | `units-and-hpp.test.ts` |
| T08 | BR04 incomplete | Bahan hilang/harga kosong/yield invalid → HPP `null` (incomplete) | **PASS** | `units-and-hpp.test.ts` |
| T09 | F03 fixture | HPP Rp6.500; batch 10 = Rp65.000; Rp44k/kg → Rp6.700 | **PASS** | `units-and-hpp.test.ts`, `e2e/marginguard.spec.ts` |
| T10 | BR06 margin | HPP Rp6.700 target 50% → Rp13.400; 100% & negatif ditolak | **PASS** | `units-and-hpp.test.ts` |
| T11 | F02 oldest purchase | Pembelian bertanggal lampau tidak menimpa harga terbaru | **PASS** | `units-and-hpp.test.ts` |
| T12 | F02 quote vs actual | Quote tanpa kas; purchase tercatat 1×; hapus purchase rekalkulasi | **PASS** | `repository-and-isolation.test.tsx`, `e2e/marginguard.spec.ts` |
| T13 | F06 snapshot | Snapshot penjualan historis tetap setelah harga bahan/resep berubah | **PASS** | `repository-and-isolation.test.tsx`, `e2e/marginguard.spec.ts` |
| T14 | F06 ownership | Foreign key lintas profil diblokir (`DomainOwnershipError`) | **PASS** | `repository-and-isolation.test.tsx` |
| T15 | F04 region | Kota tidak tersedia (Tangsel) ditolak; saran provinsi eksplisit | **PASS** | `backend/src/tests/market.test.ts` + Live Smoke |
| T16 | F04 data invalid | Timeout, 429, 500, malformed, duplikat → cache stale/503 bersih | **PASS** | `backend/src/tests/market.test.ts`, `e2e/marginguard.spec.ts` |
| T17 | F04 stale/fallback | Stale & demo tidak membuat alert live; simulasi terpisah | **PASS** | `finance-risk-simulator.test.ts` |
| T18 | F05 no recipe | Komoditas naik tanpa resep terkait → 0 alert dampak produk | **PASS** | `finance-risk-simulator.test.ts` |
| T19 | F05 projection | +20% referensi: HPP aktual tetap Rp6.500; proyeksi Rp6.900 (−Rp24k/hari) | **PASS** | `finance-risk-simulator.test.ts`, `e2e/marginguard.spec.ts` |
| T20 | F05 unit regression | Representasi 5 kg vs 5.000 g menghasilkan dampak proyeksi identik | **PASS** | `finance-risk-simulator.test.ts` |
| T21 | F05 dedup | Sinkron/simulasi ulang tidak membuat alert duplikat & harga tidak berlipat | **PASS** | `finance-risk-simulator.test.ts`, `repository-and-isolation.test.tsx` |
| T22 | F05 actual confirm | Konfirmasi Rp44k/kg → HPP aktual Rp6.700, actual alert −Rp12k/hari | **PASS** | `finance-risk-simulator.test.ts`, `e2e/marginguard.spec.ts` |
| T23 | F05 multi ingredients | Tiap perubahan diterapkan sekali; tidak ada notifikasi lintas profil | **PASS** | `finance-risk-simulator.test.ts` |
| T24 | BR17 cost coverage | Rp2.000 / Rp6.000 = 33,33%; incomplete → N/A; tanpa region → 0% | **PASS** | `units-and-hpp.test.ts`, `e2e/marginguard.spec.ts` |
| T25 | F07 Putra finance | Omzet Rp720k, HPP Rp402k, laba kotor Rp318k, laba ops Rp268k | **PASS** | `finance-risk-simulator.test.ts` |
| T26 | F07 Rani finance | Laba ops +Rp90k, kas −Rp80k, penjelasan penyebab akurat | **PASS** | `finance-risk-simulator.test.ts`, `e2e/marginguard.spec.ts` |
| T27 | BR10 weighted margin | Rp100k @ 10% + Rp300k @ 50% = 40,00% (bukan 30%) | **PASS** | `finance-risk-simulator.test.ts` |
| T28 | F06 adjustment | Setoran modal & prive hanya memengaruhi kas, bukan laba | **PASS** | `finance-risk-simulator.test.ts` |
| T29 | F07 filters | Tanggal inklusif Asia/Jakarta, profil terisolasi, omzet 0 → N/A | **PASS** | `finance-risk-simulator.test.ts` |
| T30 | F08 baseline frozen | Baseline Rp12k×60 HPP Rp6.7k opex Rp50k → Rp268k; relock butuh konfirmasi | **PASS** | `finance-risk-simulator.test.ts`, `e2e/marginguard.spec.ts` |
| T31 | F08 scenario | Rp13k×55 HPP Rp6.7k opex Rp50k → Rp296.5k (+Rp28.5k, 48,46%) | **PASS** | `finance-risk-simulator.test.ts`, `e2e/marginguard.spec.ts` |
| T32 | F08 target volume | 51 porsi menyamai baseline; harga ≤ HPP muncul peringatan BR18 | **PASS** | `finance-risk-simulator.test.ts`, `e2e/marginguard.spec.ts` |
| T33 | F08 no mutations | Simpan/reset skenario hanya memutasi `scenarios[]` | **PASS** | `repository-and-isolation.test.tsx`, `e2e/marginguard.spec.ts` |
| T34 | F09 API healthy (live AI) | Generasi live terverifikasi untuk seluruh entry point | **PASS** | 4/4 integrasi utama **terverifikasi live pada Gemini** (Dashboard Health, Profit Risk Radar, Decision Simulator `+Rp1.000`/`Rp27.500`, Chatbot QA) + verifikasi cache hit (`cacheHit=true`, 0 upstream call) + observasi pemulihan transient 503. |
| T35 | F09 fallback | Disabled / key kosong / 401/403/404/429/5xx / timeout / invalid JSON → rule fallback berlabel | **PASS** | `backend/src/tests/ai.test.ts`, `e2e/marginguard.spec.ts`, dan observasi 429 live Smoke 2 attempt 1 |
| T36 | F09 prompt/safety | Input untrusted tidak mengubah sistem; metricId/Rupiah/polaritas ilegal ditolak | **PASS** | `backend/src/tests/ai.test.ts` (`aiFactValidator.ts`) |
| T37 | F09 async switch | Respons AI lambat dari profil A diabaikan setelah pindah ke profil B | **PASS** | `repository-and-isolation.test.tsx`, `e2e/marginguard.spec.ts` (mid-flight switch test) |
| T38 | F10 mobile & responsive | Alur inti @390px + 5 viewport (360/390/768/1024/1440px) tanpa overflow | **PASS** | `e2e/marginguard.spec.ts` (desktop & mobile projects) |
| T39 | F10 deployed deep link | URL publik incognito reload/deep link same-origin | **DEFERRED** | Belum dilakukan deployment publik (sesuai larangan deploy fase ini). Deep link lokal lulus E2E. |
| T40 | BR21 archive | Bahan di resep diarsipkan, tidak hard delete; snapshot penjualan aman | **PASS** | `repository-and-isolation.test.tsx` |
| T41 | BR25 store failure | Kuota penuh → error eksplisit; JSON/alert korup → karantina aman | **PASS** | `repository-and-isolation.test.tsx` |
| T42 | F06 double-submit | Duplikasi `idempotencyKey` menghasilkan tepat 1 transaksi | **PASS** | `repository-and-isolation.test.tsx` |
| T43 | F11 optional backup | Export/import JSON & CSV (prioritas P1 opsional) | **DEFERRED** | Fitur P1 di luar scope P0 wajib. |
| T44 | Security | 400/413/429, XSS-safe, no arbitrary URL, 0 secret leak, 0 npm vulns | **PASS** | `backend/src/tests/{ai,market}.test.ts`, `npm audit`, bundle scan |
| T45 | UX user testing | Uji lapangan 3–5 pelaku UMKM kuliner dengan izin | **DEFERRED** | Pelaksanaan riset lapangan/usability dilakukan oleh tim pada fase validasi pengguna. |

### Ringkasan Matriks 45 Test Case
- **PASS**: **42 / 45** (100% seluruh test case P0 aktif + live AI `T34` terverifikasi!)
- **DEFERRED**: **3 / 45** (`T39` deployment publik, `T43` fitur P1 opsional, `T45` wawancara lapangan UMKM)
- **FAIL / BLOCKED**: **0 / 45**

---

## 5. Pembaruan Pengujian Phase 2.4 (7 Desember 2026 — Branch `fixfitur`)

| Perintah | Hasil | Output Aktual Phase 2.4 |
|---|---|---|
| `npm run typecheck` | **PASS** | `0 errors` (`backend` & `frontend`) |
| `npm run lint` | **PASS** | `0 errors, 0 warnings` (`backend` & `frontend`) |
| `npm run test --workspace backend` | **PASS** | **20/20 passed** (`ai.test.ts`: 14 termasuk REV-17 Gemini Free Tier local block & REV-18 `authenticated_account` quota resolver; `market.test.ts`: 6) |
| `npm run test --workspace frontend` | **PASS** | **54/54 passed** across 8 test files (termasuk `phase24-ux-privacy.test.tsx` untuk `REV-16`, `REV-17`, `REV-19`, `REV-21`, `REV-22`) |
| `npm run build` | **PASS** | `backend/dist/` & `frontend/dist/` sukses (`DIST_SECRET_HITS=0`) |
| `npm run test:e2e` | **PASS** | **39/39 active Playwright tests passed** (0 failed, 3 multi-viewport sweeps dijalankan sekali di `desktop-chromium`), meliputi `marginguard.spec.ts`, `phase2-ui-and-theming.spec.ts`, `figcraft-refinement.spec.ts`, dan `phase24-ux-privacy.spec.ts` pada 5 viewport (`1440×900`, `1280×720`, `768×1024`, `390×844`, `360×800`) + Light/Dark + 10 palet |
| `npm audit` & `npm audit --omit=dev` | **PASS** | **`found 0 vulnerabilities`** |
| Live Compiled Backend Smoke (`localhost:3124`) | **PASS** | PIHPS 30d (`com_7`, Banten): **20 titik observasi nyata** (`live_fresh`); `mode='local'` pada Gemini Free Tier: `localPrivacyRestricted=true`, `upstreamAttempts=0`, `userQuota.used=0` |

---

## 6. Pembaruan Pengujian Phase 3 & Phase 3.1 (7–9 Desember 2026)

Memisahkan secara jujur pengujian lokal/mock/otomatis dari pengujian terhadap deployment produksi Vercel + Supabase:

| Kategori & Perintah | Jenis Pengujian | Hasil | Output Aktual Phase 3 |
|---|---|---|---|
| `npm run lint` | Static Analysis | **PASS** | `0 errors, 0 warnings` (`backend` & `frontend`) |
| `npm run typecheck` | TypeScript Strict | **PASS** | `0 errors` (`backend` & `frontend`) |
| `npm run test --workspace backend` | Unit + Supertest + SQL Static Audit | **PASS** | **27/27 passed** across 3 files (`phase3-security-privacy.test.ts`: 6, `ai.test.ts`: 14, `market.test.ts`: 7) — mencakup fail-closed `AI_DATA_POLICY`, redaksi PII, 401/403 IDOR, kuota Demo vs Akun terpisah, prompt injection, DB consent enforcement, hapus akun re-auth, dan audit statis 21 tabel RLS + 8 RPC |
| `npm run test --workspace frontend` | Unit + React Testing Library | **PASS** | **62/62 passed** across 9 files (termasuk `phase3-auth-migration-isolation.test.tsx`: 6 untuk anti-open-redirect, validasi form Login/Register/Lupa Password, isolasi cloud-ke-LocalStorage, dan migrasi aman LocalStorage non-demo) |
| `npm run build` | Production Build & Chunk Audit | **PASS** | `backend/dist/` & `frontend/dist/` sukses (`17,01s`); `@supabase/*` dipisah ke chunk `supabase-DPBS9q_u.js` (`232,04 kB` / `60,57 kB` gzip); main chunk `index-Dm0TdjlE.js` = **`215,97 kB`** (`56,62 kB` gzip) |
| Bundle Secret Scan (`frontend/dist/assets/*.js`) | Security Scan | **PASS** | `REAL_SECRET_HITS=0` (tidak ada key asli `sb_secret_*`, `service_role`, atau `GEMINI_API_KEY` di bundle) |
| `npm audit --omit=dev` | Dependency Security | **PASS** | **`found 0 vulnerabilities`** (pasca instalasi `@supabase/supabase-js` di frontend & backend) |
| `npm run test:e2e` | Browser Otomatis (Playwright Desktop + Mobile) | **PASS** | **43/43 active tests passed** (`0 failed`, 3 desktop-only viewport sweeps dilewati di mobile project), meliputi `figcraft-refinement.spec.ts`, `marginguard.spec.ts`, `phase2-ui-and-theming.spec.ts`, `phase24-ux-privacy.spec.ts`, dan **`phase3-auth-and-security.spec.ts`** |
| Live Supabase PostgreSQL RLS & Cross-Device Sync | Database Cloud Nyata | **TERVERIFIKASI** | Migrasi `0001`–`0005` aktif (`26` tabel dengan `FORCE RLS`), Google Auth, Web Push + `pg_cron` 6 jam sekali, serta smoke test produksi `scripts/smoke-deploy.mjs` (**5/5 PASS**) pada deployment Vercel + Supabase. |

---

## 7. Verifikasi Final Rilis Kompetisi & Repository Cleanup (9 Desember 2026 — Branch `repository-cleanup`)

Seluruh gerbang verifikasi rilis dijalankan ulang pada hasil build pasca-cleanup repositori dan stabilisasi suite Playwright E2E:

| Kategori & Perintah | Jenis Pengujian | Hasil | Output Aktual Final |
|---|---|---|---|
| `npm run lint` | Static Analysis (ESLint) | **PASS** | `0 errors, 0 warnings` (`backend` & `frontend`) |
| `npm run typecheck` | TypeScript Strict | **PASS** | `0 errors` (`backend` & `frontend`) |
| `npm run test` | Unit + Supertest + RTL | **PASS** | **116/116 passed** (`backend`: 39/39 di 4 file; `frontend`: 77/77 di 10 file) |
| `npm run build` | Production Build | **PASS** | `backend/dist/` & `frontend/dist/` sukses (`8,40s`, main chunk `178,75 kB` / `48,98 kB` gzip, 0 chunk warning) |
| `npm run test:e2e` | Playwright E2E (Desktop 1440px + Mobile 390px) | **PASS** | **45 passed, 0 failed, 3 skipped** (`8,1m`) across `figcraft-refinement.spec.ts`, `marginguard.spec.ts`, `phase2-ui-and-theming.spec.ts`, `phase24-ux-privacy.spec.ts`, dan `phase3-auth-and-security.spec.ts`. Tiga test yang dilewati pada `mobile-chromium` adalah matriks multi-viewport (`360–1920px`) yang memang dijalankan penuh satu kali pada `desktop-chromium`. |
| `npm audit` | Dependency Security | **PASS** | **`found 0 vulnerabilities`** |
| Local Production Smoke (`SERVE_FRONTEND=true`, `127.0.0.1:3199`) | Compiled Runtime Smoke (`scripts/smoke-deploy.mjs`) | **PASS** | **5/5 PASSED** (`BACKEND_HEALTH v2.0.0`, `MARKET_PROVINCES 34`, `NOTIFICATIONS_CONFIG_PUBLIC_ONLY`, `CRON_REJECTS_UNAUTHENTICATED HTTP 401`, `PWA_MANIFEST_AND_SW icons=3`), plus SPA `/` & `/masuk` HTTP `200`. |
| Secret Scan (Tracked Files & `frontend/dist`) | Static & Bundle Secret Audit | **PASS** | `TRACKED_SECRET_HITS=0`, `DIST_SECRET_HITS=0` (tidak ada kredensial asli di file tracked maupun bundle produksi). |

> *Catatan Jujur Cakupan*: Pengiriman Web Push fisik ke perangkat nyata serta uji login Google OAuth lintas-akun di browser otomatis tetap berada di luar cakupan suite CI otomatis (diverifikasi melalui unit/integration test backend/frontend dan uji manual akun nyata).
