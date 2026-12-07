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
      <div
        className="space-y-4 text-xs leading-relaxed text-[var(--foreground-secondary)] sm:text-[13px]"
        data-testid="privacy-policy-content"
      >
        <div className="flex items-start gap-2.5 rounded-[14px] border border-[var(--primary-soft-border)] bg-[var(--primary-soft)] p-3.5 text-[var(--foreground)]">
          <ShieldCheck
            className="mt-0.5 h-4 w-4 shrink-0 text-[var(--primary-text)]"
            aria-hidden="true"
          />
          <p>
            MarginGuard menjelaskan secara terbuka bagaimana data akun dan data usaha Anda disimpan,
            dipisahkan antar akun, serta dibatasi saat menggunakan fitur Asisten AI pada versi
            aplikasi saat ini (Versi Kebijakan 3.0.0).
          </p>
        </div>

        <section className="space-y-1">
          <h3 className="text-sm font-semibold text-[var(--foreground)]">
            1. Data yang Dikumpulkan &amp; Tujuan Penggunaan
          </h3>
          <p>
            MarginGuard memproses data akun (nama pemilik usaha dan alamat email untuk autentikasi)
            serta data operasional yang Anda catat sendiri: profil usaha, daftar bahan baku dan
            harga beli, riwayat pembelian, resep dan harga jual produk, transaksi penjualan beserta
            snapshot HPP, pengeluaran operasional, catatan tambah modal atau ambil uang pribadi,
            skenario simulasi, dan riwayat percakapan Asisten AI apabila Anda mengaktifkannya. Data
            digunakan untuk menghitung HPP, memantau risiko harga bahan, memisahkan laba usaha dari
            arus kas, dan menjalankan simulasi keputusan.
          </p>
        </section>

        <section className="space-y-1">
          <h3 className="text-sm font-semibold text-[var(--foreground)]">
            2. Penyimpanan Cloud (Supabase), Isolasi Akun &amp; Mode Demo Lokal
          </h3>
          <ul className="list-disc space-y-1 pl-4">
            <li>
              <strong className="text-[var(--foreground)]">Mode Usaha Saya (Cloud):</strong> Data
              usaha akun terautentikasi disimpan pada database PostgreSQL melalui layanan{' '}
              <em>Supabase</em> dengan kebijakan isolasi akses tingkat baris (
              <em>Row Level Security / RLS</em>) agar setiap akun hanya dapat mengakses datanya
              sendiri.
            </li>
            <li>
              <strong className="text-[var(--foreground)]">Mode Demo &amp; Preferensi Tampilan:</strong>{' '}
              Profil contoh (<em>Mi Ayam Putra</em> dan <em>Kedai Es Teh Bu Rani</em>) menggunakan
              data simulasi sintetis yang disimpan secara lokal di browser perangkat Anda (
              <em>LocalStorage</em>) bersama preferensi tema tampilan, terpisah sepenuhnya dari
              database akun Usaha Saya.
            </li>
            <li>
              <strong className="text-[var(--foreground)]">API Harga Pangan (PIHPS):</strong>{' '}
              Aplikasi mengambil acuan harga komoditas pasar tradisional melalui server MarginGuard.
              Pengambilan harga pasar tidak mengirim catatan transaksi usaha Anda.
            </li>
          </ul>
        </section>

        <section className="space-y-1">
          <h3 className="text-sm font-semibold text-[var(--foreground)]">
            3. Layanan AI Eksternal &amp; Pembatasan Layanan Gratis (Gemini Free Tier)
          </h3>
          <p>
            Fitur Asisten AI berkomunikasi dengan layanan AI pihak ketiga melalui server backend
            MarginGuard dengan kebijakan privasi yang ditegakkan di server. Selama layanan AI masih
            menggunakan paket uji coba gratis (<em>Gemini Free Tier</em>), kebijakan bawaan server (
            <code>demo_only</code>) membatasi pengiriman konteks data usaha nyata ke layanan AI
            eksternal; fitur AI langsung diprioritaskan untuk data demo sintetis, sementara akun
            Usaha Saya tetap dilayani penuh oleh mesin kalkulasi dan analisis otomatis internal
            MarginGuard.
          </p>
          <p>
            Saat pemrosesan AI eksternal diaktifkan di lingkungan produksi yang memenuhi ketentuan
            privasi penyedia, server tetap menerapkan minimisasi data (tanpa email, tanpa kata
            sandi, tanpa token, tanpa nama pemasok, dan tanpa daftar transaksi mentah). Penyedia AI
            pihak ketiga memiliki ketentuan layanan dan kebijakan retensi tersendiri di luar kendali
            langsung MarginGuard.
          </p>
        </section>

        <section className="space-y-1">
          <h3 className="text-sm font-semibold text-[var(--foreground)]">
            4. Pengaturan Persetujuan, Retensi &amp; Penghapusan Data
          </h3>
          <ul className="list-disc space-y-1 pl-4">
            <li>
              Persetujuan pemrosesan data usaha untuk AI eksternal dan penyimpanan riwayat
              percakapan AI{' '}
              <strong className="text-[var(--foreground)]">tidak aktif secara bawaan</strong> dan
              dapat diubah atau dicabut kapan saja melalui menu <strong>Pengaturan</strong>.
            </li>
            <li>
              Menonaktifkan penyimpanan riwayat percakapan menghentikan penyimpanan pesan baru,
              namun riwayat lama yang sudah tersimpan tetap ada sampai Anda memilih menghapusnya.
              Penghapusan riwayat di aplikasi tidak otomatis menghapus data yang sebelumnya telah
              diproses oleh layanan AI eksternal.
            </li>
            <li>
              Anda berhak mengubah, mengarsipkan, atau menghapus catatan usaha maupun menghapus akun
              secara permanen (melalui konfirmasi email akun Google dan frasa persetujuan di
              Pengaturan).
            </li>
          </ul>
        </section>

        <section className="space-y-1 rounded-[14px] border border-[var(--border)] bg-[var(--surface-muted)] p-3.5">
          <h3 className="text-xs font-semibold text-[var(--foreground)]">
            Catatan Kepatuhan &amp; Pengelola (Closed Beta)
          </h3>
          <p className="text-[11.5px] text-[var(--foreground-muted)]">
            Aplikasi ini disediakan untuk tahap uji coba
            terbatas (Closed Beta). Peninjauan hukum menyeluruh terhadap ketentuan perlindungan data
            pribadi di Indonesia (UU PDP) perlu diselesaikan sebelum peluncuran komersial publik
            luas. Hindari menuliskan NIK/KTP, nomor rekening, atau kata sandi ke dalam kolom catatan
            atau pertanyaan AI.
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
      <div
        className="space-y-4 text-xs leading-relaxed text-[var(--foreground-secondary)] sm:text-[13px]"
        data-testid="ai-terms-content"
      >
        <div className="flex items-start gap-2.5 rounded-[14px] border border-[var(--warning-border)] bg-[var(--warning-bg)] p-3.5 text-[var(--warning-text)]">
          <AlertTriangle className="mt-0.5 h-4 w-4 shrink-0" aria-hidden="true" />
          <p>
            Asisten AI bersifat sebagai alat bantu penjelasan dan pertimbangan. Keputusan usaha
            tetap berada sepenuhnya di tangan Anda sebagai pemilik usaha.
          </p>
        </div>

        <section className="space-y-1">
          <h3 className="text-sm font-semibold text-[var(--foreground)]">
            1. Fungsi &amp; Batasan Asisten AI
          </h3>
          <ul className="list-disc space-y-1 pl-4">
            <li>
              Asisten AI membantu merangkum angka usaha, menjelaskan dampak perubahan harga bahan,
              dan membandingkan pilihan skenario dalam bahasa Indonesia sederhana.
            </li>
            <li>
              Hasil AI tetap dapat mengandung kekeliruan, ketidaktepatan konteks lapangan, atau
              keterbatasan informasi. Selalu tinjau kembali angka sebelum mengambil keputusan.
            </li>
            <li>
              Asisten AI <strong className="text-[var(--foreground)]">bukan pengganti</strong>{' '}
              mesin perhitungan deterministik MarginGuard. Perhitungan HPP, laba usaha, arus kas,
              dan simulasi tetap dihitung oleh mesin MarginGuard, dan AI tidak pernah mengubah
              catatan transaksi Anda secara otomatis.
            </li>
          </ul>
        </section>

        <section className="space-y-1">
          <h3 className="text-sm font-semibold text-[var(--foreground)]">
            2. Kebijakan Privasi &amp; Data yang Tidak Boleh Dimasukkan
          </h3>
          <p>
            Penggunaan Asisten AI dibatasi oleh kebijakan privasi server dan persetujuan Anda di
            Pengaturan. Layanan AI eksternal memiliki kebijakan pemrosesan data tersendiri. Jangan
            menuliskan data pribadi sensitif, KTP/NIK, nomor rekening bank, kata sandi, kunci akses
            (API key), atau rahasia resep dagang yang tidak diperlukan ke dalam kolom pertanyaan AI.
          </p>
        </section>

        <section className="space-y-1">
          <h3 className="text-sm font-semibold text-[var(--foreground)]">
            3. Kuota Harian &amp; Analisis Otomatis
          </h3>
          <p>
            Akun terautentikasi memiliki kuota penggunaan AI harian (bawaan 20 penggunaan/hari,
            diperbarui pukul 00.00 WIB) yang terpisah dari kuota Mode Demo. Apabila Asisten AI
            sedang tidak tersedia atau kuota harian habis, Anda tetap dapat menggunakan analisis
            otomatis MarginGuard dan seluruh fitur utama aplikasi tanpa hambatan.
          </p>
        </section>

        <div className="flex items-center justify-between gap-2 border-t border-[var(--border-subtle)] pt-3">
          <span className="inline-flex items-center gap-1.5 text-[11px] text-[var(--foreground-muted)]">
            <FileText className="h-3.5 w-3.5" aria-hidden="true" />
            MarginGuard
          </span>
          <Button size="sm" onClick={onClose} data-testid="close-ai-terms-btn">
            Tutup
          </Button>
        </div>
      </div>
    </Modal>
  );
}
