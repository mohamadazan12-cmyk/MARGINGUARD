# MarginGuard — Production Security Audit Report (Phase 3.1)

**Tanggal Audit:** 8 Desember 2026  
**Branch:** `phase4`  
**Cakupan:** Backend Express (`backend/src`), Frontend React/PWA (`frontend/src` & `frontend/public`), Migrasi SQL (`supabase/migrations/0001–0005`), Production Build (`frontend/dist`), Dependensi (`npm audit`), dan Konfigurasi Deployment (`vercel.json`, `Dockerfile`, `render.yaml`).

---

## 1. Ringkasan Eksekutif & Temuan Kritis yang Perlu Tindakan Pengguna

> [!WARNING]
> **Rekomendasi Wajib Sebelum Closed Beta / Produksi:**
> 1. **Rotasi `SUPABASE_SECRET_KEY`:** Kunci secret Supabase sebelumnya sempat muncul dalam riwayat percakapan saat proses konfigurasi Phase 3. Segera lakukan rotasi (*Rotate Secret Key*) di **Supabase Dashboard → Project Settings → API Keys**, lalu perbarui nilai di `backend/.env` dan environment hosting backend.
> 2. **Pembersihan Variabel Tidak Terpakai (`GEMINI_API_KEY_2`):** Ditemukan key `GEMINI_API_KEY_2` pada `backend/.env` lokal yang tidak digunakan oleh kode aplikasi (MarginGuard memakai kunci tunggal `GEMINI_API_KEY`). Hapus variabel tersebut untuk memperkecil permukaan risiko kebocoran kredensial.
> 3. **Jalankan Migrasi `0005` & Konfigurasikan Secret Baru:** Terapkan `0005_notifications_push_and_demo_quota.sql` di Supabase dan isi `VAPID_PUBLIC_KEY`, `VAPID_PRIVATE_KEY`, `VAPID_SUBJECT`, `CRON_SECRET`, dan `DEMO_SESSION_SECRET` sebelum mengaktifkan fitur push/cron di produksi.

---

## 2. Checklist Audit Keamanan Produksi (21 Aspek)

