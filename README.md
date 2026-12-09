<p align="center">
  <img src="frontend/public/marginguard-logo.png" alt="Logo MarginGuard" width="84" />
</p>

# MarginGuard

**Know your costs. Protect your profits.**

Aplikasi perlindungan margin keuntungan dan pendukung keputusan bisnis berbasis data untuk UMKM kuliner Indonesia — dikembangkan oleh **Tim MUDAY** untuk **TECHCOMFEST 2027** (Economy & Digital Empowerment / UMKM, SDG 8).

---

## 1. Permasalahan UMKM yang Diselesaikan

Pelaku UMKM kuliner sering mengalami penurunan keuntungan tanpa menyadari penyebab pastinya karena:

- **Harga bahan baku berfluktuasi cepat** sementara harga jual menu tetap statis.
- **Perhitungan HPP masih perkiraan** atau memakai satuan beli yang tidak konsisten (`kg` vs `g`, `l` vs `ml`).
- **Laba usaha tercampur dengan arus kas pribadi**, sehingga usaha terlihat ramai namun kas menipis.
- **Keputusan menaikkan harga atau mengubah porsi** diambil tanpa simulasi dampak terhadap volume penjualan minimum.

---

## 2. Solusi yang Ditawarkan

MarginGuard bukan POS atau pembukuan generik. Aplikasi ini menghubungkan catatan harga beli bahan aktual, acuan harga pangan pasar tradisional (PIHPS Bank Indonesia), kalkulasi HPP deterministik, pemisahan laba usaha vs arus kas, serta simulasi keputusan dalam satu alur kerja yang ramah mobile.

- **Mesin Kalkulasi Deterministik**: Seluruh angka HPP, margin, laba operasional, dan arus kas dihitung oleh domain engine aplikasi tanpa ketergantungan pada AI.
- **Mode Dual-Access**:
  - **Usaha Saya (Google Auth + Supabase PostgreSQL)**: 1 usaha aktif per akun, isolasi data antar akun via Row Level Security (`FORCE RLS` pada 26 tabel), sinkronisasi lintas perangkat, dan Web Push Notification.
  - **Mode Demo (Tanpa Login)**: Profil contoh (*Mi Ayam Putra* dan *Kedai Es Teh Bu Rani*) terisolasi penuh di browser untuk eksplorasi langsung tanpa menyentuh database akun.

---

## 3. Fitur Unggulan

- **Dashboard Ringkas (Desktop & Mobile)**: 4 KPI utama (*Total Penjualan*, *Persentase Keuntungan*, *Estimasi Laba Usaha*, *Arus Kas Bersih*), filter periode, dan grafik tren.
- **Bahan Baku & Riwayat Pembelian**: Pencatatan harga beli aktual, konversi satuan otomatis (`kg ↔ g`, `l ↔ ml`, `pcs`), serta pemantauan harga pasar (*Pantau Otomatis*, *Indikasi Tren*, *Catat Manual*).
- **Produk, Resep & Kalkulasi HPP**: Penyusunan resep per porsi, perhitungan HPP otomatis, deteksi margin di bawah target, dan rekomendasi harga jual minimum.
- **Keuangan & Pemisahan Kas**: Catatan penjualan (dengan snapshot HPP saat transaksi), pembelian bahan, pengeluaran operasional vs kas produksi HPP, serta modal/dana pribadi.
- **Harga Pangan (PIHPS)**: Acuan harga komoditas per provinsi/pasar beserta grafik riwayat 7–30 hari.
- **Profit Risk Radar**: Deteksi dini dampak kenaikan harga bahan terhadap HPP dan margin per produk, lengkap dengan alur konfirmasi harga aktual pemasok.
- **Decision Simulator**: Uji skenario perubahan harga jual, kenaikan harga bahan, dan volume penjualan berbasis *baseline* terkunci tanpa mengubah data asli.
- **Asisten AI MarginGuard**: Penjelasan angka usaha dalam bahasa Indonesia sederhana berbasis Google Gemini API, dengan validasi faktual, privasi terkelola, serta *fallback* otomatis ke **Analisis Otomatis Sederhana**.
- **PWA & Smart Web Push Notification**: Dapat diinstal ke layar utama Android/iOS/Desktop, memiliki halaman offline, dan mendukung pengingat harga pangan terjadwal.

---

## 4. Screenshot Produk

| Landing Page (Dual Mode) | Dashboard Usaha |
|---|---|
| ![Landing Page](docs/screenshots/landing-desktop.png) | ![Dashboard](docs/screenshots/dashboard-desktop.png) |

