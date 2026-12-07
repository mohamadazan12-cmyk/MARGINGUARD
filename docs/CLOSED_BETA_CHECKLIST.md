# MarginGuard — Closed Beta Readiness Checklist (Phase 3 → Phase 4)

Checklist go/no-go sebelum mengundang pelaku UMKM sungguhan mengikuti Closed Beta.

---

## A. Infrastruktur & Database Supabase *(Menunggu Aksi Konfigurasi Pengguna)*
- [ ] Project Supabase dibuat di region `ap-southeast-1` (Singapore).
- [ ] `frontend/.env.local` diisi `VITE_SUPABASE_URL` & `VITE_SUPABASE_PUBLISHABLE_KEY` (**tanpa** secret key).
- [ ] `backend/.env` diisi `SUPABASE_URL`, `SUPABASE_PUBLISHABLE_KEY`, `SUPABASE_SECRET_KEY`, `CORS_ALLOWED_ORIGINS`.
- [ ] Migrasi `0001_initial_schema.sql`, `0002_rls_policies.sql`, `0003_atomic_rpc_functions.sql` berhasil dijalankan berurutan.
- [ ] Verifikasi SQL: seluruh **21 tabel** memiliki `rowsecurity = true`.
- [ ] Email Auth, Site URL, dan Redirect URLs (`/auth/callback`, `/reset-password`) dikonfigurasi di Supabase Dashboard.

## B. Pengujian Keamanan & Isolasi Live *(Wajib Lulus Sebelum Invite Beta)*
- [ ] Buat User A dan User B pada project Supabase nyata.
- [ ] Verifikasi User A tidak bisa membaca/mengubah/menghapus baris milik User B via direct REST API memakai JWT User A.
- [ ] Verifikasi role `anon` ditolak di seluruh 21 tabel privat.
- [ ] Verifikasi percobaan insert `recipe_items` / `ingredient_purchases` / `sales` memakai ID milik User B ditolak oleh composite FK & RLS.
- [ ] Verifikasi User B tidak bisa mengubah `ai_daily_usage` via Data API.
- [ ] Verifikasi sinkronisasi akun yang sama pada 2 browser berbeda (Scenario B) dan kuota AI konsisten antar perangkat.
- [ ] Verifikasi hapus akun (`POST /api/account/delete`) menghapus permanen seluruh data akun uji.

## C. Privasi AI & Kepatuhan
- [x] `AI_DATA_POLICY=demo_only` aktif secara default (fail-closed) selama memakai Gemini Free Tier.
- [x] Allowlist data minimization + redaksi PII + proteksi prompt injection teruji otomatis.
- [x] Persetujuan AI eksternal & penyimpanan riwayat chat nonaktif secara default (`false`).
- [x] Kebijakan Privasi & Ketentuan AI diperbarui tanpa klaim absolut menyesatkan.
- [ ] Tinjauan kepatuhan UU PDP Indonesia (UU No. 27 Tahun 2022) & konfirmasi kontak pengelola resmi sebelum rilis publik luas.
- [ ] Jika ingin mengaktifkan AI kontekstual penuh (`AI_DATA_POLICY=production`) untuk data UMKM nyata: pastikan peningkatan ke paket AI berbayar/enterprise yang sesuai, persetujuan eksplisit pengelola, dan uji ulang privasi payload.

## D. Keamanan Aplikasi & Kualitas Teknis
- [x] Helmet, CORS allowlist non-wildcard, payload limit (16 KB account / 32 KB AI), rate limit, concurrency limit aktif.
- [x] Zero secret pada frontend bundle (`DIST_SECRET_HITS=0`) dan `.env` terlindungi di `.gitignore`.
- [x] `npm audit --omit=dev` → **0 vulnerabilities**.
- [ ] HTTPS aktif penuh di lingkungan hosting beta (Phase 4 deployment).
- [ ] Prosedur backup manual `pg_dump` terjadwal disiapkan sesuai [`BACKUP_AND_RECOVERY.md`](file:///c:/Users/Hype%20AMD/MARGINGUARD/docs/BACKUP_AND_RECOVERY.md).
