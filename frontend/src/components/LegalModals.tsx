import { AlertTriangle, FileText, ShieldCheck } from 'lucide-react';
import { Button, Modal } from './ui';

export function PrivacyPolicyModal({
  open,
  onClose,
}: {
  open: boolean;
  onClose: () => void;
}) {
  return (
    <Modal
      open={open}
      title="Kebijakan Privasi MarginGuard"
      onClose={onClose}
      maxWidthClass="max-w-2xl"
    >
      <div className="space-y-4 text-xs leading-relaxed text-[var(--foreground-secondary)] sm:text-[13px]" data-testid="privacy-policy-content">
        <div className="flex items-start gap-2.5 rounded-[14px] border border-[var(--primary-soft-border)] bg-[var(--primary-soft)] p-3.5 text-[var(--foreground)]">
          <ShieldCheck
            className="mt-0.5 h-4 w-4 shrink-0 text-[var(--primary-text)]"
            aria-hidden="true"
          />
          <p>
            MarginGuard berkomitmen menjelaskan secara terbuka bagaimana data usaha Anda disimpan,
            diproses, dan dibatasi pada versi aplikasi saat ini.
          </p>
        </div>

        <section className="space-y-1">
          <h3 className="text-sm font-semibold text-[var(--foreground)]">
            1. Jenis Data yang Diproses
          </h3>
          <p>
            MarginGuard memproses data operasional yang Anda masukkan sendiri, meliputi profil
            usaha, daftar bahan baku dan harga beli, resep dan harga jual produk, catatan
            penjualan, pengeluaran operasional, catatan tambah modal atau ambil uang pribadi,
            skenario simulasi, serta pertanyaan yang Anda kirim ke Asisten AI.
          </p>
        </section>

        <section className="space-y-1">
          <h3 className="text-sm font-semibold text-[var(--foreground)]">
            2. Tujuan Penggunaan Data
          </h3>
          <p>
            Data digunakan semata-mata untuk menghitung biaya produksi (HPP) per porsi, memantau
            risiko perubahan harga bahan pangan, memisahkan estimasi laba usaha dari arus kas
            bersih, menjalankan simulasi keputusan bisnis, dan menyusun penjelasan usaha.
          </p>
        </section>

        <section className="space-y-1">
          <h3 className="text-sm font-semibold text-[var(--foreground)]">
            3. Mekanisme Penyimpanan Data Saat Ini
          </h3>
          <p>
            Pada tahap pengembangan saat ini, seluruh data usaha disimpan secara lokal di browser
            perangkat Anda (<em>LocalStorage</em>). Aplikasi belum memiliki akun login maupun
            sinkronisasi database cloud, sehingga data tidak berpindah otomatis antar perangkat dan
            dapat terhapus apabila Anda membersihkan data browser.
          </p>
        </section>

        <section className="space-y-1">
          <h3 className="text-sm font-semibold text-[var(--foreground)]">
            4. Penggunaan Layanan AI Eksternal &amp; Pembatasan Tahap Uji Coba
          </h3>
          <p>
            Fitur Asisten AI memanfaatkan layanan AI pihak ketiga melalui server MarginGuard. Hanya
            ringkasan angka usaha yang relevan pada profil aktif (tanpa nama pemasok, tanpa data
            pelanggan, tanpa profil lain, dan tanpa seluruh isi penyimpanan browser) yang disertakan
            saat fitur AI dijalankan.
          </p>
          <p>
            Selama layanan AI masih berjalan pada paket uji coba gratis (<em>Gemini Free Tier</em>),
            pengiriman konteks data usaha lokal ke layanan AI eksternal dibatasi oleh server untuk
            melindungi informasi usaha nyata Anda. Penggunaan Asisten AI secara langsung difokuskan
            untuk data demo sintetis dan informasi nonrahasia.
          </p>
        </section>

        <section className="space-y-1">
          <h3 className="text-sm font-semibold text-[var(--foreground)]">
            5. Persetujuan Pengguna &amp; Pengelolaan Riwayat
          </h3>
          <ul className="list-disc space-y-1 pl-4">
            <li>
              Persetujuan pengiriman ringkasan data usaha lokal ke layanan AI eksternal{' '}
              <strong className="text-[var(--foreground)]">tidak aktif secara bawaan</strong>.
              Seluruh fitur utama (HPP, Keuangan, Harga Pangan, Radar Risiko, Simulasi) tetap
              berfungsi penuh tanpa menyalakan layanan AI eksternal.
            </li>
            <li>
              Penyimpanan riwayat percakapan AI di browser bersifat opsional dan tidak aktif secara
              bawaan. Anda dapat menghapus satu percakapan atau seluruh riwayat percakapan kapan
              saja.
            </li>
          </ul>
        </section>

        <section className="space-y-1">
          <h3 className="text-sm font-semibold text-[var(--foreground)]">
            6. Hak Anda &amp; Perbedaan Data Demo vs Data Nyata
          </h3>
          <p>
            Anda dapat mengubah, mengarsipkan, atau menghapus catatan usaha, mereset profil demo,
            serta menonaktifkan penyimpanan riwayat AI secara mandiri. Profil Demo (<em>Mi Ayam
            Putra</em> dan <em>Kedai Es Teh Bu Rani</em>) menggunakan data simulasi sintetis,
            sedangkan Profil Lokal berisi data usaha Anda sendiri. Hindari memasukkan informasi
            pribadi sensitif (NIK, nomor rekening, kata sandi, atau rahasia dagang).
          </p>
        </section>

        <section className="space-y-1 rounded-[14px] border border-[var(--border)] bg-[var(--surface-muted)] p-3.5">
          <h3 className="text-xs font-semibold text-[var(--foreground)]">
            Keterbatasan Tahap Saat Ini (Menuju Phase 3)
          </h3>
          <p className="text-[11.5px] text-[var(--foreground-muted)]">
            Autentikasi akun pengguna, penyimpanan database cloud dengan isolasi akses per akun
            (RLS), kuota AI lintas perangkat terverifikasi, serta evaluasi ketentuan pemrosesan data
            layanan AI berbayar akan diselesaikan pada tahap berikutnya sebelum rilis publik luas.
          </p>
        </section>

        <div className="flex justify-end border-t border-[var(--border-subtle)] pt-3">
          <Button size="sm" onClick={onClose} data-testid="close-privacy-policy-btn">
            Saya Mengerti
          </Button>
        </div>
      </div>
    </Modal>
  );
}