| Profit Risk Radar | Asisten AI MarginGuard | Tampilan Mobile |
|---|---|---|
| ![Risk Radar](docs/screenshots/risk-radar-desktop.png) | ![Asisten AI](docs/screenshots/ai-assistant-desktop.png) | ![Mobile Dashboard](docs/screenshots/dashboard-mobile.png) |

---

## 5. Live Demo

- **URL Produksi:** https://marginguard-umber.vercel.app
- Dapat langsung dicoba tanpa login melalui **Mode Demo** (*Mi Ayam Putra* / *Kedai Es Teh Bu Rani*), atau masuk menggunakan **Akun Google** untuk menyimpan data usaha di cloud.

---

## 6. Tech Stack

- **Frontend**: React 19, TypeScript, Vite 6, Tailwind CSS 4, React Router 7, Recharts, Fuse.js, Lucide React, Zod, PWA Service Worker (`frontend/public/sw.js`)
- **Backend**: Node.js (>= 20), Express 4, TypeScript, Zod, Helmet, Compression, CORS, `web-push` (VAPID)
- **Database & Auth**: Supabase (PostgreSQL, Google OAuth PKCE, `FORCE RLS`, `pg_cron` + `pg_net`)
- **Integrasi Eksternal**: Food Price Reference API (PIHPS aggregator), Google Gemini API (`gemini-3.5-flash-lite`)
- **Hosting & Pengujian**: Vercel (SPA/PWA + Serverless `/api/*`), Vitest, Supertest, Testing Library, Playwright

---

## 7. Arsitektur Sistem

MarginGuard dideploy dengan arsitektur **single-origin** di **Vercel + Supabase**:

- **Frontend SPA/PWA (`frontend/dist`)** disajikan langsung oleh Vercel CDN.
- **Backend Express (`backend/dist`)** dibungkus melalui Vercel Serverless Function [`api/index.mjs`](api/index.mjs) sehingga seluruh endpoint `/api/*` berjalan pada origin yang sama (first-party cookies untuk sesi Mode Demo).
- **Supabase PostgreSQL (`ap-southeast-1`)** menyimpan data usaha terisolasi (`FORCE RLS` pada 26 tabel), preferensi persetujuan privasi AI, langganan Web Push, kuota harian AI, serta penjadwalan `pg_cron` setiap 6 jam ke `POST /api/cron/price-alerts`.

Detail arsitektur lengkap tersedia di [`docs/ARCHITECTURE.md`](docs/ARCHITECTURE.md) dan [`docs/DEPLOYMENT_GUIDE.md`](docs/DEPLOYMENT_GUIDE.md).

---

## 8. Cara Instalasi dan Menjalankan Aplikasi

### Prasyarat

- **Node.js** `>= 20` dan npm workspaces
- **Project Supabase** *(opsional jika hanya mencoba Mode Demo lokal; wajib untuk login Google & penyimpanan cloud)*

### Langkah Instalasi

```powershell
# 1. Instal seluruh dependensi monorepo (root, frontend, backend)
npm install

# 2. Salin template environment (jangan commit file .env asli)
Copy-Item backend\.env.example backend\.env
Copy-Item frontend\.env.example frontend\.env.local

# 3. (Opsional) Generate pasangan kunci VAPID untuk Web Push Notification
npm run generate:vapid --workspace backend

# 4. Jalankan frontend (http://localhost:5173) dan backend (http://localhost:3001)
npm run dev
```

### Perintah Verifikasi

```powershell
npm run lint        # ESLint backend & frontend
npm run typecheck   # TypeScript strict check backend & frontend
npm run test        # Unit & integration tests (Vitest + Supertest)
npm run build       # Production build backend & frontend
npm run test:e2e    # Playwright end-to-end tests
```

---

## 9. Environment Variables

Seluruh daftar variabel tersedia pada [`backend/.env.example`](backend/.env.example) dan [`frontend/.env.example`](frontend/.env.example). Jangan pernah menyimpan kunci rahasia pada variabel `VITE_*` atau melakukan commit terhadap `.env` / `.env.local`.

