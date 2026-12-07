import { useNavigate } from 'react-router-dom';
import { BrandMark, Button } from '../components/ui';

export function NotFoundPage() {
  const navigate = useNavigate();
  return (
    <div className="mg-page-enter flex min-h-dvh flex-col items-center justify-center bg-transparent p-4 text-[var(--foreground)]">
      <div className="mb-5 flex items-center gap-2.5">
        <BrandMark size="md" />
        <div className="text-left">
          <p className="text-sm font-semibold tracking-tight text-[var(--foreground)]">
            MarginGuard 2.0
          </p>
          <p className="text-[11px] text-[var(--foreground-muted)]">Jaga Untung Usaha</p>
        </div>
      </div>
      <div className="w-full max-w-md rounded-[20px] border border-[var(--border)] bg-[var(--surface)] p-7 text-center shadow-[var(--shadow-sm)]">
        <span className="inline-flex items-center rounded-full border border-[var(--primary-soft-border)] bg-[var(--primary-soft)] px-3 py-0.5 text-xs font-semibold text-[var(--primary-text)] tabular-nums">
          404
        </span>
        <h1 className="mt-3 text-xl font-semibold tracking-tight text-[var(--foreground)]">
          Halaman tidak ditemukan
        </h1>
        <p className="mt-2 text-sm leading-relaxed text-[var(--foreground-muted)]">
          Tautan yang Anda buka tidak tersedia pada MarginGuard 2.0.
        </p>
        <div className="mt-6 flex flex-wrap justify-center gap-2">
          <Button onClick={() => navigate('/app')}>Ke Ringkasan Usaha</Button>
          <Button variant="secondary" onClick={() => navigate('/')}>
            Ke Beranda
          </Button>
        </div>
      </div>
    </div>
  );
}
