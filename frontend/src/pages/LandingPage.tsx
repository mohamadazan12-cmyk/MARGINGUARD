import { lazy, Suspense, useEffect, useState } from 'react';
import { useNavigate } from 'react-router-dom';
import {
  AlertTriangle,
  ArrowRight,
  Calculator,
  ChefHat,
  Home,
  Moon,
  Play,
  ShieldCheck,
  Sun,
  Wallet,
} from 'lucide-react';
import { useOptionalAuth } from '../auth/AuthProvider';
import { useApp } from '../app/AppProvider';
import { BrandMark, Card, StatusBadge, TickMeter } from '../components/ui';
import { GoogleContinueButton } from '../components/GoogleAuthButton';
const PrivacyPolicyModal = lazy(() =>
  import('../components/LegalModals').then((m) => ({ default: m.PrivacyPolicyModal }))
);
const AiTermsModal = lazy(() =>
  import('../components/LegalModals').then((m) => ({ default: m.AiTermsModal }))
);
import {
  loadAppearancePreferences,
  resolveEffectiveTheme,
  saveAppearancePreferences,
} from '../theme/appearance';

function hasPersistedSupabaseSession(): boolean {
  try {
    for (let i = 0; i < window.localStorage.length; i += 1) {
      const key = window.localStorage.key(i);
      if (key && /^sb-[a-z0-9-]+-auth-token$/i.test(key)) {
        const val = window.localStorage.getItem(key);
        if (val && val.length > 20) return true;
      }
    }
  } catch {
    // Ignore restricted storage access
  }
  return false;
}

