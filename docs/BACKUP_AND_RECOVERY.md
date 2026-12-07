# MarginGuard — Backup, Export & Disaster Recovery Procedure

**Target Database:** Supabase PostgreSQL (`ap-southeast-1`)  
**Migrations Archive:** [`supabase/migrations/`](file:///c:/Users/Hype%20AMD/MARGINGUARD/supabase/migrations/0001_initial_schema.sql)

---

## 1. Keterbatasan Jujur Backup pada Supabase Free Plan
> **PENTING:** Jangan mengasumsikan semua fitur backup otomatis tersedia pada paket gratis.

- **Supabase Free Plan:** TIDAK menyediakan *Point-in-Time Recovery (PITR)* dan tidak menyediakan *scheduled daily downloadable backups* di dashboard secara otomatis.
- **Supabase Pro Plan (berbayar — belum diaktifkan):** Menyediakan backup harian otomatis (retensi 7 hari) dan opsi add-on PITR.
- Karena Closed Beta direncanakan mulai pada Free Plan, tim pengelola **WAJIB menjalankan backup logis terjadwal secara manual/otomatis via `pg_dump`** sebelum setiap migrasi skema dan minimal 1× per minggu selama beta.

---

## 2. Prosedur Backup Database (Schema + Data)

### A. Simpan Seluruh Migration SQL di Version Control
- Setiap perubahan skema/RLS/RPC wajib berupa file bernomor baru di `supabase/migrations/` (`0004_...sql`, dst.) — dilarang mengubah langsung di dashboard tanpa menyimpan skrip SQL-nya.

### B. Backup Logis Menggunakan `pg_dump`
Gunakan connection string *Direct / Session Pooler* dari **Supabase Dashboard → Connect** (jangan pernah commit file dump yang berisi data pengguna ke Git!):

```bash
# 1. Backup skema public saja (aman untuk dokumentasi/staging kosong)
pg_dump --schema=public --schema-only --no-owner --no-privileges \
  "$SUPABASE_DB_URL" > backups/marginguard_schema_$(date +%Y%m%d).sql

# 2. Backup penuh data public (simpan terenkripsi di penyimpanan privat pengelola, JANGAN commit ke Git)
pg_dump --schema=public --format=custom --no-owner --no-privileges \
  "$SUPABASE_DB_URL" -f backups/marginguard_public_$(date +%Y%m%d_%H%M).dump
```

*(Jika menggunakan Supabase CLI: `supabase db dump --db-url "$SUPABASE_DB_URL" -f backup.sql`.)*

---

## 3. Prosedur Restore pada Lingkungan Pengujian (Staging)
> **LARANGAN:** Jangan pernah menjalankan `DROP SCHEMA` atau `supabase db reset` pada database yang sudah berisi data UMKM nyata.

1. Siapkan project Supabase staging terpisah atau PostgreSQL lokal kosong.
2. Jalankan migrasi resmi secara berurutan (`0001_initial_schema.sql` → `0002_rls_policies.sql` → `0003_atomic_rpc_functions.sql`).
3. Restore dump data ke lingkungan pengujian:
   ```bash
   pg_restore --data-only --no-owner --no-privileges --dbname="$STAGING_DB_URL" \
     backups/marginguard_public_YYYYMMDD_HHMM.dump
   ```
4. Verifikasi jumlah baris pada `businesses`, `ingredients`, `ingredient_purchases`, `products`, `sales`, dan pastikan `rowsecurity = true` pada seluruh 21 tabel.

---

## 4. Strategi Recovery Saat Migrasi Gagal
1. **Sebelum menerapkan migrasi baru pada Closed Beta:** selalu ambil snapshot `pg_dump` terbaru dan uji migrasi terlebih dahulu di project staging.
2. **Transaksionalitas:** Jalankan setiap skrip migrasi dalam blok `BEGIN; ... COMMIT;` sehingga jika satu perintah gagal, PostgreSQL otomatis melakukan `ROLLBACK` tanpa meninggalkan skema setengah jadi.
3. **Impor data lokal gagal (`import_local_business_atomic`):** Karena RPC berjalan atomik dan `removeImportedLegacyBusiness()` hanya dipanggil setelah respons sukses dari server, data lokal pengguna di browser tetap utuh 100% dan aman untuk dicoba kembali.