export function AiTermsModal({
  open,
  onClose,
}: {
  open: boolean;
  onClose: () => void;
}) {
  return (
    <Modal
      open={open}
      title="Ketentuan Penggunaan Asisten AI"
      onClose={onClose}
      maxWidthClass="max-w-2xl"
    >
      <div className="space-y-4 text-xs leading-relaxed text-[var(--foreground-secondary)] sm:text-[13px]" data-testid="ai-terms-content">
        <div className="flex items-start gap-2.5 rounded-[14px] border border-[var(--warning-border)] bg-[var(--warning-bg)] p-3.5 text-[var(--warning-text)]">
          <AlertTriangle className="mt-0.5 h-4 w-4 shrink-0" aria-hidden="true" />
          <p>
            Asisten AI bersifat sebagai alat bantu penjelasan dan pertimbangan. Keputusan usaha
            tetap berada sepenuhnya di tangan Anda sebagai pemilik usaha.
          </p>
        </div>

        <div className="flex items-start gap-2.5 rounded-[14px] border border-[var(--primary-soft-border)] bg-[var(--primary-soft)] p-3.5 text-[var(--foreground)]">
          <ShieldCheck
            className="mt-0.5 h-4 w-4 shrink-0 text-[var(--primary-text)]"
            aria-hidden="true"
          />
          <p>
            Data usaha pengguna dijaga keamanannya saat menggunakan Asisten AI. Hanya ringkasan angka
            usaha yang relevan pada profil aktif yang diproses, tanpa data pelanggan, tanpa nama
            pemasok, dan tanpa mengubah catatan transaksi Anda.
          </p>
        </div>

        <section className="space-y-1">
          <h3 className="text-sm font-semibold text-[var(--foreground)]">
            1. Fungsi &amp; Batasan Asisten AI
          </h3>
          <ul className="list-disc space-y-1 pl-4">
            <li>
              Asisten AI membantu merangkum angka usaha, menjelaskan dampak kenaikan harga bahan,
              dan membandingkan pilihan skenario dalam bahasa yang mudah dipahami.
            </li>
            <li>
              Hasil AI tetap dapat mengandung kekeliruan, ketidaktepatan konteks lapangan, atau
              keterbatasan informasi. Selalu tinjau kembali angka sebelum mengambil tindakan.
            </li>
            <li>
              Asisten AI <strong className="text-[var(--foreground)]">bukan pengganti</strong>{' '}
              mesin perhitungan deterministik MarginGuard. Perhitungan HPP, laba usaha, arus kas,
              dan simulasi dilakukan secara lokal berdasarkan data yang Anda catat, dan AI tidak
              pernah mengubah transaksi Anda secara otomatis.
            </li>
          </ul>
        </section>

        <section className="space-y-1">
          <h3 className="text-sm font-semibold text-[var(--foreground)]">
            2. Hindari Informasi Pribadi atau Rahasia
          </h3>
          <p>
            Jangan menuliskan informasi pribadi sensitif, data identitas kependudukan (KTP/NIK),
            nomor rekening bank, kata sandi, kunci akses (API key), atau rahasia resep dagang yang
            bersifat rahasia ke dalam kolom pertanyaan AI.
          </p>
        </section>

        <section className="space-y-1">
          <h3 className="text-sm font-semibold text-[var(--foreground)]">
            3. Kuota Harian &amp; Analisis Otomatis
          </h3>
          <p>
            Setiap sesi penggunaan memiliki batas kuota pesan AI harian yang diperbarui pukul 00.00
            WIB. Apabila Asisten AI sedang tidak tersedia atau kuota harian habis, Anda tetap dapat
            menggunakan analisis otomatis MarginGuard dan seluruh fitur utama aplikasi tanpa
            hambatan.
          </p>
        </section>

        <div className="flex items-center justify-between gap-2 border-t border-[var(--border-subtle)] pt-3">
          <span className="inline-flex items-center gap-1.5 text-[11px] text-[var(--foreground-muted)]">
            <FileText className="h-3.5 w-3.5" aria-hidden="true" />
            MarginGuard 2.0 • Tim MUDAY
          </span>
          <Button size="sm" onClick={onClose} data-testid="close-ai-terms-btn">
            Tutup
          </Button>
        </div>
      </div>
    </Modal>
  );
}
