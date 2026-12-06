import { lazy, Suspense, useEffect } from 'react';
import { BrowserRouter, Navigate, Route, Routes } from 'react-router-dom';
import { AppProvider, useApp } from './AppProvider';
import { AppShell } from './AppShell';
import type { AppStateRepository } from '../repositories/types';
import { subscribeAppearanceSync } from '../theme/appearance';

import { LandingPage } from '../pages/LandingPage';

// Route-based code splitting so Recharts (~407 kB), Fuse.js, and heavy app pages
// load strictly on demand while keeping LandingPage (5 kB) instant for mobile LCP.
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
const SettingsPage = lazy(() =>
  import('../pages/SettingsPage').then((m) => ({ default: m.SettingsPage }))
);
const NotFoundPage = lazy(() =>
  import('../pages/NotFoundPage').then((m) => ({ default: m.NotFoundPage }))
);

function RouteLoadingFallback() {
  return (
    <div
      className="flex min-h-[240px] items-center justify-center p-6 text-sm text-[var(--foreground-muted)]"
      role="status"
      aria-live="polite"
    >
      Memuat halaman MarginGuard...
    </div>
  );
}

function ProtectedAppRoute() {
  const { activeBusiness } = useApp();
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
          <Route path="pengaturan" element={<SettingsPage />} />
        </Route>
        <Route path="*" element={<NotFoundPage />} />
      </Routes>
    </Suspense>
  );
}

export function App({ repository }: { repository?: AppStateRepository }) {
  useEffect(() => {
    return subscribeAppearanceSync();
  }, []);

  return (
    <AppProvider repository={repository}>
      <BrowserRouter>
        <AppRoutes />
      </BrowserRouter>
    </AppProvider>
  );
}
