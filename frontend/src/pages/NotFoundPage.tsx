import { useNavigate } from 'react-router-dom';
import { Button } from '../components/ui';

export function NotFoundPage() {
  const navigate = useNavigate();
  return (
    <div className="flex min-h-dvh items-center justify-center bg-transparent p-4 text-[var(--foreground)]">
      <div className="w-full max-w-md rounded-[12px] border border-[var(--border)] bg-[var(--surface)] p-6 text-center shadow-[var(--shadow-sm)]">
        <p className="text-sm font-semibold text-[var(--primary-text)] tabular-nums">404</p>
        <h1 className="mt-1 text-xl font-semibold text-[var(--foreground)]">
          Halaman tidak ditemukan
        </h1>
        <p className="mt-2 text-sm text-[var(--foreground-muted)]">
          Tautan yang Anda buka tidak tersedia pada MarginGuard 2.0.
        </p>
        <div className="mt-5 flex justify-center gap-2">
          <Button onClick={() => navigate('/app')}>Ke Dashboard</Button>
          <Button variant="secondary" onClick={() => navigate('/')}>
            Ke Beranda
          </Button>
        </div>
      </div>
    </div>
  );
}
