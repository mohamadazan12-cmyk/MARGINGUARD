import { useEffect, useState } from 'react';
import { useNavigate, useSearchParams } from 'react-router-dom';
import { ArrowLeft, Home } from 'lucide-react';
import { useAuth } from '../../auth/AuthProvider';
import { useApp } from '../../app/AppProvider';
import { sanitizeRedirectPath } from '../../lib/supabaseClient';
import { BrandMark, Button, InlineAlert } from '../../components/ui';
import { GoogleContinueButton } from '../../components/GoogleAuthButton';
import { AiTermsModal, PrivacyPolicyModal } from '../../components/LegalModals';

export function LoginPage() {
  const { signInWithGoogle, isAuthenticated, isSupabaseConfigured, supabaseNotice, user } =
    useAuth();
  const {
    selectDemoProfile,
    cloudBusinessId,
    cloudError,
    cloudLoading,
    cloudResolvedForUserId,
  } = useApp();
  const navigate = useNavigate();
  const [searchParams] = useSearchParams();

  const [submitting, setSubmitting] = useState(false);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);
  const [privacyOpen, setPrivacyOpen] = useState(false);
  const [aiTermsOpen, setAiTermsOpen] = useState(false);

  const safeNext = sanitizeRedirectPath(searchParams.get('next'), '/app');

  useEffect(() => {
    if (!isAuthenticated || !user) return;
    if (isSupabaseConfigured && (cloudLoading || cloudResolvedForUserId !== user.id)) return;
    if (cloudError && !cloudBusinessId) {
      navigate('/app', { replace: true });
      return;
    }
    navigate(cloudBusinessId ? safeNext : '/onboarding', { replace: true });
  }, [
    cloudBusinessId,
    cloudError,
    cloudLoading,
    cloudResolvedForUserId,
    isAuthenticated,
    isSupabaseConfigured,
    navigate,
    safeNext,
    user,
  ]);

  const handleGoogleContinue = async () => {
    setErrorMsg(null);
    setSubmitting(true);
    const res = await signInWithGoogle(safeNext);
    setSubmitting(false);

    if (!res.ok) {
      setErrorMsg(res.message);
    }
  };

  return (
    <div className="flex min-h-dvh flex-col bg-transparent text-[var(--foreground)]">
      <header className="border-b border-[var(--border)] bg-[var(--surface)]/95 backdrop-blur-md">
        <div className="mx-auto flex h-15 max-w-5xl items-center justify-between gap-3 px-4 sm:px-6">
          <button
            type="button"
            onClick={() => navigate('/')}
            className="flex cursor-pointer items-center gap-2.5 text-left"
          >
            <BrandMark size="sm" />
            <div>
              <p className="text-sm font-semibold tracking-tight text-[var(--foreground)]">
                MarginGuard
              </p>
              <p className="text-[11px] text-[var(--foreground-muted)]">Jaga Untung Usaha</p>
            </div>
          </button>
          <Button size="sm" variant="secondary" onClick={() => navigate('/')}>
            <ArrowLeft className="h-3.5 w-3.5" aria-hidden="true" />
            Kembali
          </Button>
        </div>
      </header>

      <main className="mg-page-enter flex flex-1 items-center justify-center px-4 py-10 sm:py-16">
        <div className="w-full max-w-[420px] space-y-5">
          {/* Elevated Minimalist Google Welcome Card */}
          <section
            className="mg-spotlight-card rounded-[28px] p-7 shadow-xl sm:p-9"
            data-testid="login-form"
          >
            <div className="flex h-12 w-12 items-center justify-center rounded-[14px] border border-amber-300/20 bg-amber-400/12 text-amber-300">
              <Home className="h-5 w-5" aria-hidden="true" />
            </div>

            <div className="mt-6 space-y-2">
              <h1 className="text-[1.85rem] font-semibold tracking-[-0.03em] text-white sm:text-[2.1rem] sm:leading-[1.15]">
                Selamat datang.
              </h1>
              <p className="text-[14.5px] leading-relaxed text-white/70">
                Masuk atau buat akun untuk mulai mengelola usaha Anda.
              </p>
            </div>

            {!isSupabaseConfigured && supabaseNotice && (
              <div className="mt-5">
                <InlineAlert tone="warning" title="Koneksi akun cloud belum dikonfigurasi">
                  {supabaseNotice}
                </InlineAlert>
              </div>
            )}

            {errorMsg && (
              <div className="mt-5">
                <InlineAlert tone="danger" data-testid="login-error">
                  {errorMsg}
                </InlineAlert>
              </div>
            )}

            <div className="mt-7">
              <GoogleContinueButton
                onClick={() => void handleGoogleContinue()}
                loading={submitting}
                testId="submit-google-login-btn"
              />
            </div>

            <hr className="my-6 border-white/12" />

            <p className="text-xs leading-relaxed text-white/60">
              Lanjutkan ke Google untuk memilih akun.
              <br />
              Tidak perlu membuat kata sandi baru.
            </p>
          </section>

          <div className="space-y-2.5 text-center text-xs text-[var(--foreground-muted)]">
            <p className="leading-relaxed">
              Dengan melanjutkan, Anda menyetujui{' '}
              <button
                type="button"
                onClick={() => setPrivacyOpen(true)}
                data-testid="login-privacy-link"
                className="cursor-pointer font-semibold text-[var(--foreground-secondary)] underline underline-offset-4 hover:text-[var(--foreground)]"
              >
                Kebijakan Privasi
              </button>{' '}
              dan{' '}
              <button
                type="button"
                onClick={() => setAiTermsOpen(true)}
                data-testid="login-ai-terms-link"
                className="cursor-pointer font-semibold text-[var(--foreground-secondary)] underline underline-offset-4 hover:text-[var(--foreground)]"
              >
                Ketentuan AI
              </button>
              .
            </p>
            <p>
              Ingin mencoba tanpa akun?{' '}
              <button
                type="button"
                onClick={() => {
                  if (selectDemoProfile('putra')) navigate('/app');
                }}
                data-testid="login-demo-btn"
                className="cursor-pointer font-semibold text-[var(--foreground)] underline-offset-4 hover:underline"
              >
                Buka Mode Demo
              </button>
            </p>
          </div>
        </div>
      </main>

      <PrivacyPolicyModal open={privacyOpen} onClose={() => setPrivacyOpen(false)} />
      <AiTermsModal open={aiTermsOpen} onClose={() => setAiTermsOpen(false)} />
    </div>
  );
}
