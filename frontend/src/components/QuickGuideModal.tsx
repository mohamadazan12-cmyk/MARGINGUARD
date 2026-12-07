import React from 'react';
import { useNavigate } from 'react-router-dom';
import {
  AlertTriangle,
  Bot,
  Calculator,
  ChefHat,
  ChevronRight,
  LayoutDashboard,
  Package,
  Settings,
  Store,
  TrendingUp,
  Wallet,
} from 'lucide-react';
import { Modal } from './ui';

interface GuideFeatureItem {
  to: string;
  name: string;
  description: string;
  subfeatures: string;
  icon: React.ComponentType<{ className?: string }>;
}

// eslint-disable-next-line react-refresh/only-export-components
export const GUIDE_FEATURES: GuideFeatureItem[] = [
  {
    to: '/app',
    name: 'Dashboard (Ringkasan Usaha)',
    description: 'Melihat ringkasan kondisi usaha, keuntungan, dan risiko dalam satu tempat.',
    subfeatures: 'Filter periode • Grafik tren harian • Peringatan penting',
    icon: LayoutDashboard,
  },
  {
    to: '/app/bahan',
    name: 'Bahan & Pembelian',
    description: 'Mencatat bahan baku, harga beli, dan pengeluaran pembelian usaha.',
    subfeatures: 'Riwayat harga • Pantau pasar otomatis atau catat manual',
    icon: Package,
  },
  {
    to: '/app/produk',
    name: 'Produk & Resep',
    description: 'Menghitung modal per porsi dan menentukan harga jual yang menguntungkan.',
    subfeatures: 'Resep 1 porsi • Kalkulator target keuntungan',
    icon: ChefHat,
  },
  {
    to: '/app/keuangan',
    name: 'Keuangan',
    description: 'Mencatat penjualan, pengeluaran, dan mengetahui keuntungan serta arus kas usaha.',
    subfeatures: 'Penjualan • Pembelian • Pengeluaran • Tambah modal & dana pribadi',
    icon: Wallet,
  },
  {
    to: '/app/pasar',
    name: 'Harga Pangan',
    description: 'Memantau perubahan harga bahan pokok berdasarkan wilayah.',
    subfeatures: 'Grafik tren 7/30/90 hari • Pencarian komoditas • Tabel harga',
    icon: TrendingUp,
  },
  {
    to: '/app/risiko',
    name: 'Radar Risiko',
    description: 'Mengetahui potensi penurunan keuntungan akibat perubahan harga bahan.',
    subfeatures: 'Prioritas risiko • Proyeksi dampak HPP • Konfirmasi harga pemasok',
    icon: AlertTriangle,
  },
  {
    to: '/app/simulasi',
    name: 'Simulasi Bisnis',
    description: 'Mencoba berbagai keputusan usaha tanpa mengubah data asli.',
    subfeatures: 'Simulasi kenaikan harga bahan • Bandingkan opsi • Minimal penjualan',
    icon: Calculator,
  },
  {
    to: '/app/asisten',
    name: 'Asisten AI',
    description: 'Mendapatkan penjelasan dan rekomendasi untuk membantu mengambil keputusan usaha.',
    subfeatures: 'Pertanyaan rekomendasi • Riwayat chat • Kuota harian',
    icon: Bot,
  },
  {
    to: '/app/profil-usaha',
    name: 'Profil Usaha',
    description: 'Mengatur identitas usaha, jenis usaha, lokasi, wilayah harga pangan, dan target margin.',
    subfeatures: 'Nama & jenis usaha • Provinsi/kota PIHPS • Target margin & ambang risiko',
    icon: Store,
  },
  {
    to: '/app/pengaturan',
    name: 'Pengaturan',
    description: 'Mengelola akun Google, tampilan, preferensi AI, dan privasi penggunaan aplikasi.',
    subfeatures: 'Akun & keamanan • 10 palet warna & mode gelap • Kebijakan privasi',
    icon: Settings,
  },
];

export function QuickGuideModal({
  open,
  onClose,
}: {
  open: boolean;
  onClose: () => void;
}) {
  const navigate = useNavigate();

  const handleOpenFeature = (to: string) => {
    onClose();
    navigate(to);
  };

  return (
    <Modal open={open} title="Panduan MarginGuard" onClose={onClose}>
      <div className="space-y-4" data-testid="quick-guide-content">
        <p className="text-xs leading-relaxed text-[var(--foreground-muted)]">
          Temukan fitur yang sesuai dengan kebutuhan usaha Anda. Pilih salah satu fitur di bawah ini
          untuk langsung membukanya.
        </p>

        <ul className="space-y-2" aria-label="Daftar fitur MarginGuard">
          {GUIDE_FEATURES.map((item) => {
            const Icon = item.icon;
            return (
              <li key={item.to}>
                <button
                  type="button"
                  data-testid={`guide-nav-${item.to.replace(/\//g, '-').replace(/^-/, '')}`}
                  onClick={() => handleOpenFeature(item.to)}
                  className="group flex w-full cursor-pointer items-center justify-between gap-3 rounded-[14px] border border-[var(--border)] bg-[var(--surface-muted)] px-3.5 py-3 text-left transition-colors hover:border-[var(--primary-soft-border)] hover:bg-[var(--primary-soft)] focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[var(--ring)]"
                >
                  <div className="flex min-w-0 items-start gap-3">
                    <span className="mt-0.5 flex h-8 w-8 shrink-0 items-center justify-center rounded-[10px] border border-[var(--border)] bg-[var(--surface)] text-[var(--primary-text)] shadow-[var(--shadow-xs)]">
                      <Icon className="h-4 w-4" aria-hidden="true" />
                    </span>
                    <div className="min-w-0">
                      <p className="text-sm font-semibold text-[var(--foreground)] group-hover:text-[var(--primary-text)]">
                        {item.name}
                      </p>
                      <p className="mt-0.5 text-xs leading-relaxed text-[var(--foreground-secondary)]">
                        {item.description}
                      </p>
                      <p className="mt-1 text-[11px] text-[var(--foreground-muted)]">
                        {item.subfeatures}
                      </p>
                    </div>
                  </div>
                  <ChevronRight
                    className="h-4 w-4 shrink-0 text-[var(--foreground-subtle)] transition-transform group-hover:translate-x-0.5 group-hover:text-[var(--primary-text)]"
                    aria-hidden="true"
                  />
                </button>
              </li>
            );
          })}
        </ul>
      </div>
    </Modal>
  );
}
