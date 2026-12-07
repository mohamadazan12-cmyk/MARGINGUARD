import { lazy, Suspense, useEffect } from 'react';
import { BrowserRouter, Navigate, Route, Routes, useLocation, useNavigate } from 'react-router-dom';
import { AlertTriangle, LogOut, RefreshCw } from 'lucide-react';
import { AuthProvider, useOptionalAuth, type AuthContextValue } from '../auth/AuthProvider';
import { AppProvider, useApp } from './AppProvider';
const AppShell = lazy(() =>
  import('./AppShell').then((m) => ({ default: m.AppShell }))
);
import { BrandMark, Button, Card, InlineAlert } from '../components/ui';
import type { AppStateRepository } from '../repositories/types';
import type { SupabaseBusinessRepository } from '../repositories/supabaseRepository';
import { subscribeAppearanceSync } from '../theme/appearance';

import { LandingPage } from '../pages/LandingPage';

// Route-based code splitting so Recharts (~407 kB), Fuse.js, and heavy app pages
// load strictly on demand while keeping LandingPage instant for mobile LCP.
const LoginPage = lazy(() =>
  import('../pages/auth/LoginPage').then((m) => ({ default: m.LoginPage }))
);
const AuthCallbackPage = lazy(() =>
  import('../pages/auth/AuthCallbackPage').then((m) => ({ default: m.AuthCallbackPage }))
);
const OnboardingPage = lazy(() =>
  import('../pages/OnboardingPage').then((m) => ({ default: m.OnboardingPage }))
);
const DashboardPage = lazy(() =>
  import('../pages/DashboardPage').then((m) => ({ default: m.DashboardPage }))
);
const IngredientsPage = lazy(() =>
  import('../pages/IngredientsPage').then((m) => ({ default: m.IngredientsPage }))
);
const ProductsPage = lazy(() =>
  import('../pages/ProductsPage').then((m) => ({ default: m.ProductsPage }))
);
const MarketPage = lazy(() =>
  import('../pages/MarketPage').then((m) => ({ default: m.MarketPage }))
);
const RiskRadarPage = lazy(() =>
  import('../pages/RiskRadarPage').then((m) => ({ default: m.RiskRadarPage }))
);
const FinancialsPage = lazy(() =>
  import('../pages/FinancialsPage').then((m) => ({ default: m.FinancialsPage }))
);
const SimulatorPage = lazy(() =>
  import('../pages/SimulatorPage').then((m) => ({ default: m.SimulatorPage }))
);
const AiAnalystPage = lazy(() =>
  import('../pages/AiAnalystPage').then((m) => ({ default: m.AiAnalystPage }))
);
const BusinessProfilePage = lazy(() =>
  import('../pages/BusinessProfilePage').then((m) => ({ default: m.BusinessProfilePage }))
);
const SettingsPage = lazy(() =>
  import('../pages/SettingsPage').then((m) => ({ default: m.SettingsPage }))
);
const NotFoundPage = lazy(() =>
  import('../pages/NotFoundPage').then((m) => ({ default: m.NotFoundPage }))
);

function RouteLoadingFallback({ label = 'Memuat halaman MarginGuard...' }: { label?: string }) {
  return (
    <div
      className="flex min-h-[240px] items-center justify-center p-6 text-sm text-[var(--foreground-muted)]"
      role="status"
      aria-live="polite"
    >
      {label}
    </div>
  );
}

function CloudConnectionErrorScreen({
  message,
  onRetry,
  onSignOut,
}: {
  message: string;
  onRetry: () => void;
  onSignOut: () => void;
}) {
  return (
    <div
      className="flex min-h-dvh items-center justify-center bg-transparent px-4 py-10 text-[var(--foreground)]"
      data-testid="cloud-connection-error"
    >
      <Card className="w-full max-w-md space-y-4">
        <div className="flex items-center gap-3">
          <BrandMark size="sm" />
          <div>
            <p className="text-sm font-semibold text-[var(--foreground)]">MarginGuard</p>
            <p className="text-xs text-[var(--foreground-muted)]">Koneksi Akun Usaha Saya</p>
          </div>
        </div>
        <div className="flex items-start gap-2.5">
          <AlertTriangle
            className="mt-0.5 h-5 w-5 shrink-0 text-[var(--danger-text)]"
            aria-hidden="true"
          />
          <div className="space-y-1">
            <h1 className="text-base font-semibold text-[var(--foreground)]">
              Gagal Terhubung ke Database Usaha
            </h1>
            <p className="text-xs leading-relaxed text-[var(--foreground-muted)]">
              MarginGuard tidak mengalihkan Anda ke Mode Demo secara otomatis agar data usaha Anda
              tetap terisolasi dengan aman.
            </p>
          </div>
        </div>
        <InlineAlert tone="danger">{message}</InlineAlert>
        <div className="flex flex-wrap items-center gap-2 pt-1">
          <Button onClick={onRetry} data-testid="btn-retry-cloud-load">
            <RefreshCw className="h-3.5 w-3.5" aria-hidden="true" />
            Coba Muat Ulang
          </Button>
          <Button variant="secondary" onClick={onSignOut} data-testid="btn-cloud-error-logout">
            <LogOut className="h-3.5 w-3.5" aria-hidden="true" />
            Keluar
          </Button>
        </div>
      </Card>
    </div>
  );
}

