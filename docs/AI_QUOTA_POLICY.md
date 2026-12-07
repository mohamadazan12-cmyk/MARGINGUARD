# MarginGuard — AI Quota & Mode Demo Protection Policy (Phase 3.1)

Dokumen ini menetapkan kebijakan kuota, proteksi penyalahgunaan (*abuse protection*), dan privasi Asisten AI MarginGuard untuk **Mode Demo** maupun **Akun Usaha Saya**.

---

## 1. Matriks Konfigurasi Kuota & Batas Server

Seluruh batas ditegakkan secara **server-side** di [`backend/src/config/env.ts`](file:///c:/Users/Hype%20AMD/MARGINGUARD/backend/src/config/env.ts), [`backend/src/services/demoSession.ts`](file:///c:/Users/Hype%20AMD/MARGINGUARD/backend/src/services/demoSession.ts), dan [`backend/src/routes/ai.ts`](file:///c:/Users/Hype%20AMD/MARGINGUARD/backend/src/routes/ai.ts):

| Environment Variable | Nilai Default | Cakupan | Keterangan |
|---|---:|---|---|
| `AI_DEMO_DAILY_SESSION_QUOTA` | `5` | Per sesi Mode Demo / hari | Maksimal **5 penggunaan AI berhasil** per sesi demo per hari (reset `00.00 WIB` / `Asia/Jakarta`). Alias legacy `AI_DEMO_DAILY_IP_QUOTA` tetap dibaca sebagai fallback bila variabel baru belum diset. |
| `AI_DEMO_RATE_LIMIT_RPM` | `2` | Per sesi Mode Demo / menit | Maksimal **2 request AI / menit** per sesi (plus lapisan IP `max(6, 3 × RPM)` per menit untuk mencegah spam). Melebihi batas mengembalikan HTTP `429 DEMO_RATE_LIMITED` + header `Retry-After`. |
| `AI_DEMO_GLOBAL_RPD` | `50` | Global seluruh pengunjung Mode Demo / hari | Plafon harian agregat **50 panggilan provider / hari** (reset `00.00 WIB`) lintas seluruh sesi & tab incognito untuk melindungi kuota gratis Gemini API. |
| `AI_DAILY_USER_QUOTA` | `20` | Per akun terverifikasi / hari | Kuota harian terpisah untuk akun Usaha Saya (`20/hari` WIB via RPC atomik PostgreSQL). Mode Demo **tidak pernah** memotong kuota akun pengguna. |
| `AI_DATA_POLICY` | `demo_only` | Global (fail-closed) | Selama menggunakan Gemini Free Tier, data usaha nyata UMKM (`mode: 'local'`) **diblokir** keluar ke provider eksternal dan dijawab melalui analisis deterministik lokal (0 kuota terpotong). |
| `DEMO_SESSION_SECRET` | *(wajib diset di produksi)* | Penandatanganan sesi Mode Demo | Kunci HMAC-SHA256 untuk menandatangani cookie `HttpOnly` `mg_demo_sid` dan header `X-MG-Demo-Session`. |

---

## 2. Mekanisme Perlindungan Anti-Bypass Mode Demo

1. **Signed Demo Session Cookie & Header:**
   - Saat pengunjung membuka Mode Demo (`GET /api/ai/health?mode=demo` atau `POST /api/ai/analyze`), server menerbitkan token bertanda tangan HMAC-SHA256 (`<sessionId>.<hmac32>`) melalui cookie **`HttpOnly; SameSite=Lax; Max-Age=86400`** (`Secure` di HTTPS) dan header `X-MG-Demo-Session`.
   - Token palsu atau dimodifikasi ditolak oleh verifikasi `crypto.timingSafeEqual`.
   - **Refresh halaman** maupun **berpindah profil Demo Putra ↔ Bu Rani** mempertahankan sesi yang sama sehingga kuota **tidak ter-reset**.
2. **Cookieless & Incognito Defense:**
   - Klien yang membuang cookie/header (mis. skrip `curl` berulang) langsung dikenai guard IP cookieless (`5/hari`), sehingga tetap tidak dapat melewati batas 5 permintaan.
   - Pengunjung yang membuka tab incognito baru tetap dibatasi oleh rate limit IP (`6 RPM`) dan plafon global **`AI_DEMO_GLOBAL_RPD=50`** per hari.
   - **Catatan Transparansi Jaringan Bersama:** Pada jaringan bersama (Wi-Fi kampus, kafe, kantor dengan 1 IP publik), beberapa pengunjung anonim yang membersihkan cookie atau melakukan burst bersamaan dapat terdampak perlindungan berbasis IP. Ini adalah **kompromi keamanan yang disengaja** untuk melindungi kuota API gratis, bukan bug aplikasi.
3. **Reservasi Atomik Anti Race-Condition:**
   - Baik pelacak in-memory (`AiDailyUserQuotaTracker` & `DemoGlobalRpdTracker`) maupun RPC PostgreSQL `reserve_ai_demo_quota` (`ai_demo_session_usage`, migrasi `0005`) memakai pola `used + pending < limit` sebelum memanggil provider AI.
   - Permintaan gagal, fallback lokal, jawaban cepat lokal, atau cache hit **tidak mengurangi kuota berhasil** pengguna; namun `AI_DEMO_GLOBAL_RPD` tetap menghitung setiap upaya panggilan provider yang lolos agar kebocoran kuota upstream dicegah.
   - Permintaan identik yang datang bersamaan di-coalesce oleh `AiRequestDeduplicator` sehingga hanya memicu 1 panggilan provider.
4. **Reset Harian Zona Waktu `Asia/Jakarta` (WIB):**
   - Kunci hari (`YYYY-MM-DD`) dihitung konsisten pada zona waktu `Asia/Jakarta` (`UTC+7`) sehingga kuota ter-reset tepat pukul **`00.00 WIB`**.
5. **Privasi Input Mode Demo & Profil Sintetis Kanonis:**
   - [`aiPrivacyFilter.ts`](file:///c:/Users/Hype%20AMD/MARGINGUARD/backend/src/services/aiPrivacyFilter.ts) memblokir input pengunjung Mode Demo yang mengandung PII sensitif (email, nomor HP Indonesia, NIK 16 digit, token/API key) dengan `0` panggilan keluar ke provider.
   - Metadata nama/jenis usaha pada `mode: 'demo'` selalu ditimpa di sisi server dengan label sintetis kanonis (`Mi Ayam Putra (Demo)` / `Kedai Es Teh Bu Rani (Demo)`) sehingga manipulasi payload klien tidak dapat menyelundupkan nama usaha pribadi.

---

## 3. Pengalaman UI Kuota Mode Demo

Pada halaman **Asisten AI** (`/app/asisten`):
- Badge **`Mode Demo`** dan progress bar kuota harian tampil jelas (`Kuota AI harian: X/5 pesan`).
- Saat kuota masih tersedia: menampilkan teks `"Sisa penggunaan AI hari ini: X dari 5. Kuota diperbarui pukul 00.00 WIB."`
- Saat kuota habis (`0/5`): menampilkan pesan persis:
  > **"Kuota AI Mode Demo hari ini telah habis. Anda tetap dapat menggunakan fitur analisis dan simulasi MarginGuard."**
- Menyediakan CTA **Masuk dengan Google** untuk mengelola usaha sendiri di cloud **tanpa** membuat janji menyesatkan soal "AI tanpa batas" atau menjanjikan live AI pada akun nyata selama `AI_DATA_POLICY=demo_only` berlaku.
- Seluruh fitur deterministik MarginGuard (Kalkulasi HPP, Profit Risk Radar, Keuangan, Simulasi Bisnis, dan jawaban cepat lokal) tetap berjalan penuh meski kuota AI habis.
