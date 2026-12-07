# MarginGuard — Legacy LocalStorage Data Migration Report (Phase 3.6)

**Modules:**
- Detector & safe cleanup: [`frontend/src/repositories/legacyMigration.ts`](file:///c:/Users/Hype%20AMD/MARGINGUARD/frontend/src/repositories/legacyMigration.ts)
- Cloud RPC caller: [`frontend/src/repositories/supabaseRepository.ts`](file:///c:/Users/Hype%20AMD/MARGINGUARD/frontend/src/repositories/supabaseRepository.ts)
- Atomic SQL transaction: `public.import_local_business_atomic` di [`supabase/migrations/0003_atomic_rpc_functions.sql`](file:///c:/Users/Hype%20AMD/MARGINGUARD/supabase/migrations/0003_atomic_rpc_functions.sql)
- UI Entry points: [`OnboardingPage.tsx`](file:///c:/Users/Hype%20AMD/MARGINGUARD/frontend/src/pages/OnboardingPage.tsx) & [`SettingsPage.tsx`](file:///c:/Users/Hype%20AMD/MARGINGUARD/frontend/src/pages/SettingsPage.tsx)

---

## 1. Alur Migrasi Opsional yang Aman
1. **Deteksi Terisolasi (`detectLegacyLocalBusinesses`):**
   - Membaca `localStorage['marginguard:v2:state']` dan memvalidasi seluruh skema memakai `PersistedAppStateSchema` (Zod).
   - **Menyaring ketat:** hanya mengambil profil dengan `mode === 'local'` dan bukan `demo-*` / tanpa `demoKey`. Profil demo *Mi Ayam Putra* dan *Kedai Es Teh Bu Rani* **tidak pernah** masuk daftar kandidat impor.
2. **Pratinjau & Konfirmasi Eksplisit:**
   - Pengguna baru/lama yang masuk akun cloud melihat ringkasan jumlah bahan, pembelian, produk, penjualan, pengeluaran, transaksi modal/pribadi, dan simulasi.
   - Impor bersifat **opsional** — pengguna harus mencentang konfirmasi kepemilikan data (penting untuk perangkat/browser bersama) sebelum tombol impor aktif.
3. **Transaksi Atomik & Idempoten (`import_local_business_atomic`):**
   - Menghitung `sourceFingerprint` & `idempotencyKey = legacy-v2:<legacyBizId>:<hash>`.
   - Di PostgreSQL, seluruh 9 entitas diimpor dalam **satu transaksi tunggal** dan dicatat pada tabel `public.migration_records`:
     - Jika terjadi error validasi/relasi di tengah proses → seluruh transaksi PostgreSQL otomatis **ROLLBACK** (nol data parsial).
     - Jika pengguna mengulang (*retry*) impor yang sudah berstatus `completed` → RPC mengembalikan `already_imported: true` tanpa membuat satu pun baris duplikat.
   - Seluruh `legacy_id` dipetakan ke UUID PostgreSQL baru (`id_map`) secara konsisten antar relasi (`ingredientId`, `purchaseId`, `productId`, `recipeId`) sambil mempertahankan **snapshot HPP penjualan historis (`hpp_rp_snapshot`, `sell_price_rp_snapshot`, `edit_history`)** 100% utuh (BR20).
4. **Pembersihan Lokal Pasca-Verifikasi:**
   - Data lokal di browser **tidak dihapus sebelum** RPC Supabase mengembalikan konfirmasi sukses.
   - Jika pengguna mencentang opsi pembersihan, `removeImportedLegacyBusiness()` hanya menghapus profil lokal yang berhasil diimpor dan membiarkan profil Mode Demo tetap utuh.

---

## 2. Status Pengujian Migrasi
| Pengujian | Jenis | Status |
|---|---|---|
| Deteksi profil lokal non-demo, penolakan data demo, determinisme `idempotencyKey`, dan pembersihan aman | Unit Test ([`phase3-auth-migration-isolation.test.tsx`](file:///c:/Users/Hype%20AMD/MARGINGUARD/frontend/src/tests/phase3-auth-migration-isolation.test.tsx)) | **PASS** |
| Eksekusi `import_local_business_atomic` langsung pada PostgreSQL Supabase cloud | Live DB Test | **BLOCKED** *(menunggu setup project Supabase cloud)* |
