# MarginGuard — Deployment Guide (Vercel + Supabase)

MarginGuard berjalan dengan arsitektur **1 domain (*same-origin*)** menggunakan **Vercel** (SPA/PWA statis + Serverless Express API) dan **Supabase** (PostgreSQL + Google OAuth + `pg_cron`).

---

## 1. Arsitektur Produksi (Vercel + Supabase)

- **[`vercel.json`](../vercel.json)** (root repository) menjalankan `npm ci --include=dev` & `npm run build`, menyajikan frontend dari `frontend/dist`, serta meneruskan `/api/*` ke Vercel Node.js Function **[`api/index.mjs`](../api/index.mjs)** (`maxDuration: 60`, `includeFiles: "backend/dist/**"`).
- **Root Directory di Vercel:** `.` (root repository) dengan Framework Preset `Other`.
- **Keuntungan Same-Origin:** `VITE_API_BASE_URL` dibiarkan kosong sehingga seluruh request `/api/*` menjadi first-party, cookie `HttpOnly` Mode Demo berjalan tanpa kendala third-party cookies, dan kuota AI maupun notifikasi tersimpan persisten di Supabase PostgreSQL.
- **Database & Cron (`ap-southeast-1`):** Migrasi `0001`–`0005` dijalankan berurutan di Supabase SQL Editor (`26` tabel dengan `FORCE RLS`), ditambah ekstensi `pg_cron` + `pg_net` untuk memanggil `POST https://<domain-vercel>/api/cron/price-alerts` setiap 6 jam (`0 */6 * * *`) dengan header `X-Cron-Secret`.

---

## 2. Environment Variables (Vercel Project Settings)

- **Publik (masuk ke bundle browser, hanya `VITE_*`):**
  - `VITE_SUPABASE_URL`
  - `VITE_SUPABASE_PUBLISHABLE_KEY`
- **Server-Only (hanya terbaca oleh `/api/*` di Vercel Function, tanpa prefix `VITE_*`):**
  - `NODE_ENV=production`
  - `SUPABASE_URL`, `SUPABASE_PUBLISHABLE_KEY`, `SUPABASE_SECRET_KEY`
  - `AI_ENABLED=true`, `AI_PROVIDER_MODE=gemini`, `GEMINI_API_KEY`, `GEMINI_MODEL=gemini-3.5-flash-lite`
  - `AI_DATA_POLICY=demo_only` *(atau `production` apabila akun & ketentuan privasi telah disetujui)*
  - `AI_DAILY_USER_QUOTA=20`, `AI_DEMO_DAILY_SESSION_QUOTA=5`, `AI_DEMO_RATE_LIMIT_RPM=2`, `AI_DEMO_GLOBAL_RPD=50`
  - `VAPID_PUBLIC_KEY`, `VAPID_PRIVATE_KEY`, `VAPID_SUBJECT`
  - `CRON_SECRET`, `DEMO_SESSION_SECRET`
  - `CORS_ALLOWED_ORIGINS=https://<domain-vercel-anda>`

---

## 3. Konfigurasi Auth & Cron di Supabase

1. Jalankan migrasi `0001`–`0005` di **Supabase Dashboard → SQL Editor** dan pastikan `rowsecurity = true` pada seluruh 26 tabel di schema `public`.
2. Pada **Supabase Dashboard → Authentication → URL Configuration**:
   - **Site URL:** `https://<domain-vercel-anda>`
   - **Redirect URLs:** `https://<domain-vercel-anda>/auth/callback`, `https://<domain-vercel-anda>`, dan `http://localhost:5173/auth/callback` (development lokal).
3. Pada **Google Cloud Console → OAuth 2.0 Client IDs**, pastikan callback Supabase (`https://<project-ref>.supabase.co/auth/v1/callback`) terdaftar pada Authorized redirect URIs.
4. Aktifkan `pg_cron` dan `pg_net` di **Supabase Dashboard → Database → Extensions**, lalu jadwalkan cron 6 jam sekali:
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

## 4. Verifikasi Pasca-Deploy (Smoke Test)

```powershell
$env:FRONTEND_URL="https://<domain-vercel-anda>"
$env:BACKEND_URL="https://<domain-vercel-anda>"
node scripts/smoke-deploy.mjs
```
Skrip memverifikasi: `BACKEND_HEALTH`, `MARKET_PROVINCES`, `NOTIFICATIONS_CONFIG_PUBLIC_ONLY`, `CRON_REJECTS_UNAUTHENTICATED`, dan `PWA_MANIFEST_AND_SW`.

---

## 5. Rollback & Backup

- **Rollback Aplikasi:** Vercel Dashboard → Deployments → pilih deployment stabil sebelumnya → **Promote to Production**.
- **Backup Database:** Jalankan `pg_dump --schema=public` secara berkala sebelum migrasi baru (lihat [`docs/DATABASE.md`](DATABASE.md)).