function ProtectedAppRoute() {
  const {
    activeBusiness,
    cloudLoading,
    cloudError,
    cloudBusinessId,
    cloudResolvedForUserId,
    refreshCloudData,
  } = useApp();
  const auth = useOptionalAuth();
  const location = useLocation();
  const navigate = useNavigate();

  const isCloudPending = Boolean(
    auth?.isSupabaseConfigured &&
      auth.isAuthenticated &&
      auth.user &&
      cloudResolvedForUserId !== auth.user.id
  );

  if (auth?.loading || cloudLoading || isCloudPending) {
    return <RouteLoadingFallback label="Memuat sesi & data usaha Anda..." />;
  }

  // When cloud auth is configured: enforce strict auth & cloud-vs-demo isolation
  if (auth?.isSupabaseConfigured) {
    if (!auth.isAuthenticated) {
      // Unauthenticated visitors may explicitly browse Mode Demo only
      if (activeBusiness?.mode === 'demo') {
        return <AppShell />;
      }
      const nextParam = encodeURIComponent(`${location.pathname}${location.search}`);
      return <Navigate to={`/masuk?next=${nextParam}`} replace />;
    }

    // Authenticated user who explicitly opened Mode Demo while no cloud load error occurred
    if (activeBusiness?.mode === 'demo' && !cloudError) {
      return <AppShell />;
    }

    // NEVER fall back to Demo Putra when Supabase fails to load!
    if (cloudError && !cloudBusinessId) {
      return (
        <CloudConnectionErrorScreen
          message={cloudError}
          onRetry={() => void refreshCloudData({ preferActivate: true })}
          onSignOut={() => {
            void auth.signOut().finally(() => navigate('/', { replace: true }));
          }}
        />
      );
    }

    // Brand-new authenticated Google user (0 businesses in Supabase) -> /onboarding
    if (!cloudBusinessId || !activeBusiness) {
      return <Navigate to="/onboarding" replace />;
    }

    return <AppShell />;
  }

  // Offline/unconfigured mode (no Supabase env configured)
  if (activeBusiness?.mode === 'demo') {
    return <AppShell />;
  }
  if (!activeBusiness) {
    return <Navigate to="/onboarding" replace />;
  }
  return <AppShell />;
}

export function AppRoutes() {
  return (
    <Suspense fallback={<RouteLoadingFallback />}>
      <Routes>
        <Route path="/" element={<LandingPage />} />
        <Route path="/masuk" element={<LoginPage />} />
        <Route path="/daftar" element={<Navigate to="/masuk" replace />} />
        <Route path="/lupa-password" element={<Navigate to="/masuk" replace />} />
        <Route path="/reset-password" element={<Navigate to="/masuk" replace />} />
        <Route path="/auth/callback" element={<AuthCallbackPage />} />
        <Route path="/onboarding" element={<OnboardingPage />} />
        <Route path="/app" element={<ProtectedAppRoute />}>
          <Route index element={<DashboardPage />} />
          <Route path="bahan" element={<IngredientsPage />} />
          <Route path="produk" element={<ProductsPage />} />
          <Route path="pasar" element={<MarketPage />} />
          <Route path="risiko" element={<RiskRadarPage />} />
          <Route path="keuangan" element={<FinancialsPage />} />
          <Route path="simulasi" element={<SimulatorPage />} />
          <Route path="asisten" element={<AiAnalystPage />} />
          <Route path="profil-usaha" element={<BusinessProfilePage />} />
          <Route path="pengaturan" element={<SettingsPage />} />
        </Route>
        <Route path="*" element={<NotFoundPage />} />
      </Routes>
    </Suspense>
  );
}

export function App({
  repository,
  cloudRepository,
  initialAuthOverride,
}: {
  repository?: AppStateRepository;
  cloudRepository?: SupabaseBusinessRepository | null;
  initialAuthOverride?: Partial<AuthContextValue>;
}) {
  useEffect(() => {
    return subscribeAppearanceSync();
  }, []);

  return (
    <AuthProvider initialAuthOverride={initialAuthOverride}>
      <AppProvider repository={repository} cloudRepository={cloudRepository}>
        <BrowserRouter>
          <AppRoutes />
        </BrowserRouter>
      </AppProvider>
    </AuthProvider>
  );
}
