# MarginGuard 2.0 — Final User Acceptance Testing (UAT) Report

**Tanggal Pengujian:** 5 Desember 2026  
**Tim:** MUDAY — TECHCOMFEST 2027  
**Target Aplikasi:** `http://localhost:3110` (build produksi terisolasi `SERVE_FRONTEND=true`, frontend + backend + live PIHPS Food Price API + live Google Gemini API dari `backend/.env` lokal tanpa menyentuh data pengguna pada port `5173`).

> **Catatan Kejujuran Metode UAT:**  
> Pengujian browser nyata pada laporan ini adalah **Agent-Executed Real-Browser UAT** menggunakan **Playwright Chromium** (interaksi DOM nyata: klik tombol, isi form, reload browser, verifikasi teks/angka ter-render, pemantauan console & network, serta inspeksi visual 18 screenshot). Koneksi `chrome_devtools` ke profil Chrome desktop host tidak tersedia (`DevToolsActivePort` belum diaktifkan). **UAT manual oleh manusia (anggota tim MUDAY / pelaku UMKM)** tetap menjadi langkah persetujuan akhir tim — laporan ini tidak mengklaim UAT manusia telah dilakukan.

---

## 1. Ringkasan Eksekutif UAT

| Metrik UAT | Hasil Aktual |
|---|---|
| Total UAT Test Case Dijalankan | **51** |
| **PASS** | **51 / 51** |
| **FAIL** | **0** |
| **BLOCKED** | **0** *(Catatan: koneksi `chrome_devtools` host tidak aktif sehingga dieksekusi penuh melalui Playwright Chromium nyata)* |
| Browser Console Errors (`console.error`) | **0** |
| Uncaught Page Errors (`pageerror`) | **0** |
| Failed HTTP Requests (`status >= 400`) | **0** |
| Bug Ditemukan & Diperbaiki Selama UAT | **2** (**1 High** — `BUG-30`, **1 Low** — `BUG-31`) + 1 catatan kosmetik Phase 2 |
| Bukti Screenshot Tersimpan | **18 file PNG** di [docs/uat-screenshots/](file:///c:/Users/Hype%20AMD/MARGINGUARD/docs/uat-screenshots/) |

---

## 2. Bug Ditemukan & Diperbaiki Selama Real-Browser UAT

### `BUG-30` (Severity: **High** — Ditemukan oleh Real-Browser UAT, Lolos Mock Tests!)
- **Gejala**: Saat pengguna menekan tombol analisis AI (`Bandingkan dengan AI` pada Decision Simulator) di browser nyata terhadap backend live, kartu hasil AI tidak muncul karena backend mengembalikan HTTP `400 INVALID_AI_REQUEST`.
- **Akar Masalah**: `AppProvider.tsx` menyusun `activeDataFingerprint` dengan menggabungkan 5 timestamp ISO penuh + 12 field angka (`~161` karakter), sedangkan skema Zod `backend/src/schemas/ai.ts` membatasi `dataFingerprint` pada `max(128)` karakter. Pengujian mock sebelumnya tidak mendeteksi ini karena memakai fixture pendek (`'fp-1'`).
- **Perbaikan**:
  1. [AppProvider.tsx](file:///c:/Users/Hype%20AMD/MARGINGUARD/frontend/src/app/AppProvider.tsx): Mengganti string panjang menjadi hash deterministik 64-bit ringkas (`fp-<16hex>-<salesCount>-<alertsCount>`, selalu ≤ 36 karakter).
  2. [backend/src/schemas/ai.ts](file:///c:/Users/Hype%20AMD/MARGINGUARD/backend/src/schemas/ai.ts): Memperluas batas `dataFingerprint` ke `max(256)` untuk kompatibilitas mundur.
  3. [aiContextBuilder.ts](file:///c:/Users/Hype%20AMD/MARGINGUARD/frontend/src/domain/aiContextBuilder.ts): Menambahkan pemotongan aman (`<= 195` karakter) pada item `assumptions` dan `dataWarnings`.
- **Regression Test**: Ditambahkan pada [backend/src/tests/ai.test.ts](file:///c:/Users/Hype%20AMD/MARGINGUARD/backend/src/tests/ai.test.ts) dan [frontend/src/tests/repository-and-isolation.test.tsx](file:///c:/Users/Hype%20AMD/MARGINGUARD/frontend/src/tests/repository-and-isolation.test.tsx).
- **Verifikasi Ulang Browser Nyata**: Seluruh 4 integrasi live Gemini AI + seluruh pertanyaan chatbot live lulus **100% `ai_live`** (`1,3–3,6 detik`, `0` failed requests).

### `BUG-31` (Severity: **Low** — Aksesibilitas Form)
- **Gejala**: Input pada modal Koreksi Penjualan di [FinancialsPage.tsx](file:///c:/Users/Hype%20AMD/MARGINGUARD/frontend/src/pages/FinancialsPage.tsx) (`Qty`, `Harga Jual`, `HPP Snapshot`, `Alasan Koreksi`) tidak memiliki pasangan `id` dan `htmlFor`.
- **Perbaikan**: Menambahkan `id` (`corr-qty`, `corr-sell`, `corr-hpp`, `corr-reason`) dan `htmlFor` pada keempat label di [FinancialsPage.tsx](file:///c:/Users/Hype%20AMD/MARGINGUARD/frontend/src/pages/FinancialsPage.tsx).

### Catatan Kosmetik Non-Blocker untuk Phase 2
- **Toast Kanan-Atas Menutup Sebagian Tombol Header Sementara**: Terlihat pada screenshot [08-risk-radar-putra.png](file:///c:/Users/Hype%20AMD/MARGINGUARD/docs/uat-screenshots/08-risk-radar-putra.png) dan [07-market-live.png](file:///c:/Users/Hype%20AMD/MARGINGUARD/docs/uat-screenshots/07-market-live.png), toast notifikasi pojok kanan atas sementara menutupi tombol aksi kanan atas hingga menghilang otomatis atau ditutup via `×`. Direkomendasikan diposisikan di *bottom-right* atau *top-center* pada redesign Phase 2.

---

## 3. Matriks Hasil UAT Lengkap (Sections A–K & 4 Viewports)

| ID | Area | Langkah Ringkas | Expected Result | Actual Result | Status | Bukti |
|---|---|---|---|---|---|---|
| A1 | Onboarding | Buka `http://localhost:3110` | Halaman landing terbuka rapi | `MarginGuard 2.0` tampil, 0 error | **PASS** | [01-landing-desktop.png](file:///c:/Users/Hype%20AMD/MARGINGUARD/docs/uat-screenshots/01-landing-desktop.png) |
| A2 | Onboarding | Buat profil `"Warung UAT Nusantara"` (Banten, target 40%) | Empty state jujur *"Belum cukup data untuk menilai kondisi usaha Anda"*, 0 data demo | Empty state tampil akurat, 0 transaksi fiktif | **PASS** | [02-onboarding-empty-dashboard.png](file:///c:/Users/Hype%20AMD/MARGINGUARD/docs/uat-screenshots/02-onboarding-empty-dashboard.png) |
| A3 | Profil | Pindah ke `Mi Ayam Putra (Demo)` lalu kembali ke `Warung UAT Nusantara` | Data terisolasi penuh | Putra tampil data Putra; kembali ke UAT tetap kosong | **PASS** | — |
| A4 | Persistensi | Reload halaman (`F5`) | Profil aktif tetap `Warung UAT Nusantara` | Heading `Ringkasan — Warung UAT Nusantara` utuh | **PASS** | — |
| C1 | Bahan | Buka `/app/bahan` | Tidak ada UI arsip *"Tampilkan bahan diarsipkan"* | `0` elemen arsip | **PASS** | — |
| C2 | Bahan | Ketik `"sawi"` pada form tambah bahan | 0 saran Minyak Sawit/Sapi; pesan tidak tersedia di API muncul | `suggestions=0`, tampil `"Harga sawi belum tersedia dalam data harga pangan..."` | **PASS** | [03-sawi-search-guard.png](file:///c:/Users/Hype%20AMD/MARGINGUARD/docs/uat-screenshots/03-sawi-search-guard.png) |
| C3 | Bahan | Tambah `"Sawi Hijau"` 2 kg Rp20.000 (manual, *Catat harga saja*) | Preview otomatis `Rp10.000/kg`, tanpa pengeluaran kas | Preview `Rp10.000/kg`, tersimpan bersih | **PASS** | — |
| C4 | Bahan | Ketik `"ayam"`, pilih `Daging Ayam Ras Segar`, 5000 g Rp200.000, *Pantau Otomatis*, *Catat pembelian & pengeluaran uang* | Konversi `g→kg` menghasilkan `Rp40.000/kg`, 1 pembelian kas | Preview `Rp40.000/kg`, badge *Pantau Otomatis* | **PASS** | — |
| C5 | Bahan | Tambah `"Minyak Kemasan UAT"` 1000 ml Rp20.000 | Konversi `ml→l` menghasilkan `Rp20.000/l` | Preview `Rp20.000/l` | **PASS** | — |
| C6 | Bahan | Klik *Catat Harga Saja* Sawi Hijau (1 kg = Rp12.000) | Harga satuan menjadi `Rp12.000/kg`, 0 transaksi kas baru | Tampil `Rp12.000/kg` | **PASS** | — |
| C7 | Bahan | Klik `Hapus` Minyak Kemasan → `Batal` → `Hapus` → `Ya, Hapus` | Modal konfirmasi tampil; Batal mempertahankan; Ya Hapus menghapus | `modal=true`, `afterBatal=true`, `goneAfterConfirm=true` | **PASS** | [04-ingredients-uat.png](file:///c:/Users/Hype%20AMD/MARGINGUARD/docs/uat-screenshots/04-ingredients-uat.png) |
| D1 | Produk | Buat `"Nasi Ayam UAT"` per porsi (jual Rp15k, ekstra Rp500, 100g ayam + 50g sawi) | HPP `Rp5.100`, Margin `66,00%` | `HPP=Rp5.100`, `66,00%` | **PASS** | — |
| D2 | Produk | Buka Kalkulator Target Margin 70% | Rekomendasi harga `Rp17.000` | `Rp17.000` ditampilkan | **PASS** | — |
| D3 | Produk | Buat `"Paket Katering Batch"` (yield 10, ekstra Rp5k → edit ekstra Rp6k) | HPP per porsi berubah `Rp5.100 → Rp5.200` | `Rp5.200` ditampilkan | **PASS** | [05-products-uat.png](file:///c:/Users/Hype%20AMD/MARGINGUARD/docs/uat-screenshots/05-products-uat.png) |
| D4 | Produk | Hapus `"Paket Katering Batch"` via modal konfirmasi | `Batal` mempertahankan; `Ya, Hapus` menghapus | `afterBatal=true`, `deleted=true` | **PASS** | — |
| F1 | Keuangan | Catat jual 10 porsi, biaya Rp20k + dummy Rp5k (hapus dengan modal), cek tab Pembelian | 1 pembelian kas (`Rp200k`), jual snapshot `Rp5.100`, hapus biaya aman | Semua sesuai | **PASS** | — |
| F2 | Keuangan | Koreksi penjualan dengan alasan audit | Modal koreksi tersimpan | Tersimpan bersih | **PASS** | — |
| D5 | Snapshot | Beli ayam baru 1 kg `Rp50.000` → cek HPP produk & snapshot jual lama | HPP sekarang `Rp6.100`, snapshot jual lama tetap `Rp5.100` | `currentHpp=Rp6.100`, `histSale=Rp5.100` | **PASS** | — |
| B1 | Dashboard | Verifikasi KPI, filter periode & penjelasan kondisi usaha | Omzet `Rp150.000`, Laba Ops `Rp79.000`, Kas Bersih `-Rp120.000`, penjelasan laba vs kas | Cocok persis + penjelasan penyebab | **PASS** | [06-dashboard-uat.png](file:///c:/Users/Hype%20AMD/MARGINGUARD/docs/uat-screenshots/06-dashboard-uat.png) |
| E1 | Harga Pangan | Buka `/app/pasar`, klik sinkronisasi manual | Sumber `PIHPS Bank Indonesia`, Banten, tanggal valid, tidak ada sawi palsu di katalog | `Rp39.900/kg`, `4 Des 2026`, `sawiFabricated=false` | **PASS** | [07-market-live.png](file:///c:/Users/Hype%20AMD/MARGINGUARD/docs/uat-screenshots/07-market-live.png) |
| E2 | Mock Failure | Mock API Pasar `503` & AI `429` | Pasar 503 tidak crash, HPP tetap `Rp6.500`, AI tampil `Analisis Otomatis Sederhana` tanpa `HTTP 429` | Semua terverifikasi | **PASS** | — |
| G1 | Risk Radar | Demo Putra simulasi ayam `+20%` | `Rp6.500→Rp6.900`, `45,83%→42,50%`, `-Rp400/porsi`, `-Rp24.000/hari` (proyeksi) | Cocok persis + kumulatif 7 hari `+21,52%` | **PASS** | [08-risk-radar-putra.png](file:///c:/Users/Hype%20AMD/MARGINGUARD/docs/uat-screenshots/08-risk-radar-putra.png) |
| G2 | Risk Radar | Klik simulasi `+20%` kedua kali | Deduplikasi: jumlah alert tetap `1` | `before=1, after=1` | **PASS** | — |
| G3 | Risk Radar | Cek `/app/produk` pasca sinyal pasar `+20%` | HPP aktual tetap `Rp6.500` | `Rp6.500` | **PASS** | — |
| G4 | Risk Radar | Cek Dashboard pasca sinyal `+20%` | Risiko prioritas `Rp24.000` & tombol *Simulasikan Solusi* tampil | `dashShowsRisk=true` | **PASS** | — |
| G5 | Risk Radar | Uji *Belum Tahu Harga Terbaru* & *Harga Beli Belum Berubah* | Belum tahu → tetap aktif; Belum berubah → selesai & HPP tetap `Rp6.500` | `stillActive=true`, `resolved=true`, `hpp=Rp6.500` | **PASS** | — |
| G6 | Risk Radar | Konfirmasi *Harga Beli Sudah Berubah* (5 kg `Rp220.000` = `Rp44k/kg`) | HPP aktual diperbarui menjadi `Rp6.700` | `Rp6.700` | **PASS** | — |
| H1 | Simulator | Klik *Simulasikan Solusi* dari Risk Radar → kunci kondisi awal | Banner konteks risiko + prefill otomatis; Baseline `Rp280k`, Opsi A `Rp307.5k` (`+Rp27.5k`, `51 porsi`), Opsi B `Rp256k` | Semua cocok persis | **PASS** | [09-simulator-putra.png](file:///c:/Users/Hype%20AMD/MARGINGUARD/docs/uat-screenshots/09-simulator-putra.png) |
| H2 | Simulator | Simpan skenario → hapus dengan konfirmasi → cek HPP aktual | `Batal` mempertahankan, `Ya Hapus` menghapus, HPP aktual tetap `Rp6.500` | Semua lulus | **PASS** | — |
| I1–I3 | Live Gemini (3 Integrasi) | Uji **Live Gemini** pada (1) Dashboard Health, (2) Profit Risk Radar, (3) Decision Simulator (`+Rp1.000`) | Ketiganya `Analisis MarginGuard AI` live (`ai_live`), menerima `Rp1.000`/`Rp27.500`, 0 nama model di UI | 3/3 `ai_live` (`1,7–2,0 dtk`), `noModelLeak=true` | **PASS** | [10-simulator-ai-live.png](file:///c:/Users/Hype%20AMD/MARGINGUARD/docs/uat-screenshots/10-simulator-ai-live.png), [11-dashboard-ai-live.png](file:///c:/Users/Hype%20AMD/MARGINGUARD/docs/uat-screenshots/11-dashboard-ai-live.png) |
| I0, I4 (8 Pertanyaan) | Chatbot AI & Pre-Router | Uji seluruh 8 pertanyaan prompt: `"Berapa harga sawi?"` (lokal), `"Siapa presiden Indonesia sekarang?"` (lokal), 5 pertanyaan bisnis live pada Putra + `"Mengapa usaha saya untung tetapi kas berkurang?"` live pada Bu Rani | 2 pertanyaan lokal 0 kuota Gemini; 6 pertanyaan bisnis `ai_live` akurat sesuai profil masing-masing, 0 nama model, 0 kebocoran lintas profil | 8/8 lulus (`1,3–3,6 dtk` untuk live Gemini) | **PASS** | [12-ai-chatbot-live.png](file:///c:/Users/Hype%20AMD/MARGINGUARD/docs/uat-screenshots/12-ai-chatbot-live.png) |
| J1–J5 | Riwayat Chatbot | Uji OFF→reload (tidak tersimpan), ON→reload (tersimpan + timestamp), hapus 1 percakapan (Q&A terhapus bersama), isolasi ke Bu Rani (+ 0 saran ayam), hapus semua riwayat (UI & `localStorage` bersih) | Seluruh 5 skenario privasi & isolasi riwayat lulus | 5/5 lulus (`localStorage=null` pasca clear) | **PASS** | [13-chat-history-cleared.png](file:///c:/Users/Hype%20AMD/MARGINGUARD/docs/uat-screenshots/13-chat-history-cleared.png) |
| K1 | Pengaturan | Ubah lokasi `"Ciputat UAT Terverifikasi"` & ambang `7%`, reload, cek kartu status AI | Pengaturan persisten; 0 API key & 0 nama model di UI | Tersimpan & bersih | **PASS** | [14-settings-uat.png](file:///c:/Users/Hype%20AMD/MARGINGUARD/docs/uat-screenshots/14-settings-uat.png) |
| VP1–VP4 | 4 Viewports | Audit seluruh 9 rute pada `1440×900`, `1280×720`, `768×1024`, dan `390×844` | 0 horizontal overflow (`<= 1px`) pada 36 kombinasi rute×viewport | 36/36 kombinasi **0 overflow** | **PASS** | [15-laptop-1280x720.png](file:///c:/Users/Hype%20AMD/MARGINGUARD/docs/uat-screenshots/15-laptop-1280x720.png), [16-tablet-768x1024.png](file:///c:/Users/Hype%20AMD/MARGINGUARD/docs/uat-screenshots/16-tablet-768x1024.png), [17-mobile-390x844-dashboard.png](file:///c:/Users/Hype%20AMD/MARGINGUARD/docs/uat-screenshots/17-mobile-390x844-dashboard.png), [18-mobile-390x844-risiko.png](file:///c:/Users/Hype%20AMD/MARGINGUARD/docs/uat-screenshots/18-mobile-390x844-risiko.png) |

---

## 4. Log Observability Live Gemini Selama UAT (Tanpa Secret/PII)

Seluruh panggilan live Gemini selama UAT tercatat bersih pada server log (`upstreamAttempts=1`, 0 fallback, 0 secret/PII):
- Decision Simulator (`scenario_comparison`): `ai_live`, ~2.000 ms
- Profit Risk Radar (`risk_explanation`): `ai_live`, ~1.900 ms
- Dashboard Health (`health_analysis`): `ai_live`, ~1.700 ms
- Chatbot 6 pertanyaan live (`general_qa`, Putra + Bu Rani): `ai_live`, `1.285–3.632 ms`, token `1.753–2.551` total/request
- Chatbot 2 pertanyaan lokal (`"Berapa harga sawi?"`, `"Siapa presiden Indonesia sekarang?"`): **0 panggilan upstream Gemini**

---

## 5. Keterbatasan yang Masih Tersisa

1. **UAT Manusia oleh Tim / UMKM**: Belum ditandatangani manusia; tim MUDAY disarankan melakukan 10 menit *walkthrough* langsung di Chrome sebelum memulai Phase 2.
2. **In-Memory Single-Instance Cache & Limiter**: Cache & limiter RPM/RPD berjalan per proses Node.js.
3. **Penyimpanan Browser (`localStorage`)**: Isolasi profil bersifat lokal per browser, bukan autentikasi multi-tenant server-side.
4. **Ketergantungan Layanan Eksternal**: Ketersediaan Google Gemini API dan `harga-pangan.fly.dev` berada di luar kendali aplikasi, namun terlindungi penuh oleh fallback deterministik dan cache `stale`.
5. **Kosmetik Toast Kanan-Atas**: Akan disempurnakan bersama Light/Dark/System Mode pada Phase 2.
