import { useEffect, useRef, useState } from 'react';
import { useNavigate } from 'react-router-dom';
import { Loader2 } from 'lucide-react';
import { useAuth } from '../../auth/AuthProvider';
import { useApp } from '../../app/AppProvider';
import { sanitizeRedirectPath, supabase } from '../../lib/supabaseClient';
import { Button, InlineAlert } from '../../components/ui';
import { AuthLayout } from './AuthLayout';

/**
 * Handles Google OAuth PKCE & redirect callbacks from Supabase Auth.
 * Waits for Supabase's `detectSessionInUrl: true` session resolution and cloud business lookup
 * so brand-new accounts go directly to /onboarding instead of Demo Putra.
 */
export function AuthCallbackPage() {
  const { isAuthenticated, loading, user } = useAuth();
  const {
    cloudBusinessId,
    cloudError,
    cloudLoading,
    cloudResolvedForUserId,
    refreshCloudData,
  } = useApp();
  const navigate = useNavigate();
  const [errorMsg, setErrorMsg] = useState<string | null>(null);
  const [exchangingCode, setExchangingCode] = useState(false);
  const fallbackAttemptedRef = useRef(false);

  const params = new URLSearchParams(window.location.search);
  const safeNext = sanitizeRedirectPath(params.get('next'), '/app');

  useEffect(() => {
    if (!supabase) {
      setErrorMsg('Konfigurasi Supabase belum tersedia pada lingkungan ini.');
      return;
    }

    const searchParams = new URLSearchParams(window.location.search);
    const hashParams = new URLSearchParams(window.location.hash.replace(/^#/, ''));
    const errDesc =
      searchParams.get('error_description') ??
      searchParams.get('error') ??
      hashParams.get('error_description') ??
      hashParams.get('error');
    if (errDesc) {
      setErrorMsg('Proses masuk dengan Google dibatalkan atau gagal. Silakan coba kembali.');
      return;
    }

    if (loading || exchangingCode) return;

    // 1. Authenticated -> wait until cloud business status is resolved, then route cleanly
    if (isAuthenticated && user) {
      if (cloudLoading || cloudResolvedForUserId !== user.id) return;
      // NEVER treat a database connection error as a new user needing onboarding!
      if (cloudError && !cloudBusinessId) {
        setErrorMsg(cloudError);
        return;
      }
      navigate(cloudBusinessId ? safeNext : '/onboarding', { replace: true });
      return;
    }

    // 2. Fallback: if URL still carries a PKCE `code` that detectSessionInUrl didn't exchange yet
    const code = searchParams.get('code');
    if (code && !fallbackAttemptedRef.current) {
      fallbackAttemptedRef.current = true;
      setExchangingCode(true);
      supabase.auth
        .exchangeCodeForSession(code)
        .then(({ error }) => {
          if (error) {
            setErrorMsg(
              'Verifikasi sesi Google gagal atau sudah kedaluwarsa. Silakan masuk kembali.'
            );
          }
        })
        .catch(() => {
          setErrorMsg('Koneksi terputus saat memverifikasi akun Google.');
        })
        .finally(() => {
          setExchangingCode(false);
        });
      return;
    }

    // 3. No session and no pending code -> back to /masuk
    navigate('/masuk', { replace: true });
  }, [
    cloudBusinessId,
    cloudError,
    cloudLoading,
    cloudResolvedForUserId,
    exchangingCode,
    isAuthenticated,
    loading,
    navigate,
    safeNext,
    user,
  ]);

  return (
    <AuthLayout
      title="Menghubungkan Akun Google"
      subtitle="Mohon tunggu sebentar, sistem sedang menyiapkan sesi usaha Anda."
    >
      {errorMsg ? (
        <div className="space-y-4">
          <InlineAlert tone="danger">{errorMsg}</InlineAlert>
          <div className="flex flex-col gap-2">
            {isAuthenticated && cloudError && (
              <Button
                className="w-full"
                onClick={() => {
                  setErrorMsg(null);
                  void refreshCloudData({ preferActivate: true });
                }}
              >
                Coba Muat Ulang Data Usaha
              </Button>
            )}
            <Button
              variant={isAuthenticated && cloudError ? 'secondary' : 'primary'}
              className="w-full"
              onClick={() => navigate('/masuk')}
            >
              Kembali ke Halaman Masuk
            </Button>
          </div>
        </div>
      ) : (
        <div className="flex flex-col items-center gap-3 py-6 text-sm text-[var(--foreground-muted)]">
          <Loader2 className="h-6 w-6 animate-spin text-[var(--primary-text)]" aria-hidden="true" />
          <span>Menyiapkan sesi akun Google Anda...</span>
        </div>
      )}
    </AuthLayout>
  );
}
