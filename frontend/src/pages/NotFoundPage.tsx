import { useNavigate } from 'react-router-dom';
import { Button } from '../components/ui';

export function NotFoundPage() {
  const navigate = useNavigate();
  return (
    <div className="flex min-h-screen items-center justify-center bg-slate-50 p-4">
      <div className="max-w-md rounded-xl border border-slate-200 bg-white p-6 text-center shadow-xs">
        <p className="text-sm font-bold text-emerald-700">404</p>
        <h1 className="mt-1 text-xl font-bold text-slate-900">Halaman tidak ditemukan</h1>
        <p className="mt-2 text-sm text-slate-600">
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