| # | Area Keamanan | Status | Temuan & Bukti Verifikasi |
|---|---|---|---|
| 1 | **Supabase Auth Session Validation** | **PASS** | `extractBearerToken()` mewajibkan format JWT 3-segmen valid; `verifyAccessToken()` memverifikasi token langsung ke Supabase Auth API (`supabase.auth.getUser(token)`). Token tidak valid ditolak `HTTP 401`. |
| 2 | **RLS Seluruh Tabel Privat** | **PASS (SQL)** / **BLOCKED (Live 0005)** | Seluruh **26 tabel** (21 tabel di `0002` + 5 tabel baru di `0005`) mengaktifkan `ENABLE` + `FORCE ROW LEVEL SECURITY` dan `REVOKE ALL ON ... FROM anon`. Migrasi `0005` menunggu eksekusi manual di Supabase SQL Editor. |
| 3 | **Cross-Account Access** | **PASS (Automated)** / **BLOCKED (Live 2 Akun)** | Composite ownership FKs `(user_id, business_id)` + cek `verifyBusinessOwnership()` di `/api/ai/analyze` dan seluruh rute `/api/notifications/*` mengembalikan `403 FORBIDDEN_BUSINESS_ACCESS`. Shared-device push endpoint otomatis menonaktifkan akun sebelumnya. |
| 4 | **IDOR Protection** | **PASS** | Teruji otomatis di `phase3-security-privacy.test.ts` dan `phase31-push-cron-demo-ai.test.ts` (User B gagal mengakses/mendaftarkan/menguji `businessId` milik User A → `HTTP 403`). |
| 5 | **XSS Prevention** | **PASS** | React auto-escaping di seluruh tampilan; zero `dangerouslySetInnerHTML` pada input pengguna; validasi panjang & tipe ketat via Zod pada seluruh form dan DTO backend; `X-Content-Type-Options: nosniff` di `helmet` & `vercel.json`. |
| 6 | **SQL Injection** | **PASS** | Seluruh akses DB menggunakan Supabase PostgREST parameterized query builder dan fungsi PostgreSQL terparameter (`$1`, `SET search_path = public, pg_temp`); tidak ada concatenasi SQL string mentah. |
| 7 | **CSRF Protection** | **PASS** | API autentikasi akun & notifikasi memakai `Authorization: Bearer <JWT>` in-memory (kebal CSRF cookie). Cookie sesi Mode Demo (`mg_demo_sid`) ditandatangani HMAC-SHA256 dengan `HttpOnly; SameSite=Lax; Secure (HTTPS)` dan hanya membawa identitas sesi demo non-istimewa. |
| 8 | **CORS Configuration** | **PASS** | Non-wildcard allowlist ketat via `CORS_ALLOWED_ORIGINS` (`*` otomatis disaring dan ditolak). `credentials: true` hanya mengizinkan origin terdaftar. |
| 9 | **Security Headers** | **PASS** | Backend memakai `helmet` (`x-powered-by` nonaktif, `Referrer-Policy: strict-origin-when-cross-origin`); Frontend `vercel.json` menetapkan `Strict-Transport-Security`, `X-Content-Type-Options: nosniff`, `X-Frame-Options: DENY`, `Referrer-Policy`, `Permissions-Policy`. |
| 10 | **Open Redirect** | **PASS** | `sanitizeRedirectPath()` (login callback), `sanitizeLockScreenPushPayload()` (backend push), dan `sanitizeNotificationTargetUrl()` (`sw.js`) menolak `http(s)://`, `//`, `/\`, `javascript:`, dan mengunci redirect notifikasi ke `/app*`. |
| 11 | **Rate Limiting & Concurrency** | **PASS** | Rate limiter per-IP + global aktif untuk `/api/market`, `/api/ai`, `/api/account`, `/api/notifications`; concurrency guard AI aktif; Mode Demo memiliki rate limit tambahan `2 RPM/sesi` + `6 RPM/IP` (`HTTP 429 DEMO_RATE_LIMITED`). |
| 12 | **Input Validation** | **PASS** | Validasi Zod ketat pada seluruh body/query API; batas payload JSON ketat (`4kb` cron, `16kb` account & notifications, `32kb` AI). |
| 13 | **OAuth Callback Security** | **PASS** | Google Sign-In Only via Supabase OAuth PKCE; `AuthCallbackPage` membersihkan sesi error secara aman; `sw.js` tidak pernah meng-cache `/auth/*` atau URL dengan `?code=` / `access_token=`. |
| 14 | **Secret Exposure & `.gitignore`** | **PASS** | Scan otomatis terhadap **33 file** di `frontend/dist` (`assets/*.js`, `index.html`, `sw.js`): **`ACTUAL_LEAKED_SECRETS=0`**. `git check-ignore` memverifikasi `.env`, `backend/.env`, dan `frontend/.env.local` terabaikan oleh Git. `GET /api/notifications/config` hanya mengembalikan `vapidPublicKey`. |
| 15 | **Dependency Vulnerability** | **PASS** | `npm audit --omit=dev` → **`0 vulnerabilities`**; `npm audit` (penuh `503` paket termasuk `web-push`, `compression`, `zod`, `@supabase/supabase-js`) → **`0 vulnerabilities`**. |
| 16 | **AI Prompt Injection** | **PASS** | `detectPromptInjection()` menahan pola pengambilalihan instruksi (`ignore previous instructions`, `reveal system prompt`, SQL injection patterns) sebelum keluar ke provider AI (`0` outbound call). |
| 17 | **AI Quota Abuse & Privacy** | **PASS** | Fail-closed `AI_DATA_POLICY=demo_only`; Mode Demo dibatasi `5/hari` sesi HMAC + cookieless IP guard + `2 RPM` + `50 RPD` global + reservasi atomik tahan race condition + blokir PII pengunjung + label sintetis kanonis. |
| 18 | **Web Push SSRF & Ownership** | **PASS** | `validatePushEndpointUrl()` menolak HTTP non-TLS, port kustom, kredensial URL, localhost, alamat IP privat/metadata cloud (`169.254.169.254`, `127.0.0.1`), dan domain di luar allowlist push browser resmi. Ownership usaha diverifikasi via JWT + DB; shared-device endpoint otomatis melepas akun lama. |
| 19 | **Service Worker Cache Isolation** | **PASS** | `sw.js` hanya meng-cache aset statis publik; menolak `/api/*`, `/auth/*`, `Authorization`, non-GET, cross-origin, dan `no-store`/`private`. Logout mengeksekusi `CLEAR_RUNTIME_CACHES` dan `unsubscribeBrowserPushOnLogout`. |
| 20 | **Database Migration Safety** | **PASS** | Seluruh migrasi `0001`–`0005` bersifat additive, terurut, dan idempoten; zero `DROP TABLE` / `TRUNCATE` terhadap data eksisting; seluruh RPC `SECURITY DEFINER` mengunci `search_path = public, pg_temp` dan `REVOKE ALL FROM PUBLIC/anon/authenticated`. |
| 21 | **Error Handling & Safe Logging** | **PASS** | `errorHandler` backend tidak membocorkan stack trace di produksi; log AI hanya mencatat metadata non-sensitif (`reqId`, `mode`, `policy`, `status`, `tokens`, `durationMs`) — nol secret, nol header `Authorization`, nol angka keuangan/PII. |

---

## 3. Verifikasi Otomatis Keamanan

- **Bundle Secret Scan (`33` file `frontend/dist`):** `ACTUAL_LEAKED_SECRETS=0` (pola diuji: `sb_secret_*`, `AIzaSy*`, `service_role`, `VAPID_PRIVATE_KEY`, `CRON_SECRET`, `DEMO_SESSION_SECRET`, `SUPABASE_SECRET_KEY`, `BEGIN PRIVATE KEY`).
- **Automated Security Tests:**
  - [`backend/src/tests/phase3-security-privacy.test.ts`](file:///c:/Users/Hype%20AMD/MARGINGUARD/backend/src/tests/phase3-security-privacy.test.ts): **6/6 PASS**
  - [`backend/src/tests/phase31-push-cron-demo-ai.test.ts`](file:///c:/Users/Hype%20AMD/MARGINGUARD/backend/src/tests/phase31-push-cron-demo-ai.test.ts): **11/11 PASS**
  - [`frontend/src/tests/phase31-pwa-push-ai-ui.test.tsx`](file:///c:/Users/Hype%20AMD/MARGINGUARD/frontend/src/tests/phase31-pwa-push-ai-ui.test.tsx): **6/6 PASS**
- **Deployment Smoke Test (`scripts/smoke-deploy.mjs`):** **5/5 PASS** (termasuk verifikasi `NOTIFICATIONS_CONFIG_PUBLIC_ONLY` & `CRON_REJECTS_UNAUTHENTICATED`).