| Lokasi | Variabel | Fungsi |
|---|---|---|
| Frontend (`VITE_*`) | `VITE_SUPABASE_URL`, `VITE_SUPABASE_PUBLISHABLE_KEY` | URL project & publishable key Supabase untuk Google Auth |
| Frontend (`VITE_*`) | `VITE_API_BASE_URL` | Kosongkan pada Vercel same-origin; isi URL backend bila dipisah |
| Backend | `PORT`, `CORS_ALLOWED_ORIGINS`, `FOOD_PRICE_API_BASE_URL`, `MARKET_REQUEST_TIMEOUT_MS` | Port server, allowlist CORS, dan endpoint PIHPS |
| Backend | `SUPABASE_URL`, `SUPABASE_PUBLISHABLE_KEY`, `SUPABASE_SECRET_KEY` | Verifikasi JWT & operasi privileged server (`service_role`) |
| Backend | `AI_PROVIDER_MODE`, `AI_ENABLED`, `GEMINI_API_KEY`, `GEMINI_MODEL`, `AI_DATA_POLICY` | Konfigurasi Gemini AI & kebijakan privasi (`demo_only` / `restricted` / `production`) |
| Backend | `AI_DAILY_USER_QUOTA`, `AI_DEMO_DAILY_SESSION_QUOTA`, `AI_DEMO_RATE_LIMIT_RPM`, `AI_DEMO_GLOBAL_RPD`, `DEMO_SESSION_SECRET` | Batas kuota harian WIB & penandatanganan sesi Mode Demo |
| Backend | `VAPID_PUBLIC_KEY`, `VAPID_PRIVATE_KEY`, `VAPID_SUBJECT`, `CRON_SECRET` | Web Push Notification & otorisasi cron `/api/cron/price-alerts` |

---

## 10. Dokumentasi Teknis

- [`docs/PRD.md`](docs/PRD.md) — Product Requirements Document
- [`docs/ARCHITECTURE.md`](docs/ARCHITECTURE.md) — Arsitektur frontend, backend, dan keamanan
- [`docs/DATABASE.md`](docs/DATABASE.md) — Skema 26 tabel PostgreSQL, RPC atomik, migrasi & backup
- [`docs/ERD.md`](docs/ERD.md) — Entity Relationship Diagram
- [`docs/BUSINESS_RULES.md`](docs/BUSINESS_RULES.md) — Aturan bisnis deterministik (`BR01`–`BR25`)
- [`docs/API_CONTRACT.md`](docs/API_CONTRACT.md) — Kontrak endpoint REST API
- [`docs/AI_ARCHITECTURE.md`](docs/AI_ARCHITECTURE.md) — Arsitektur AI, grounding faktual, privasi & kuota
- [`docs/TESTING_REPORT.md`](docs/TESTING_REPORT.md) — Ringkasan hasil pengujian unit, integrasi, E2E & UAT
- [`docs/SECURITY_AUDIT_REPORT.md`](docs/SECURITY_AUDIT_REPORT.md) — Audit keamanan produksi & RLS
- [`docs/DEPLOYMENT_GUIDE.md`](docs/DEPLOYMENT_GUIDE.md) — Panduan deployment Vercel + Supabase
- [`docs/SUPABASE_SETUP_GUIDE.md`](docs/SUPABASE_SETUP_GUIDE.md) — Panduan setup Supabase & Google OAuth
- [`docs/PWA_SETUP.md`](docs/PWA_SETUP.md) — Konfigurasi Progressive Web App
- [`docs/PUSH_NOTIFICATION_SETUP.md`](docs/PUSH_NOTIFICATION_SETUP.md) — Konfigurasi Web Push & cron

---

## 11. Anggota Tim MUDAY

Dikembangkan oleh **Tim MUDAY** (3 anggota) untuk kompetisi **TECHCOMFEST 2027**.

---

## 12. Atribusi dan Referensi

- **Integrasi AI**: MarginGuard menggunakan **Google Gemini API** (`gemini-3.5-flash-lite`) sebagai asisten penjelas berbasis konteks ringkasan yang disanitasi oleh server. Seluruh perhitungan HPP, margin, laba, arus kas, dan simulasi bersifat deterministik di mesin internal MarginGuard dan tetap berfungsi penuh tanpa AI.
- **Data Acuan Harga Pangan**: Referensi harga komoditas pasar tradisional diambil melalui aggregator API PIHPS Bank Indonesia ([`harga-pangan.fly.dev`](https://harga-pangan.fly.dev)) sebagai patokan pemantauan tren, terpisah dari harga beli aktual pemasok masing-masing usaha.
- **Infrastruktur & Pustaka Open-Source**: React, TypeScript, Vite, Tailwind CSS, Express, Supabase (`@supabase/supabase-js`), Recharts, Fuse.js, Zod, Lucide Icons, `web-push`, Vitest, dan Playwright.
