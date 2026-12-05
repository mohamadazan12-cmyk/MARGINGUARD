# MarginGuard 2.0 — Comprehensive Stabilization & Security Audit Report

**Tanggal Audit:** 5 Desember 2026  
**Auditor:** Engineering / QA / Security Stabilization Pass  
**Baseline PRD:** [docs/PRD.md](file:///c:/Users/Hype%20AMD/MARGINGUARD/docs/PRD.md) (SHA-256 `24EAF5CFDEE718D5BFD032191452A70788008095978AF052A344A49372BEF328`)

---

## 1. Security & Dependency Audit

| Area | Status | Temuan & Bukti |
|---|---|---|
| Dependency Audit (`npm audit`) | **PASS (0 vulns)** | `zod` di-upgrade ke `^4.6.7` (mengatasi HIGH `GHSA-mrhx-c7xc-m3w5`); `vitest` & `@vitest/coverage-v8` di-upgrade ke `^5.1.2` (mengatasi CRITICAL `tinypool` & MODERATE `glob`/`minimatch`/`@vitest/mocker`). Output aktual `npm audit`: **`found 0 vulnerabilities`**. |
| Secret & Credential Safety | **PASS** | `GEMINI_API_KEY` tidak ada di repo, tidak ada di `frontend/`, dan scan `frontend/dist/assets/*` bersih (`FRONTEND_BUNDLE_SECRET_CLEAN: True`). Template [backend/.env.example](file:///c:/Users/Hype%20AMD/MARGINGUARD/backend/.env.example) bebas secret. |
| API Input & Payload Security | **PASS** | Query pasar menggunakan whitelist regex ketat (`^com_\d{1,3}$` dan `province:/city:`), menolak URL sembarangan (HTTP `400`). Endpoint AI menerapkan batas body `32kb` (HTTP `413`), menolak JSON rusak (HTTP `400`), dan rate limiter per-IP + global (HTTP `429`). |
| XSS & Header Security | **PASS** | Helmet aktif di Express (`x-powered-by` dimatikan), CORS terbatas ke origin dev lokal (`credentials: false`), zero `dangerouslySetInnerHTML`/`innerHTML`/`eval` di seluruh codebase, output AI terstruktur hanya memetakan enum rute lokal yang diizinkan. |
| Error Sanitization | **PASS** | `errorHandler` di [security.ts](file:///c:/Users/Hype%20AMD/MARGINGUARD/backend/src/middlewares/security.ts) tidak pernah membocorkan stack trace, secret, atau data mentah pengguna. |

---

## 2. AI Business Analyst — Audit Status Placeholder (Ditunda)

Sesuai keputusan tim untuk menunda integrasi model AI final:
- Backend default berjalan pada `AI_PROVIDER_MODE=placeholder` dan `AI_ENABLED=false`.
- `GET /api/ai/health` mengembalikan `status: "deferred_placeholder"`, `providerMode: "placeholder"`, `enabled: false`, `configured: false`.
- `POST /api/ai/analyze` **tidak melakukan panggilan jaringan keluar** (terverifikasi `fetchSpy` tidak dipanggil di unit test) dan selalu mengembalikan analisis berbasis aturan deterministik yang jujur dari metrik terhitung.
- UI pada `/app/asisten`, `/app/pengaturan`, dan komponen `AiAnalysisResultView` menampilkan badge & banner jelas: **`AI Belum Terhubung — Analisis Berbasis Aturan (Placeholder)`**.
- Kontrak `AiProviderAdapter` dan skema Zod tetap utuh sehingga model AI final dapat diintegrasikan pada fase berikutnya tanpa mengubah frontend maupun kontrak HTTP.
- Seluruh test case yang membutuhkan generasi model AI live (`T34`) ditandai **`DEFERRED`**, bukan `PASS`.

---

## 3. Full Functional Audit (Seluruh Fitur P0)

| Modul / Rute | Hasil Audit | Verifikasi Fungsional |
|---|---|---|
| `/` Landing & `/onboarding` Onboarding | **PASS** | Coba Demo Putra/Rani 1 klik; profil lokal baru benar-benar kosong; pemilihan provinsi/kota + fallback provinsi + opsi tanpa referensi; target margin contoh 40% berlabel jelas; validasi nama 1–80 karakter. |
| `/app` Dashboard (Financial Health) | **PASS** | KPI lengkap, filter periode `Asia/Jakarta` (Hari ini/7d/30d/Bulan ini/Kustom), kartu "Risiko Laba Anda", sinyal explainable tanpa skor 0–100 buatan (termasuk penjelasan laba +Rp90k vs kas −Rp80k Bu Rani), grafik + tabel teks, kontribusi laba kotor produk. |
| `/app/bahan` Bahan & Pembelian | **PASS** | Autocomplete Fuse.js lokal (exact/prefix/sinonim/typo `aym`), konfirmasi mapping eksplisit, proteksi BR02 lintas dimensi di form tambah & edit mapping, pemisahan quote (tanpa kas) vs purchase (kas keluar), riwayat harga, status stale >14 hari, arsip bahan terpakai. |
| `/app/produk` Produk & Resep (Smart HPP) | **PASS** | Mode per porsi & per batch, validasi duplikat bahan dalam satu resep, label *Estimasi biaya produksi (harga beli terakhir)*, guard `HPP belum lengkap`, kalkulator target margin Rp100/Rp500 dengan konfirmasi penerapan harga, coverage biaya BR17 (0% saat tanpa wilayah referensi). |
| `/app/pasar` Harga Pangan | **PASS** | Sinkronisasi live ke PIHPS, filter terkait vs semua 21 komoditas, grafik 7/30/90 hari + tabel teks, disclosure fallback kota → provinsi, pemisahan status `live_fresh`/`cached_fresh`/`stale`/`unavailable`/`demo_simulation`, tombol simulasi demo terpisah. |
| `/app/risiko` Profit Risk Radar & Notifikasi | **PASS** | Badge unread di sidebar & mobile nav, proyeksi direct-match tanpa menimpa harga aktual, proxy trend-only, dedup idempoten, alert perubahan harga aktual, CTA Konfirmasi Harga Pemasok, Bandingkan Skenario, Tandai Dibaca/Selesai. |
| `/app/keuangan` Keuangan | **PASS** | CRUD Penjualan (snapshot HPP immutable + koreksi beralasan dengan `editHistory`), Pembelian (hapus menghitung ulang harga terbaru), Biaya Operasional vs Kas Produksi HPP, Modal/Prive, filter periode & pencarian, idempotency key anti double-submit. |
| `/app/simulasi` Decision Simulator | **PASS** | Kunci baseline terkunci + konfirmasi ubah baseline (F08.2), hingga 3 kandidat, stres harga multi-bahan ±30%, override HPP manual tanpa double-adjust, Trade-off Analyzer (min volume & break-even & warning harga ≤ HPP), grafik + tabel, simpan/muat skenario tanpa mutasi data aktual. |
| `/app/pengaturan` Pengaturan | **PASS** | Edit profil, pemilihan provinsi & kota/kabupaten, ambang alert & batas hari stale, switch profil dengan isolasi penuh + abort request async, reset demo selektif (Putra tidak menghapus Rani/lokal), diagnostik status backend terpisah. |
| `*` 404 & Deep Link | **PASS** | Refresh & deep link mempertahankan profil aktif; rute tidak dikenal ditangani halaman 404 dengan CTA kembali. |

---

## 4. Audit `e2e/marginguard.spec.ts` (Integritas Assertion)

Audit khusus terhadap perubahan assertion E2E sebelumnya:
1. Baris 103 (`IngredientsPage`): diubah dari `getByText('Bawang Goreng Manual')` → `getByRole('heading', { name: 'Bawang Goreng Manual' })`. **Verdict: LEBIH KETAT (tidak dilemahkan)** — memastikan kartu bahan benar-benar dirender sebagai heading di daftar bahan, bukan hanya teks pada notifikasi toast.
2. Baris 171 (reload profile persistence): diubah dari `getByText('Kedai Es Teh Bu Rani (Demo)').first()` → `getByRole('heading', { name: /Ringkasan — Kedai Es Teh Bu Rani \(Demo\)/ })`. **Verdict: LEBIH KETAT (tidak dilemahkan)** — sebelumnya `.first()` keliru mencocokkan elemen `<option>` tersembunyi di dropdown; assertion baru memverifikasi heading utama `<h1>` Dashboard Bu Rani terlihat setelah `page.reload()`.
3. **Penguatan Tambahan**: Ditambahkan skenario E2E ke-4 (berjalan pada desktop & mobile → total **8 test E2E**) yang menguji recovery saat API Pasar mengembalikan HTTP `503`, penolakan input harga Rp0 tanpa flag gratis, pemisahan quote vs purchase (0 kas keluar), peringatan BR18 harga jual di bawah HPP, dan modal konfirmasi ubah baseline simulator.

---

## 5. Audit Validasi API Harga Pangan Aktual (5 Desember 2026)

Pengujian langsung dari `backend/dist/index.js` ke `https://harga-pangan.fly.dev`:
- **Katalog**: 21 komoditas (`com_1`–`com_21`), `status: live_fresh`.
- **Wilayah**: 34 provinsi, 110 kota (Banten: `Kota Cilegon`, `Kota Serang`, `Kota Tangerang`).
- **Exact Match & Cache**: `com_7` + `province:Banten` mengembalikan Rp39.900/kg (`2026-12-04`) dengan `live_fresh` pada panggilan pertama dan `cached_fresh` pada panggilan kedua.
- **Unit Validation**: `com_17` (Minyak Goreng Curah) mengembalikan Rp17.350 dengan `unit: kg` (dipertahankan jujur tanpa konversi palsu ke liter).
- **Fallback Wilayah**: `city:Banten:Tangerang Selatan` mengembalikan `data: null`, `status: unavailable`, dan `fallbackSuggestion: province:Banten`.
- **Histori 7 hari**: `com_7` + `province:Banten` mengembalikan 5 titik hari kerja valid (`observedAt: 2026-12-04`).
- **Timeout & Error**: Terverifikasi via unit/integration test (`AbortError` → 1 retry terbatas → `503 unavailable` atau `stale` cache bila tersedia). Harga pasar **tidak pernah** menimpa harga pembelian aktual pengguna.

---

## 6. Kesimpulan & Kesiapan PHASE 2 (Desain UI/UX Final)

- **Keputusan Audit**: **READY FOR PHASE 2**.
- Seluruh fitur P0 non-AI fungsional end-to-end, seluruh BR01–BR25 terverifikasi deterministik, **0 bug Critical/High aktif**, **0 npm vulnerabilities**, **lint/typecheck/tests/build/E2E (8/8) lulus 100%**, dan AI Business Analyst berjalan jujur dalam mode placeholder rule-based tanpa memblokir fitur bisnis apa pun.