export function LandingPage() {
  const {
    selectDemoProfile,
    activeBusiness,
    cloudBusinessId,
    cloudError,
    cloudLoading,
    cloudResolvedForUserId,
    pushToast,
  } = useApp();
  const auth = useOptionalAuth();
  const navigate = useNavigate();
  const [privacyOpen, setPrivacyOpen] = useState(false);
  const [aiTermsOpen, setAiTermsOpen] = useState(false);
  const [googleLoading, setGoogleLoading] = useState(false);
  const [effectiveTheme, setEffectiveTheme] = useState<'light' | 'dark'>(() =>
    resolveEffectiveTheme(loadAppearancePreferences().mode)
  );

  // Auto-enter user's account directly whenever an active Google session exists on `/`
  // (including reopening browser, PWA Home Screen launch `/?source=pwa`, or OAuth return).
  useEffect(() => {
    if (!auth?.isAuthenticated || !auth.user) return;
    if (cloudLoading || cloudResolvedForUserId !== auth.user.id) return;
    if (cloudError && !cloudBusinessId) {
      navigate('/app', { replace: true });
      return;
    }
    navigate(cloudBusinessId ? '/app' : '/onboarding', { replace: true });
  }, [
    auth?.isAuthenticated,
    auth?.user,
    cloudBusinessId,
    cloudError,
    cloudLoading,
    cloudResolvedForUserId,
    navigate,
  ]);

  useEffect(() => {
    const syncTheme = () => {
      setEffectiveTheme(resolveEffectiveTheme(loadAppearancePreferences().mode));
    };
    window.addEventListener('marginguard:appearance-change', syncTheme);
    window.addEventListener('storage', syncTheme);
    return () => {
      window.removeEventListener('marginguard:appearance-change', syncTheme);
      window.removeEventListener('storage', syncTheme);
    };
  }, []);

  const handleSetTheme = (nextMode: 'light' | 'dark') => {
    const current = loadAppearancePreferences();
    const resolved = saveAppearancePreferences({ ...current, mode: nextMode });
    setEffectiveTheme(resolved);
  };

  const isDark = effectiveTheme === 'dark';
  const pageBgClass = isDark
    ? 'bg-[linear-gradient(180deg,#141518_0%,#0B0C0E_100%)]'
    : 'bg-[linear-gradient(180deg,#FAFAFA_0%,#ECEEF2_100%)]';
  const heroCardSurfaceClass = isDark
    ? 'border border-white/12 bg-[linear-gradient(180deg,#222326_0%,#121315_100%)] text-white shadow-md'
    : 'border border-[#D5D8DE] bg-[linear-gradient(180deg,#F8F8F7_0%,#E3E5E8_100%)] text-[#18181B] shadow-[var(--shadow-sm)]';
  const demoPillClass = isDark
    ? 'inline-flex cursor-pointer items-center gap-1.5 rounded-full border border-white/20 bg-white/14 px-3.5 py-1.5 text-xs font-semibold text-white transition hover:bg-white/22 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-white'
    : 'inline-flex cursor-pointer items-center gap-1.5 rounded-full border border-[#CFD3DA] bg-white/90 px-3.5 py-1.5 text-xs font-semibold text-[#18181B] shadow-xs transition hover:bg-white focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[var(--ring)]';

  const handleDemo = (key: 'putra' | 'rani') => {
    if (selectDemoProfile(key)) {
      navigate('/app');
    }
  };

  const handleGoogleStart = async () => {
    if (!auth?.isSupabaseConfigured) {
      navigate('/masuk');
      return;
    }
    setGoogleLoading(true);
    const res = await auth.signInWithGoogle('/app');
    setGoogleLoading(false);
    if (!res.ok) {
      pushToast('error', res.message);
    }
  };

  const shouldAutoEnterAccount = Boolean(
    (auth?.isAuthenticated && auth.user) ||
      (auth?.isSupabaseConfigured && auth.loading && hasPersistedSupabaseSession())
  );

  if (shouldAutoEnterAccount) {
    return (
      <div
        className={`flex min-h-dvh flex-col items-center justify-center gap-3 px-4 text-center text-[var(--foreground)] ${pageBgClass}`}
        data-testid="landing-auth-redirect-loading"
        role="status"
        aria-live="polite"
      >
        <BrandMark size="md" />
        <p className="text-sm font-medium text-[var(--foreground-secondary)]">
          Membuka akun usaha Anda...
        </p>
      </div>
    );
  }

  return (
    <div className={`min-h-dvh text-[var(--foreground)] transition-colors duration-200 ${pageBgClass}`}>
      {/* Crisp Editorial Top Navigation */}
      <header className="border-b border-[var(--border)] bg-[var(--surface)]/95 backdrop-blur-md">
        <div className="mx-auto flex h-16 max-w-6xl items-center justify-between gap-3 px-4 sm:px-6">
          <div className="flex items-center gap-2.5">
            <BrandMark size="sm" />
            <div>
              <p className="text-sm font-semibold tracking-tight text-[var(--foreground)]">
                MarginGuard
              </p>
              <p className="text-[11px] text-[var(--foreground-muted)]">
                Jaga Untung Usaha
              </p>
            </div>
          </div>
          <div
            className="inline-flex items-center rounded-full border border-[var(--border)] bg-[var(--surface-muted)] p-1"
            role="group"
            aria-label="Mode tampilan"
            data-testid="landing-theme-toggle"
          >
            <button
              type="button"
              onClick={() => handleSetTheme('light')}
              aria-pressed={effectiveTheme === 'light'}
              data-testid="landing-theme-light"
              className={`inline-flex cursor-pointer items-center gap-1.5 rounded-full px-3 py-1.5 text-xs font-medium transition-all ${
                effectiveTheme === 'light'
                  ? 'bg-[var(--surface)] text-[var(--foreground)] shadow-xs'
                  : 'text-[var(--foreground-muted)] hover:text-[var(--foreground)]'
              }`}
            >
              <Sun className="h-3.5 w-3.5" aria-hidden="true" />
              <span>Terang</span>
            </button>
            <button
              type="button"
              onClick={() => handleSetTheme('dark')}
              aria-pressed={effectiveTheme === 'dark'}
              data-testid="landing-theme-dark"
              className={`inline-flex cursor-pointer items-center gap-1.5 rounded-full px-3 py-1.5 text-xs font-medium transition-all ${
                effectiveTheme === 'dark'
                  ? 'bg-[var(--surface)] text-[var(--foreground)] shadow-xs'
                  : 'text-[var(--foreground-muted)] hover:text-[var(--foreground)]'
              }`}
            >
              <Moon className="h-3.5 w-3.5" aria-hidden="true" />
              <span>Gelap</span>
            </button>
          </div>
        </div>
      </header>

      <main className="mx-auto max-w-6xl space-y-8 px-4 py-8 sm:px-6 sm:py-12">
        {/* Compact Editorial Hero — Preserves FigCraft Approved Layout + Dual Mode Entry (Phase 3.4) */}
        <section className="mg-landing-reveal rounded-[22px] border border-[var(--border)] bg-[var(--surface)] p-6 shadow-[var(--shadow-sm)] sm:p-8">
          <div className="grid gap-8 lg:grid-cols-12 lg:items-center">
            <div className="space-y-5 lg:col-span-7">
              <div className="mg-landing-reveal space-y-4">
                <StatusBadge tone="accent">Know your costs. Protect your profits.</StatusBadge>
                <h1 className="text-2xl font-semibold tracking-[-0.03em] text-[var(--foreground)] sm:text-[2.25rem] sm:leading-[1.16]">
                  Ketahui produk mana yang berisiko kehilangan laba, mengapa itu terjadi, dan langkah
                  terbaik sebelum mengambil keputusan.
                </h1>
                <p className="max-w-2xl text-sm leading-relaxed text-[var(--foreground-muted)] sm:text-[15px]">
                  MarginGuard membantu pemilik UMKM kuliner menghitung HPP per porsi secara transparan,
                  menelusuri dampak kenaikan harga bahan ke setiap resep, memisahkan estimasi laba dari
                  arus kas, dan menguji skenario harga jual sebelum diterapkan.
                </p>
              </div>

              {/* Unified Google OAuth Welcome Card + Integrated Mode Demo Footer Band */}
              <div className="mg-landing-reveal mg-landing-delay-1 pt-1">
                <div className={`overflow-hidden rounded-[22px] ${heroCardSurfaceClass}`}>
                  <div className="p-5 sm:p-6" data-testid="landing-path-my-business">
                    <div className="flex items-start gap-3.5">
                      <div
                        className={`flex h-10 w-10 shrink-0 items-center justify-center rounded-[12px] border ${
                          isDark
                            ? 'border-amber-300/20 bg-amber-400/12 text-amber-300'
                            : 'border-amber-600/20 bg-amber-500/12 text-amber-700'
                        }`}
                      >
                        <Home className="h-4.5 w-4.5" aria-hidden="true" />
                      </div>
                      <div className="min-w-0 space-y-0.5">
                        <p
                          className={`text-lg font-semibold tracking-[-0.025em] sm:text-xl ${
                            isDark ? 'text-white' : 'text-[#18181B]'
                          }`}
                        >
                          Selamat datang.
                        </p>
                        <p
                          className={`text-xs leading-relaxed sm:text-[13px] ${
                            isDark ? 'text-white/70' : 'text-[#52525B]'
                          }`}
                        >
                          Masuk atau buat akun untuk mulai mengelola usaha Anda.
                        </p>
                      </div>
                    </div>

                    <div className="mt-4">
                      <GoogleContinueButton
                        loading={googleLoading}
                        onClick={() => void handleGoogleStart()}
                        testId="cta-google-login"
                      />
                    </div>

                    <p
                      className={`mt-3.5 text-[11.5px] leading-relaxed ${
                        isDark ? 'text-white/60' : 'text-[#52525B]'
                      }`}
                    >
                      Lanjutkan ke Google untuk memilih akun. Tidak perlu membuat kata sandi baru.
                    </p>
                  </div>

                  <div
                    className={`flex flex-wrap items-center justify-between gap-2.5 border-t px-5 py-3.5 sm:px-6 ${
                      isDark
                        ? 'border-white/12 bg-white/[0.04]'
                        : 'border-[#D2D6DC] bg-black/[0.03]'
                    }`}
                    data-testid="landing-path-demo"
                  >
                    <div className="flex items-center gap-2 text-xs">
                      <Play
                        className={`h-3.5 w-3.5 shrink-0 ${
                          isDark ? 'text-amber-300' : 'text-amber-600'
                        }`}
                        aria-hidden="true"
                      />
                      <span
                        className={`font-medium ${isDark ? 'text-white/85' : 'text-[#3F3F46]'}`}
                      >
                        Coba dulu tanpa login:
                      </span>
                    </div>
                    <div className="flex flex-wrap items-center gap-2">
                      <button
                        type="button"
                        onClick={() => handleDemo('putra')}
                        data-testid="cta-demo-putra"
                        className={demoPillClass}
                      >
                        Demo Putra
                        <ArrowRight className="h-3.5 w-3.5" aria-hidden="true" />
                      </button>
                      <button
                        type="button"
                        onClick={() => handleDemo('rani')}
                        data-testid="cta-demo-rani"
                        className={demoPillClass}
                      >
                        Demo Bu Rani
                        <ArrowRight className="h-3.5 w-3.5" aria-hidden="true" />
                      </button>
                    </div>
                  </div>
                </div>
              </div>

              <div className="flex flex-wrap items-center justify-between gap-2 text-xs text-[var(--foreground-secondary)]">
                <span>
                  Mode Demo dapat dicoba tanpa login dan tidak memengaruhi data akun Usaha Saya.
                </span>
                {activeBusiness && auth?.isAuthenticated && activeBusiness.mode === 'demo' && (
                  <button
                    type="button"
                    onClick={() => navigate('/app')}
                    className="cursor-pointer font-medium text-[var(--foreground-secondary)] underline-offset-4 hover:underline"
                  >
                    Lanjutkan {activeBusiness.name}
                  </button>
                )}
              </div>
            </div>

            {/* Structured Spotlight Rail (Light gradient #F8F8F7 -> #E3E5E8 in Light Mode, Charcoal gradient #222326 -> #121315 in Dark Mode) */}
            <div
              className={`mg-landing-reveal mg-landing-delay-2 space-y-3.5 rounded-[18px] p-5 sm:p-6 lg:col-span-5 ${heroCardSurfaceClass}`}
            >
              <div
                className={`space-y-2 border-b pb-3.5 ${
                  isDark ? 'border-white/15' : 'border-[#D2D6DC]'
                }`}
              >
                <div
                  className={`flex items-center justify-between gap-2 text-[11px] ${
                    isDark ? 'text-white/75' : 'text-[#52525B]'
                  }`}
                >
                  <span className="font-semibold tracking-wider uppercase">
                    Tiga Pertanyaan Utama Pemilik UMKM
                  </span>
                  <span
                    className={`rounded-full border px-2 py-0.5 text-[10.5px] font-medium ${
                      isDark
                        ? 'border-white/20 bg-white/10 text-white'
                        : 'border-[#CFD3DA] bg-white/85 text-[#18181B]'
                    }`}
                  >
                    Pantau Margin
                  </span>
                </div>
                <TickMeter
                  inverted={isDark}
                  percent={64}
                  targetPct={45}
                  ticks={28}
                  heightClass="h-3"
                />
              </div>
              <ol className="space-y-2.5 text-xs leading-relaxed">
                {[
                  {
                    title: '1. Apa yang sedang terjadi?',
                    desc: 'Deteksi perubahan harga bahan pangan dan kondisi omzet, margin, laba, serta kas terkini.',
                  },
                  {
                    title: '2. Apa dampaknya ke usaha saya?',
                    desc: 'Proyeksi kenaikan HPP, penurunan margin, dan potensi dampak laba harian tiap menu.',
                  },
                  {
                    title: '3. Apa yang dapat saya lakukan?',
                    desc: 'Bandingkan opsi naik harga atau tahan harga di Decision Simulator dengan panduan MarginGuard AI.',
                  },
                ].map((item) => (
                  <li
                    key={item.title}
                    className={`rounded-[14px] border p-3.5 ${
                      isDark
                        ? 'border-white/15 bg-white/10'
                        : 'border-[#D8DBE0] bg-white/75 shadow-[0_1px_2px_rgba(15,23,42,0.03)]'
                    }`}
                  >
                    <p className={`font-semibold ${isDark ? 'text-white' : 'text-[#18181B]'}`}>
                      {item.title}
                    </p>
                    <p
                      className={`mt-0.5 ${
                        isDark ? 'text-[var(--spotlight-muted)]' : 'text-[#52525B]'
                      }`}
                    >
                      {item.desc}
                    </p>
                  </li>
                ))}
              </ol>
            </div>
          </div>
        </section>

        {/* Integrated Workflow Pillars */}
        <section className="mg-landing-reveal mg-landing-delay-3 space-y-3.5">
          <div className="flex flex-wrap items-end justify-between gap-2">
            <h2 className="text-base font-semibold text-[var(--foreground)]">
              Alur Keputusan Terintegrasi
            </h2>
            <p className="text-xs text-[var(--foreground-muted)]">
              Dirancang khusus untuk kebutuhan operasional harian UMKM kuliner.
            </p>
          </div>
          <div className="grid gap-3.5 sm:grid-cols-2 lg:grid-cols-4">
            <Card>
              <span className="inline-flex h-10 w-10 items-center justify-center rounded-[12px] border border-[var(--primary-soft-border)] bg-[var(--primary-soft)] text-[var(--primary-text)]">
                <ChefHat className="h-5 w-5" aria-hidden="true" />
              </span>
              <h3 className="mt-3.5 text-sm font-semibold text-[var(--foreground)]">
                1. Bahan &amp; Resep (HPP)
              </h3>
              <p className="mt-1.5 text-xs leading-relaxed text-[var(--foreground-muted)]">
                Konversi satuan otomatis (kg↔g, l↔ml, pcs). Bahan di luar katalog pasar tetap
                dihitung penuh secara manual.
              </p>
            </Card>
            <Card>
              <span className="inline-flex h-10 w-10 items-center justify-center rounded-[12px] border border-[var(--warning-border)] bg-[var(--warning-bg)] text-[var(--warning-text)]">
                <AlertTriangle className="h-5 w-5" aria-hidden="true" />
              </span>
              <h3 className="mt-3.5 text-sm font-semibold text-[var(--foreground)]">
                2. Profit Risk Radar
              </h3>
              <p className="mt-1.5 text-xs leading-relaxed text-[var(--foreground-muted)]">
                Lacak perubahan acuan harga pangan ke produk terdampak, lengkap dengan proyeksi HPP
                tanpa menimpa harga beli aktual.
              </p>
            </Card>
            <Card>
              <span className="inline-flex h-10 w-10 items-center justify-center rounded-[12px] border border-[var(--primary-soft-border)] bg-[var(--primary-soft)] text-[var(--primary-text)]">
                <Calculator className="h-5 w-5" aria-hidden="true" />
              </span>
              <h3 className="mt-3.5 text-sm font-semibold text-[var(--foreground)]">
                3. Decision Simulator
              </h3>
              <p className="mt-1.5 text-xs leading-relaxed text-[var(--foreground-muted)]">
                Bandingkan skenario harga jual, volume, dan biaya terhadap kondisi awal terkunci
                tanpa mengubah transaksi nyata.
              </p>
            </Card>
            <Card>
              <span className="inline-flex h-10 w-10 items-center justify-center rounded-[12px] border border-[var(--success-border)] bg-[var(--success-bg)] text-[var(--success-text)]">
                <Wallet className="h-5 w-5" aria-hidden="true" />
              </span>
              <h3 className="mt-3.5 text-sm font-semibold text-[var(--foreground)]">
                4. Laba vs Kas &amp; AI
              </h3>
              <p className="mt-1.5 text-xs leading-relaxed text-[var(--foreground-muted)]">
                Pahami perbedaan laba operasional dan arus kas bersih, dibantu penjelasan
                MarginGuard AI berbasis angka mesin.
              </p>
            </Card>
          </div>
        </section>

        {/* Honest Methodology & Disclaimer */}
        <section className="mg-landing-reveal mg-landing-delay-4 rounded-[20px] border border-[var(--border)] bg-[var(--surface)] p-5 text-xs leading-relaxed text-[var(--foreground-muted)] shadow-[var(--shadow-sm)]">
          <div className="flex items-start gap-3">
            <ShieldCheck
              className="mt-0.5 h-4 w-4 shrink-0 text-[var(--primary-text)]"
              aria-hidden="true"
            />
            <div className="space-y-1">
              <p className="font-semibold text-[var(--foreground)]">
                Transparansi Metode &amp; Batasan
              </p>
              <p>
                Perhitungan HPP dan keuangan dijalankan oleh mesin kalkulasi deterministik
                berdasarkan harga beli aktual terakhir (estimasi biaya produksi, bukan valuasi stok
                FIFO/akuntansi pajak). Referensi harga pasar bersumber dari PIHPS Bank Indonesia
                melalui agregator pihak ketiga tidak resmi dan selalu dipisahkan dari harga pemasok
                Anda. Data akun Usaha Saya disimpan pada database cloud terpisah per akun, sedangkan
                Mode Demo menggunakan data simulasi sintetis secara lokal di browser.
              </p>
            </div>
          </div>
        </section>
      </main>

      <footer className="border-t border-[var(--border)] bg-[var(--surface)]/80">
        <div className="mx-auto flex max-w-6xl flex-col gap-2 px-4 py-5 text-xs text-[var(--foreground-muted)] sm:flex-row sm:items-center sm:justify-between sm:px-6">
          <p>MarginGuard — Jaga Untung Usaha UMKM Kuliner</p>
          <div className="flex flex-wrap items-center gap-4">
            <button
              type="button"
              onClick={() => setPrivacyOpen(true)}
              data-testid="landing-footer-privacy"
              className="cursor-pointer font-medium text-[var(--foreground-secondary)] underline-offset-4 transition-colors hover:text-[var(--primary-text)] hover:underline"
            >
              Kebijakan Privasi
            </button>
            <button
              type="button"
              onClick={() => setAiTermsOpen(true)}
              data-testid="landing-footer-ai-terms"
              className="cursor-pointer font-medium text-[var(--foreground-secondary)] underline-offset-4 transition-colors hover:text-[var(--primary-text)] hover:underline"
            >
              Ketentuan Penggunaan AI
            </button>
          </div>
        </div>
      </footer>

      {(privacyOpen || aiTermsOpen) && (
        <Suspense fallback={null}>
          <PrivacyPolicyModal open={privacyOpen} onClose={() => setPrivacyOpen(false)} />
          <AiTermsModal open={aiTermsOpen} onClose={() => setAiTermsOpen(false)} />
        </Suspense>
      )}
    </div>
  );
}
