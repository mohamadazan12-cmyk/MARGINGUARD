# MarginGuard — Deployment Guide (Frontend, Backend, Supabase & Cron)

> [!IMPORTANT]
> **Status Deployment Saat Ini:** Konfigurasi deployment telah disiapkan dan diuji lokal secara penuh (`npm run build` + `scripts/smoke-deploy.mjs` 5/5 PASS). **Belum ada deployment publik, provisioning, atau aktivasi billing yang dilakukan** sampai Anda menyetujui platform dan konfigurasi akhirnya.

---

## 0. Opsi Direkomendasikan (Paling Ringkas) — Vercel + Supabase Saja (Tanpa Render)

Repository kini mendukung deployment **1 domain (*same-origin*)** cukup dengan **Vercel + Supabase**:
- [`vercel.json`](file:///c:/Users/Hype%20AMD/MARGINGUARD/vercel.json) (root repo) mem-build `backend` + `frontend`, menyajikan SPA/PWA dari `frontend/dist`, dan mengarahkan seluruh `/api/*` ke Vercel Node.js Function [`api/index.mjs`](file:///c:/Users/Hype%20AMD/MARGINGUARD/api/index.mjs) (`maxDuration: 60`, `includeFiles: "backend/dist/**"`).
- **Keuntungan:** Hanya 2 platform (Vercel + Supabase), tanpa sleep 15 menit Render Free, `VITE_API_BASE_URL` tidak perlu diisi (kosong = same-origin `/api/*`), cookie `HttpOnly` Mode Demo menjadi *first-party cookie*, serta kuota akun (`20/hari`), kuota sesi demo (`5/hari`), `2 RPM`, dan plafon global demo (`50/hari`) semuanya tersimpan persisten di PostgreSQL Supabase.
- **Root Directory di Vercel:** biarkan **`.` (root repository)** — JANGAN ubah ke `frontend`.
- **Environment Variables di Vercel (Project Settings → Environment Variables):**
  - *Publik (hanya 2 variabel `VITE_*` yang masuk browser):* `VITE_SUPABASE_URL`, `VITE_SUPABASE_PUBLISHABLE_KEY`
  - *Server-only (tanpa prefix `VITE_*` — hanya terbaca di `/api/*`, tidak pernah bocor ke bundle frontend):* `NODE_ENV=production`, `AI_ENABLED=true`, `AI_PROVIDER_MODE=gemini`, `GEMINI_API_KEY`, `GEMINI_MODEL=gemini-2.5-flash`, `AI_DATA_POLICY=demo_only` *(atau `production` bila memakai Paid Tier)*, `AI_DAILY_USER_QUOTA=20`, `AI_DEMO_DAILY_SESSION_QUOTA=5`, `AI_DEMO_RATE_LIMIT_RPM=2`, `AI_DEMO_GLOBAL_RPD=50`, `SUPABASE_URL`, `SUPABASE_PUBLISHABLE_KEY`, `SUPABASE_SECRET_KEY`, `VAPID_PUBLIC_KEY`, `VAPID_PRIVATE_KEY`, `VAPID_SUBJECT`, `CRON_SECRET`, `DEMO_SESSION_SECRET`, `CORS_ALLOWED_ORIGINS=https://<domain-vercel-anda>`.
- **Jadwal Cron 6 Jam Sekali langsung dari Supabase (`pg_cron` + `pg_net`):** Aktifkan ekstensi `pg_cron` dan `pg_net` di **Supabase Dashboard → Database → Extensions**, lalu jalankan SQL berikut di **SQL Editor**:
  ```sql
  SELECT cron.schedule(
    'marginguard-price-alerts-6h',
    '0 */6 * * *',
    $$
    SELECT net.http_post(
      url := 'https://<domain-vercel-anda>/api/cron/price-alerts',
      headers := jsonb_build_object(
        'Content-Type', 'application/json',
        'X-Cron-Secret', '<CRON_SECRET_ANDA>'
      ),
      body := '{}'::jsonb
    );
    $$
  );
  ```

---

## 1. Evaluasi Jujur Platform Free Tier (Arsitektur Split Alternatif: Vercel + Render)

MarginGuard terdiri dari 3 lapisan: **Frontend Vite SPA/PWA**, **Backend Express API + Web Push + Cron Endpoint**, dan **Database Supabase PostgreSQL**.

| Komponen | Rekomendasi Platform | Batas Free Tier & Realitas Operasional | Catatan Kritis |
|---|---|---|---|
| **Frontend (SPA + PWA)** | **Vercel (Hobby)** *(konfigurasi siap di [`frontend/vercel.json`](file:///c:/Users/Hype%20AMD/MARGINGUARD/frontend/vercel.json))* | HTTPS otomatis, CDN global, kompresi Brotli/Gzip otomatis, SPA rewrite, header keamanan & SW `no-cache`. | Batas Hobby: penggunaan non-komersial/evaluasi & batas bandwidth bulanan. Sangat ideal untuk Closed Beta UMKM. |
| **Backend (Express + Push)** | **Render (Web Service Free)** *(konfigurasi siap di [`render.yaml`](file:///c:/Users/Hype%20AMD/MARGINGUARD/render.yaml) & [`backend/Dockerfile`](file:///c:/Users/Hype%20AMD/MARGINGUARD/backend/Dockerfile))* | Mendukung Node/Docker + HTTPS otomatis (`750 jam/bulan`). | **PERINGATAN FREE TIER:** Instance Render Free **tidur (*spin down*) setelah ~15 menit idle** (cold start ~30–50 dtk) dan **tidak** menjamin *in-process* `setInterval` berjalan 24/7. Oleh karena itu, MarginGuard menggunakan endpoint **`POST /api/cron/price-alerts`** yang dipicu eksternal! |
| **Scheduled Cron Trigger** | **GitHub Actions (`schedule`)** atau **cron-job.org (Free)** | Memanggil `POST https://<backend>/api/cron/price-alerts` dengan header `X-Cron-Secret` setiap 6 jam (`0 */6 * * *`). | Jauh lebih andal daripada background worker di free tier; secara otomatis membangunkan Render Free lalu memproses pemantauan harga & push. *(Pastikan timeout HTTP scheduler ≥ 60 dtk untuk menampung cold start Render Free.)* |
| **Database & Auth** | **Supabase (Free Tier — `ap-southeast-1`)** | PostgreSQL 500 MB, 50.000 MAU Auth (Google OAuth), FORCE RLS penuh. | **PERINGATAN FREE TIER:** Proyek Supabase Free dapat di-pause otomatis setelah 7 hari tanpa aktivitas; backup harian otomatis hanya di Pro tier → lakukan backup manual `pg_dump` berkala sesuai [`docs/BACKUP_AND_RECOVERY.md`](file:///c:/Users/Hype%20AMD/MARGINGUARD/docs/BACKUP_AND_RECOVERY.md). |

*Alternatif Backend Berbayar Rendah (tanpa cold start saat Closed Beta berjalan aktif):* Render Starter (\$7/bln) atau Railway Hobby (\$5/bln). **Jangan** menaruh backend Express + cron pada hosting statis semata.

---

## 2. Langkah 1 — Konfigurasi Supabase Manual (Wajib Sebelum Deploy)

1. **Rotasi `SUPABASE_SECRET_KEY`** di Supabase Dashboard → **Project Settings → API Keys** (direkomendasikan karena kunci lama sempat dibagikan di chat).
2. Buka **Supabase Dashboard → SQL Editor → New query**, salin isi [`supabase/migrations/0005_notifications_push_and_demo_quota.sql`](file:///c:/Users/Hype%20AMD/MARGINGUARD/supabase/migrations/0005_notifications_push_and_demo_quota.sql), lalu klik **Run**.
3. Verifikasi seluruh **26 tabel** memiliki `rowsecurity = true`:
   ```sql
   SELECT tablename, rowsecurity
   FROM pg_tables
   WHERE schemaname = 'public'
   ORDER BY tablename;
   ```
4. Setelah mendapatkan URL produksi Frontend (mis. `https://marginguard.vercel.app`), buka **Supabase Dashboard → Authentication → URL Configuration**:
   - **Site URL:** `https://marginguard.vercel.app`
   - **Redirect URLs:** tambahkan:
     - `https://marginguard.vercel.app/auth/callback`
     - `https://marginguard.vercel.app`
     - *(tetap pertahankan `http://localhost:5173/auth/callback` untuk development lokal)*
5. Buka **Google Cloud Console → APIs & Services → Credentials → OAuth 2.0 Client IDs**:
   - Pastikan **Authorized JavaScript origins** mencantumkan `https://marginguard.vercel.app`.
   - Pastikan **Authorized redirect URIs** tetap mengarah ke callback Supabase (`https://<project-ref>.supabase.co/auth/v1/callback`).

---

## 3. Langkah 2 — Generate Secret Produksi (VAPID, Cron, Demo Session)

Jalankan di komputer lokal Anda (jangan simpan di Git):
```powershell
# 1. Generate VAPID keypair
npm run generate:vapid --workspace backend

# 2. Generate CRON_SECRET dan DEMO_SESSION_SECRET acak 32-byte hex
node -e "console.log('CRON_SECRET=' + require('crypto').randomBytes(32).toString('hex')); console.log('DEMO_SESSION_SECRET=' + require('crypto').randomBytes(32).toString('hex'));"
```

---

## 4. Langkah 3 — Tutorial Deployment Backend (Render / Docker)

### Opsi A: Menggunakan Render (`render.yaml`)
1. Setelah branch di-merge & di-push ke GitHub, buka **Render Dashboard → New → Blueprint** (atau **Web Service** langsung dari repo).
2. Jika memakai **Web Service** manual:
   - **Runtime:** Docker (pilih `backend/Dockerfile` dengan Docker Context `.` root repo) **atau** Node:
     - Build Command: `npm ci && npm run build --workspace backend`
     - Start Command: `node backend/dist/index.js`
   - **Health Check Path:** `/api/health`
3. Isi seluruh **Environment Variables** pada Render (mengacu pada [`backend/.env.example`](file:///c:/Users/Hype%20AMD/MARGINGUARD/backend/.env.example)):
   - `NODE_ENV=production`
   - `SERVE_FRONTEND=false`
   - `CORS_ALLOWED_ORIGINS=https://marginguard.vercel.app` *(wajib cocok persis dengan URL Vercel Anda, tanpa trailing slash)*
   - `SUPABASE_URL=https://<project-ref>.supabase.co`
   - `SUPABASE_PUBLISHABLE_KEY=<publishable_key>`
   - `SUPABASE_SECRET_KEY=<rotated_secret_key>`
   - `AI_PROVIDER_MODE=gemini`, `AI_ENABLED=true`, `GEMINI_API_KEY=<key>`, `GEMINI_MODEL=gemini-2.5-flash`
   - `AI_DATA_POLICY=demo_only` *(pertahankan fail-closed selama Gemini Free Tier)*
   - `AI_DEMO_DAILY_SESSION_QUOTA=5`, `AI_DEMO_RATE_LIMIT_RPM=2`, `AI_DEMO_GLOBAL_RPD=50`, `AI_DAILY_USER_QUOTA=20`
   - `VAPID_PUBLIC_KEY=<public>`, `VAPID_PRIVATE_KEY=<private>`, `VAPID_SUBJECT=mailto:admin@domain-anda.com`
   - `CRON_SECRET=<secret_32_byte>`, `DEMO_SESSION_SECRET=<secret_32_byte>`
4. Deploy dan catat URL backend HTTPS Anda (mis. `https://marginguard-api.onrender.com`).

---

## 5. Langkah 4 — Tutorial Deployment Frontend (Vercel)

1. Buka **Vercel Dashboard → Add New → Project** → pilih repository GitHub `MARGINGUARD`.
2. Atur konfigurasi build:
   - **Root Directory:** `frontend` *(Vercel otomatis membaca [`frontend/vercel.json`](file:///c:/Users/Hype%20AMD/MARGINGUARD/frontend/vercel.json))*
   - **Framework Preset:** Vite
   - **Install Command:** `npm ci` *(di monorepo, jika root directory `frontend`, gunakan `cd .. && npm ci` atau atur Root Directory `.` dengan Build Command `npm run build --workspace frontend` dan Output Directory `frontend/dist`)*
   - **Build Command:** `npm run build` (jika Root Directory `frontend`) atau `npm run build --workspace frontend` (jika Root Directory `.`)
   - **Output Directory:** `dist` (jika Root Directory `frontend`) atau `frontend/dist` (jika Root Directory `.`)
3. Tambahkan **Environment Variables** Frontend (mengacu pada [`frontend/.env.example`](file:///c:/Users/Hype%20AMD/MARGINGUARD/frontend/.env.example) — **HANYA kunci publik `VITE_*`**):
   - `VITE_SUPABASE_URL=https://<project-ref>.supabase.co`
   - `VITE_SUPABASE_PUBLISHABLE_KEY=<publishable_key>`
   - `VITE_API_BASE_URL=https://marginguard-api.onrender.com` *(tanpa trailing slash)*
4. Klik **Deploy** → catat URL HTTPS produksi Anda (mis. `https://marginguard.vercel.app`) lalu pastikan sudah dimasukkan ke `CORS_ALLOWED_ORIGINS` di Render dan **Site URL / Redirect URLs** di Supabase.

---

## 6. Langkah 5 — Jadwal Cron Pemantauan Harga & Smoke Test Pasca-Deploy

### A. Menjadwalkan Cron (Contoh `cron-job.org` atau GitHub Actions)
- **URL:** `POST https://marginguard-api.onrender.com/api/cron/price-alerts`
- **Header:** `X-Cron-Secret: <CRON_SECRET>`
- **Jadwal disarankan:** setiap 6 jam (`0 */6 * * *`, mis. 00:00, 06:00, 12:00, 18:00 WIB) — timeout HTTP `60 detik`.

### B. Menjalankan Deployment Smoke Test
Setelah frontend dan backend aktif di HTTPS:
```powershell
$env:FRONTEND_URL="https://marginguard.vercel.app"
$env:BACKEND_URL="https://marginguard-api.onrender.com"
node scripts/smoke-deploy.mjs
```
Skrip memverifikasi otomatis: `BACKEND_HEALTH`, `MARKET_PROVINCES` (≥ 30 provinsi), `NOTIFICATIONS_CONFIG_PUBLIC_ONLY` (bebas private key), `CRON_REJECTS_UNAUTHENTICATED` (HTTP 401/503), dan `PWA_MANIFEST_AND_SW`.

---

## 7. Prosedur Backup & Rollback

- **Rollback Frontend (Vercel):** Vercel Dashboard → Deployments → pilih deployment stabil sebelumnya → **Promote to Production** (instan < 10 dtk).
- **Rollback Backend (Render):** Render Dashboard → Events / Deploys → **Rollback to previous deploy**.
- **Database Safety:** Migrasi `0005` bersifat additive penuh — rollback kode backend/frontend ke versi Phase 3 tidak merusak tabel eksisting. Untuk prosedur backup `pg_dump` dan pemulihan data penuh, lihat [`docs/BACKUP_AND_RECOVERY.md`](file:///c:/Users/Hype%20AMD/MARGINGUARD/docs/BACKUP_AND_RECOVERY.md).
