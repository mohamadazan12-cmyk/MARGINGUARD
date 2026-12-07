# MarginGuard — Panduan Setup Supabase Cloud (Step-by-Step)

Panduan ini disusun untuk menyiapkan database cloud, autentikasi, dan Row Level Security (RLS) MarginGuard pada tahap Closed Beta tanpa menyimpan kredensial asli di repository Git atau prompt chat.

> **Keamanan:** Jangan pernah membagikan `SUPABASE_SECRET_KEY` / `service_role` key ke frontend (`VITE_*`), chat, screenshot, atau commit Git.

---

## Langkah 1 — Buat Project Supabase Baru
1. Masuk ke [Supabase Dashboard](https://supabase.com/dashboard).
2. Klik **New Project**, pilih Organization Anda.
3. Isi nama project, misalnya `marginguard-beta`.
4. Buat **Database Password** yang kuat dan simpan di password manager pribadi Anda.

## Langkah 2 — Pilih Region Terdekat
- Pilih **Southeast Asia (Singapore — `ap-southeast-1`)** untuk latensi terendah bagi pengguna UMKM Indonesia.
- Pilih **Free Plan** (jangan aktifkan billing sebelum ada persetujuan eksplisit).

## Langkah 3 & 4 — Ambil Project URL & API Keys
1. Buka **Project Settings → API** (atau **API Keys**).
2. Salin:
   - **Project URL** (`https://<project-ref>.supabase.co`)
   - **Publishable key** (`sb_publishable_...` atau legacy `anon` public key) → aman dipakai di frontend bersama RLS.
   - **Secret key** (`sb_secret_...` atau legacy `service_role` key) → **HANYA untuk `backend/.env`** (dibutuhkan untuk endpoint hapus akun terotorisasi dan RPC kuota AI atomik).

## Langkah 5 — Isi Environment Variables Lokal
1. **Frontend:** Salin [`frontend/.env.example`](file:///c:/Users/Hype%20AMD/MARGINGUARD/frontend/.env.example) menjadi `frontend/.env.local` lalu isi:
   ```env
   VITE_SUPABASE_URL=https://<project-ref>.supabase.co
   VITE_SUPABASE_PUBLISHABLE_KEY=<publishable_atau_anon_key>
   ```
2. **Backend:** Pastikan `backend/.env` (lihat template [`backend/.env.example`](file:///c:/Users/Hype%20AMD/MARGINGUARD/backend/.env.example)) berisi:
   ```env
   SUPABASE_URL=https://<project-ref>.supabase.co
   SUPABASE_PUBLISHABLE_KEY=<publishable_atau_anon_key>
   SUPABASE_SECRET_KEY=<secret_atau_service_role_key>
   CORS_ALLOWED_ORIGINS=http://localhost:5173,http://127.0.0.1:5173
   AI_DATA_POLICY=demo_only
   AI_DAILY_USER_LIMIT=20
   AI_DEMO_DAILY_LIMIT=10
   ```
3. Pastikan `git status` tidak menampilkan `.env` atau `.env.local` (`.gitignore` sudah memblokirnya).

## Langkah 6 — Jalankan SQL Migrations Secara Berurutan
Buka **SQL Editor** di Supabase Dashboard, lalu jalankan isi 3 file berikut **persis sesuai urutan**:
1. [`supabase/migrations/0001_initial_schema.sql`](file:///c:/Users/Hype%20AMD/MARGINGUARD/supabase/migrations/0001_initial_schema.sql)
2. [`supabase/migrations/0002_rls_policies.sql`](file:///c:/Users/Hype%20AMD/MARGINGUARD/supabase/migrations/0002_rls_policies.sql)
3. [`supabase/migrations/0003_atomic_rpc_functions.sql`](file:///c:/Users/Hype%20AMD/MARGINGUARD/supabase/migrations/0003_atomic_rpc_functions.sql)
4. [`supabase/migrations/0004_service_role_grants.sql`](file:///c:/Users/Hype%20AMD/MARGINGUARD/supabase/migrations/0004_service_role_grants.sql) *(hak baca/tulis eksplisit untuk backend `service_role` pada proyek Supabase terbaru)*

*(Jika Anda memasang Supabase CLI, Anda juga dapat menjalankan `supabase link --project-ref <ref>` lalu `supabase db push`.)*

## Langkah 7 — Verifikasi RLS Aktif pada Seluruh Tabel
Jalankan kueri verifikasi berikut di **SQL Editor**:
```sql
SELECT tablename, rowsecurity
FROM pg_tables
WHERE schemaname = 'public'
ORDER BY tablename;
```
Pastikan **seluruh 21 tabel** bernilai `rowsecurity = true`. Periksa juga **Database → Tables** bahwa tidak ada tabel dengan badge *"RLS Disabled"*.

## Langkah 8 — Konfigurasi Google OAuth (Masuk dengan Google — 100% Tanpa Password)
MarginGuard menggunakan **Lanjutkan dengan Google** (Google OAuth 2.0, gratis tanpa billing Google Cloud):
1. Buka [Google Cloud Console → APIs & Services → Credentials](https://console.cloud.google.com/apis/credentials), buat/pilih project gratis (tidak perlu kartu kredit/billing).
2. Konfigurasikan **OAuth consent screen** (User Type: *External*, isi nama aplikasi `MarginGuard` dan email pengembang Anda).
3. Klik **Create Credentials → OAuth client ID → Web application**:
   - **Authorized JavaScript origins:** `http://localhost:5173` *(tambahkan domain HTTPS beta Anda nanti)*
   - **Authorized redirect URIs:** `https://<project-ref>.supabase.co/auth/v1/callback` *(salin langsung dari halaman Google Provider di Supabase Dashboard)*
4. Salin **Client ID** dan **Client Secret** dari Google Cloud Console.
5. Buka **Supabase Dashboard → Authentication → Providers → Google**, aktifkan **Enable Sign in with Google**, tempel **Client ID** & **Client Secret**, lalu klik **Save**.

## Langkah 9 & 10 — Atur Site URL & Redirect URLs
Buka **Authentication → URL Configuration**:
- **Site URL:** `http://localhost:5173` *(ganti ke domain HTTPS produksi saat deploy)*
- **Redirect URLs:** tambahkan:
  - `http://localhost:5173/auth/callback`
  - `http://127.0.0.1:5173/auth/callback`

## Langkah 11 — Jalankan Aplikasi
```bash
npm run dev
```
Verifikasi status backend melalui `http://localhost:3001/api/health`: pastikan `supabase.configured === true` dan `supabase.adminConfigured === true`.

## Langkah 12 — Buat 2 Akun Pengujian (User A & User B)
1. Buka `http://localhost:5173/daftar` → buat **User A** (`usera-test@example.com`), selesaikan verifikasi email & onboarding (isi nama usaha mis. *Warung User A*).
2. Buka jendela Incognito → buat **User B** (`userb-test@example.com`) dengan nama usaha *Kedai User B*.

## Langkah 13 — Verifikasi Data di Database
1. Buka **Supabase Dashboard → Table Editor → `businesses`, `ingredients`, `ingredient_purchases`, `sales`**.
2. Pastikan setiap baris memiliki `owner_user_id` yang sesuai dengan akun pembuatnya dan tidak ada data demo (`demo-putra` / `demo-rani`) di database cloud.

## Langkah 14 — Uji Isolasi Data & RLS Langsung
1. Login sebagai User A, catat 1 bahan & 1 penjualan, salin UUID `ingredient_id` User A.
2. Login sebagai User B di browser lain, coba lakukan request langsung ke Supabase REST API memakai JWT User B (BUKAN service role):
   - `GET /rest/v1/businesses` → hanya mengembalikan usaha User B (`1` baris), TIDAK pernah mengembalikan usaha User A.
   - `GET /rest/v1/ingredients?id=eq.<ingredient_id_user_A>` → mengembalikan array kosong `[]`.
   - `POST /rest/v1/ingredient_purchases` memakai `business_id` User B + `ingredient_id` User A → ditolak oleh composite FK & RLS.
   - `POST /rest/v1/ai_daily_usage` memakai JWT User B → ditolak (`403` / RLS violation).
   - Request tanpa header `Authorization` (`anon` key saja) ke `/rest/v1/sales` → ditolak (`401`/`403` permission denied).
