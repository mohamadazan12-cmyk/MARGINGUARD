import { useEffect, useState } from 'react';
import { CheckCircle2, Download, RefreshCw, Smartphone } from 'lucide-react';
import {
  applyPwaUpdate,
  getPwaState,
  promptPwaInstall,
  subscribePwaState,
  type PwaState,
} from '../lib/pwa';
import { Button, Card, StatusBadge } from './ui';

export function PwaInstallCard({
  onFeedback,
}: {
  onFeedback?: (tone: 'success' | 'info', message: string) => void;
}) {
  const [pwa, setPwa] = useState<PwaState>(() => getPwaState());
  const [installing, setInstalling] = useState(false);

  useEffect(() => subscribePwaState(setPwa), []);

  const handleInstall = async () => {
    setInstalling(true);
    const outcome = await promptPwaInstall();
    setInstalling(false);
    if (outcome === 'accepted') {
      onFeedback?.('success', 'MarginGuard sedang dipasang ke perangkat Anda.');
    } else if (outcome === 'dismissed') {
      onFeedback?.('info', 'Pemasangan aplikasi dibatalkan. Anda dapat memasangnya kapan saja.');
    }
  };

  return (
    <Card className="space-y-4" data-testid="pwa-install-card">
      <div className="flex flex-wrap items-start justify-between gap-2">
        <div className="flex items-start gap-2.5">
          <span className="mt-0.5 flex h-8 w-8 shrink-0 items-center justify-center rounded-[10px] border border-[var(--primary-soft-border)] bg-[var(--primary-soft)] text-[var(--primary-text)]">
            <Smartphone className="h-4 w-4" aria-hidden="true" />
          </span>
          <div>
            <h2 className="text-base font-semibold text-[var(--foreground)]">
              Aplikasi Perangkat (PWA)
            </h2>
            <p className="mt-0.5 text-xs text-[var(--foreground-muted)]">
              Pasang MarginGuard ke layar utama agar lebih cepat dibuka seperti aplikasi mandiri dan
              mendukung notifikasi peringatan harga bahan.
            </p>
          </div>
        </div>
        {pwa.isStandalone ? (
          <StatusBadge tone="success">
            <CheckCircle2 className="mr-1 inline h-3 w-3" aria-hidden="true" />
            Sudah Terinstal
          </StatusBadge>
        ) : pwa.canPromptInstall ? (
          <StatusBadge tone="accent">Siap Diinstal</StatusBadge>
        ) : (
          <StatusBadge tone="neutral">Mode Browser</StatusBadge>
        )}
      </div>

      {/* Only render Install button when browser actually supports installation & app is not installed */}
      {!pwa.isStandalone && pwa.canPromptInstall && (
        <div>
          <Button
            size="sm"
            disabled={installing}
            onClick={() => void handleInstall()}
            data-testid="btn-install-pwa"
          >
            <Download className="h-3.5 w-3.5" aria-hidden="true" />
            {installing ? 'Menyiapkan Instalasi...' : 'Instal MarginGuard'}
          </Button>
        </div>
      )}

      {pwa.updateAvailable && (
        <div className="flex flex-wrap items-center justify-between gap-2 rounded-[14px] border border-[var(--primary-soft-border)] bg-[var(--primary-soft)]/40 px-3.5 py-2.5 text-xs">
          <span className="font-medium text-[var(--foreground)]">
            Pembaruan versi terbaru MarginGuard tersedia.
          </span>
          <Button size="sm" onClick={applyPwaUpdate} data-testid="btn-apply-pwa-update">
            <RefreshCw className="h-3.5 w-3.5" aria-hidden="true" />
            Perbarui Sekarang
          </Button>
        </div>
      )}

      {/* Honest Android & iOS Install Guides */}
      {!pwa.isStandalone && (
        <div className="grid gap-3 text-xs sm:grid-cols-2">
          <div className="rounded-[14px] border border-[var(--border)] bg-[var(--surface-muted)] p-3.5">
            <p className="font-semibold text-[var(--foreground)]">Panduan Android (Chrome / Edge)</p>
            <ol className="mt-1.5 list-decimal space-y-1 pl-4 text-[var(--foreground-secondary)]">
              <li>
                Tekan tombol <strong>Instal MarginGuard</strong> di atas (jika tampil), atau ketuk
                ikon menu <strong>⋮</strong> di kanan atas browser.
              </li>
              <li>
                Pilih <strong>Instal aplikasi</strong> atau <strong>Tambahkan ke layar utama</strong>.
              </li>
              <li>Konfirmasi pemasangan hingga ikon MarginGuard muncul di layar utama.</li>
            </ol>
          </div>
          <div className="rounded-[14px] border border-[var(--border)] bg-[var(--surface-muted)] p-3.5">
            <p className="font-semibold text-[var(--foreground)]">Panduan iOS (Safari iPhone/iPad)</p>
            <ol className="mt-1.5 list-decimal space-y-1 pl-4 text-[var(--foreground-secondary)]">
              <li>
                Buka MarginGuard menggunakan browser <strong>Safari</strong>.
              </li>
              <li>
                Ketuk ikon <strong>Bagikan (Share)</strong> di bagian bawah layar, lalu pilih{' '}
                <strong>Tambah ke Layar Utama (Add to Home Screen)</strong>.
              </li>
              <li>
                Buka MarginGuard dari ikon layar utama untuk mengaktifkan notifikasi perangkat di
                iOS 16.4+.
              </li>
            </ol>
          </div>
        </div>
      )}

      <p className="text-[11px] text-[var(--foreground-muted)]">
        Demi keamanan, Service Worker hanya menyimpan tampilan antarmuka publik. Token login, data
        keuangan usaha, dan mutasi database tidak pernah disimpan di cache browser bersama.
      </p>
    </Card>
  );
}
