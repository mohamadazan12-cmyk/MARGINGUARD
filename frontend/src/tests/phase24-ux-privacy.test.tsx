import { describe, expect, it, vi } from 'vitest';
import { fireEvent, render, screen, waitFor, within } from '@testing-library/react';
import { MemoryRouter, Route, Routes } from 'react-router-dom';
import { GUIDE_FEATURES, QuickGuideModal } from '../components/QuickGuideModal';
import { AiTermsModal, PrivacyPolicyModal } from '../components/LegalModals';
import { MarketHistoryChart } from '../components/charts/MarketHistoryChart';
import {
  computeMarketYAxisDomain,
  formatChartAxisRp,
  sanitizeMarketHistorySeries,
} from '../components/charts/chartUtils';
import { DashboardTrendChart } from '../components/charts/DashboardTrendChart';
import { SimulatorSensitivityChart } from '../components/charts/SimulatorSensitivityChart';
import { PurchaseSummaryChart } from '../components/charts/PurchaseSummaryChart';
import { IngredientsPage } from '../pages/IngredientsPage';
import { RiskRadarPage } from '../pages/RiskRadarPage';
import { calculateFinancialSummary } from '../domain/finance';
import { createInitialAppState, PUTRA_BUSINESS_ID } from '../repositories/demoSeeds';
import { recordCashAdjustmentState, recordPurchaseState } from '../repositories/useCases';
import { AppProvider } from '../app/AppProvider';
import { AppShell } from '../app/AppShell';
import { DashboardPage } from '../pages/DashboardPage';
import type { Observation, PersistedAppState } from '../domain/types';
import type { AppStateRepository } from '../repositories/types';

class MemoryRepo implements AppStateRepository {
  private state: PersistedAppState;
  constructor(initial: PersistedAppState) {
    this.state = initial;
  }
  load() {
    return { state: this.state, quarantinedNotice: null };
  }
  save(next: PersistedAppState) {
    this.state = next;
  }
  clearQuarantine() {}
}

describe('Phase 2.4 UX, Functional & Privacy Refinement Regressions (REV-15 to REV-22)', () => {
  it('REV-16: QuickGuideModal stays closed by default, lists all 10 features, navigates & closes on click, and closes on Escape', () => {
    const onClose = vi.fn();

    const { rerender } = render(
      <MemoryRouter>
        <QuickGuideModal open={false} onClose={onClose} />
      </MemoryRouter>
    );
    expect(screen.queryByText('Panduan MarginGuard')).toBeNull();

    rerender(
      <MemoryRouter>
        <QuickGuideModal open={true} onClose={onClose} />
      </MemoryRouter>
    );

    expect(screen.getByText('Panduan MarginGuard')).toBeTruthy();
    expect(
      screen.getByText(/Temukan fitur yang sesuai dengan kebutuhan usaha Anda\./)
    ).toBeTruthy();
    expect(GUIDE_FEATURES).toHaveLength(10);

    for (const feat of GUIDE_FEATURES) {
      const testId = `guide-nav-${feat.to.replace(/\//g, '-').replace(/^-/, '')}`;
      expect(screen.getByTestId(testId)).toBeTruthy();
    }

    fireEvent.click(screen.getByTestId('guide-nav-app-pasar'));
    expect(onClose).toHaveBeenCalledTimes(1);

    fireEvent.keyDown(window, { key: 'Escape' });
    expect(onClose).toHaveBeenCalledTimes(2);
  });

  it('REV-17: Privacy Policy and AI Terms modals provide transparent disclosures and contain zero unsupported security claims', () => {
    const { rerender } = render(<PrivacyPolicyModal open={true} onClose={() => {}} />);
    const privacyText = screen.getByTestId('privacy-policy-content').textContent ?? '';

    expect(privacyText).toContain('LocalStorage');
    expect(privacyText).toContain('Supabase');
    expect(privacyText).toContain('Row Level Security');
    expect(privacyText).toContain('Gemini Free Tier');
    expect(privacyText).toContain('tidak aktif secara bawaan');

    // Strictly forbid unsupported absolute claims!
    for (const forbidden of [
      /100%\s*aman/i,
      /data tidak pernah dikirim/i,
      /terenkripsi sepenuhnya/i,
      /tidak digunakan untuk pelatihan/i,
    ]) {
      expect(privacyText).not.toMatch(forbidden);
    }

    rerender(<AiTermsModal open={true} onClose={() => {}} />);
    const termsText = screen.getByTestId('ai-terms-content').textContent ?? '';

    expect(termsText).toContain('bukan pengganti');
    expect(termsText).toContain('kekeliruan');
    expect(termsText).toContain('tangan Anda');
    expect(termsText).toContain('API key');
    for (const forbidden of [
      /100%\s*aman/i,
      /data tidak pernah dikirim/i,
      /terenkripsi sepenuhnya/i,
      /tidak digunakan untuk pelatihan/i,
    ]) {
      expect(termsText).not.toMatch(forbidden);
    }
  });

  it('REV-19 & REV-16: AppShell removes global search completely and Quick Guide BookOpen button lives exclusively on Dashboard', () => {
    const seeded = {
      ...createInitialAppState('2026-12-07'),
      activeBusinessId: PUTRA_BUSINESS_ID,
    };
    const { unmount } = render(
      <MemoryRouter initialEntries={['/app']}>
        <AppProvider repository={new MemoryRepo(seeded)}>
          <Routes>
            <Route path="/app" element={<AppShell />}>
              <Route index element={<DashboardPage />} />
            </Route>
          </Routes>
        </AppProvider>
      </MemoryRouter>
    );

    expect(screen.queryByText(/Cari fitur atau bahan/i)).toBeNull();
    expect(screen.queryByPlaceholderText(/Cari fitur atau bahan/i)).toBeNull();
    expect(screen.getByTestId('btn-open-quick-guide')).toBeTruthy();
    expect(screen.getByTestId('btn-open-quick-guide').getAttribute('title')).toBe(
      'Panduan Penggunaan'
    );
    unmount();

    // Non-dashboard route inside AppShell must NOT render Quick Guide button
    render(
      <MemoryRouter initialEntries={['/app/lain']}>
        <AppProvider repository={new MemoryRepo(seeded)}>
          <Routes>
            <Route path="/app" element={<AppShell />}>
              <Route path="lain" element={<div>Halaman non-dashboard</div>} />
            </Route>
          </Routes>
        </AppProvider>
      </MemoryRouter>
    );
    expect(screen.queryByTestId('btn-open-quick-guide')).toBeNull();
  });

  it('REV-21: Tambah Modal Usaha & Ambil Uang untuk Keperluan Pribadi update net cashflow without mutating revenue or operating profit (BR09)', () => {
    const today = '2026-12-07';
    const initial = createInitialAppState(today);

    const before = calculateFinancialSummary({
      businessId: PUTRA_BUSINESS_ID,
      sales: initial.sales,
      purchases: initial.purchases,
      expenses: initial.expenses,
      cashAdjustments: initial.cashAdjustments,
      startDate: '2026-11-01',
      endDate: '2026-12-31',
    });

    // Tambah Modal Usaha Rp500.000
    const afterCapital = recordCashAdjustmentState(initial, {
      businessId: PUTRA_BUSINESS_ID,
      date: today,
      direction: 'in',
      amountRp: 500_000,
      reason: 'capital',
      note: 'Tambahan modal untuk membeli perlengkapan usaha',
    }).nextState;

    const mid = calculateFinancialSummary({
      businessId: PUTRA_BUSINESS_ID,
      sales: afterCapital.sales,
      purchases: afterCapital.purchases,
      expenses: afterCapital.expenses,
      cashAdjustments: afterCapital.cashAdjustments,
      startDate: '2026-11-01',
      endDate: '2026-12-31',
    });

    expect(mid.revenueRp).toBe(before.revenueRp);
    expect(mid.grossProfitRp).toBe(before.grossProfitRp);
    expect(mid.operatingExpensesRp).toBe(before.operatingExpensesRp);
    expect(mid.estimatedOperatingProfitRp).toBe(before.estimatedOperatingProfitRp);
    expect(mid.netCashflowRp).toBe(before.netCashflowRp + 500_000);

    // Ambil Uang untuk Keperluan Pribadi Rp100.000
    const afterDraw = recordCashAdjustmentState(afterCapital, {
      businessId: PUTRA_BUSINESS_ID,
      date: today,
      direction: 'out',
      amountRp: 100_000,
      reason: 'draw',
      note: 'Kebutuhan rumah tangga',
    }).nextState;

    const after = calculateFinancialSummary({
      businessId: PUTRA_BUSINESS_ID,
      sales: afterDraw.sales,
      purchases: afterDraw.purchases,
      expenses: afterDraw.expenses,
      cashAdjustments: afterDraw.cashAdjustments,
      startDate: '2026-11-01',
      endDate: '2026-12-31',
    });

    expect(after.revenueRp).toBe(before.revenueRp);
    expect(after.grossProfitRp).toBe(before.grossProfitRp);
    expect(after.operatingExpensesRp).toBe(before.operatingExpensesRp);
    expect(after.estimatedOperatingProfitRp).toBe(before.estimatedOperatingProfitRp);
    expect(after.netCashflowRp).toBe(before.netCashflowRp + 400_000);
  });

  it('REV-22: Chart helpers sanitize null/NaN/unsorted market series, compute padded Y-domain, and handle empty & single-point states safely across all 3 charts', () => {
    if (typeof globalThis.ResizeObserver === 'undefined') {
      globalThis.ResizeObserver = class ResizeObserver {
        observe() {}
        unobserve() {}
        disconnect() {}
      };
    }
    const dirtyObs = [
      {
        id: 'o2',
        provider: 'pihps_aggregator',
        commodityId: 'com_7',
        commodityLabel: 'Daging Ayam Ras Segar',
        regionKey: 'province:Banten',
        regionName: 'Banten',
        regionLevel: 'province',
        marketType: 'pasar_tradisional',
        unit: 'kg',
        priceRp: 39500,
        observedDate: '2026-12-05',
        fetchedAt: '2026-12-05T08:00:00Z',
        provenance: 'live',
        valid: true,
      },
      {
        id: 'o-bad',
        provider: 'pihps_aggregator',
        commodityId: 'com_7',
        commodityLabel: 'Daging Ayam Ras Segar',
        regionKey: 'province:Banten',
        regionName: 'Banten',
        regionLevel: 'province',
        marketType: 'pasar_tradisional',
        unit: 'kg',
        priceRp: Number.NaN,
        observedDate: '2026-12-03',
        fetchedAt: '2026-12-05T08:00:00Z',
        provenance: 'live',
        valid: true,
      },
      {
        id: 'o1',
        provider: 'pihps_aggregator',
        commodityId: 'com_7',
        commodityLabel: 'Daging Ayam Ras Segar',
        regionKey: 'province:Banten',
        regionName: 'Banten',
        regionLevel: 'province',
        marketType: 'pasar_tradisional',
        unit: 'kg',
        priceRp: 38000,
        observedDate: '2026-12-01',
        fetchedAt: '2026-12-05T08:00:00Z',
        provenance: 'live',
        valid: true,
      },
    ] as Observation[];

    const clean = sanitizeMarketHistorySeries(dirtyObs);
    expect(clean).toEqual([
      { observedDate: '2026-12-01', priceRp: 38000, unit: 'kg' },
      { observedDate: '2026-12-05', priceRp: 39500, unit: 'kg' },
    ]);

    const [lo, hi] = computeMarketYAxisDomain(clean);
    expect(lo).toBeGreaterThan(30000);
    expect(lo).toBeLessThan(38000);
    expect(hi).toBeGreaterThan(39500);

    expect(formatChartAxisRp(500)).toBe('Rp500');
    expect(formatChartAxisRp(38500)).toBe('38,5rb');
    expect(formatChartAxisRp(-80000)).toBe('-80rb');
    expect(formatChartAxisRp(1_500_000)).toBe('1,5jt');

    // Empty state on all 3 charts
    const { rerender } = render(<MarketHistoryChart data={[]} />);
    expect(screen.getByTestId('market-chart-empty')).toBeTruthy();

    // Single-point note renders cleanly
    rerender(<MarketHistoryChart data={[dirtyObs[0]!]} />);
    expect(screen.getByTestId('market-chart-single-point-note')).toBeTruthy();

    const { unmount: u1 } = render(<DashboardTrendChart data={[]} />);
    expect(screen.getByTestId('dashboard-chart-empty')).toBeTruthy();
    u1();

    const { unmount: u2 } = render(<SimulatorSensitivityChart data={[]} results={[]} />);
    expect(screen.getByTestId('simulator-chart-empty')).toBeTruthy();
    u2();

    const { unmount: u3 } = render(<PurchaseSummaryChart data={[]} />);
    expect(screen.getByTestId('purchase-chart-empty')).toBeTruthy();
    u3();
  });

  it('IngredientsPage Riwayat Pembelian tab shows period filters (today/7d/30d/custom), summary & chart, and keeps table hidden until Tampilkan Tabel is clicked', () => {
    if (typeof globalThis.ResizeObserver === 'undefined') {
      globalThis.ResizeObserver = class ResizeObserver {
        observe() {}
        unobserve() {}
        disconnect() {}
      };
    }
    const baseSeeded = {
      ...createInitialAppState('2026-12-07'),
      activeBusinessId: PUTRA_BUSINESS_ID,
    };
    const withPurchase1 = recordPurchaseState(baseSeeded, {
      businessId: PUTRA_BUSINESS_ID,
      ingredientId: 'ing-putra-ayam',
      quantity: 5,
      unit: 'kg',
      totalRp: 200_000,
      date: '2026-12-07',
      paymentMethod: 'qris',
      supplier: 'Pasar Ciputat',
    }).nextState;
    const seeded = recordPurchaseState(withPurchase1, {
      businessId: PUTRA_BUSINESS_ID,
      ingredientId: 'ing-putra-mi',
      quantity: 3,
      unit: 'kg',
      totalRp: 45_000,
      date: '2026-12-06',
      paymentMethod: 'cash',
      supplier: 'Pabrik Mi',
    }).nextState;
    render(
      <MemoryRouter initialEntries={['/app/bahan']}>
        <AppProvider repository={new MemoryRepo(seeded)}>
          <IngredientsPage />
        </AppProvider>
      </MemoryRouter>
    );

    // Click Riwayat Pembelian pill next to Catat Manual
    fireEvent.click(screen.getByTestId('tab-purchase-history'));
    expect(screen.getByTestId('purchase-history-section')).toBeTruthy();
    expect(screen.getByTestId('purchase-period-today')).toBeTruthy();
    expect(screen.getByTestId('purchase-period-7d')).toBeTruthy();
    expect(screen.getByTestId('purchase-period-30d')).toBeTruthy();
    expect(screen.getByTestId('purchase-period-custom')).toBeTruthy();

    // Table MUST be hidden by default until user clicks "Tampilkan Tabel"
    expect(screen.queryByTestId('purchase-history-table')).toBeNull();
    fireEvent.click(screen.getByTestId('btn-toggle-purchase-table'));
    const tableEl = screen.getByTestId('purchase-history-table');
    expect(tableEl).toBeTruthy();
    expect(tableEl.textContent).toContain('QRIS');
    expect(tableEl.textContent).toContain('Pasar Ciputat');

    // Clicking again hides the table cleanly
    fireEvent.click(screen.getByTestId('btn-toggle-purchase-table'));
    expect(screen.queryByTestId('purchase-history-table')).toBeNull();
  });

  it('RiskRadarPage shows compact alert cards by default, expands inline on Detail, renders inline collapsible AI explanation inside the card, and shows toast + Sudah dijelaskan AI badge', async () => {
    const seeded = {
      ...createInitialAppState('2026-12-07'),
      activeBusinessId: PUTRA_BUSINESS_ID,
    };

    const fetchSpy = vi.spyOn(globalThis, 'fetch').mockImplementation(async (input) => {
      const url = typeof input === 'string' ? input : input instanceof URL ? input.toString() : input.url;
      if (url.includes('/api/ai/analyze')) {
        return new Response(
          JSON.stringify({
            mode: 'ai_live',
            summary: 'Kenaikan daging ayam ras +20% menaikkan HPP Mi Ayam Komplit menjadi Rp6.900.',
            priority: 'high',
            findings: [
              {
                title: 'Kenaikan HPP',
                reason: 'Biaya daging ayam naik Rp400 per porsi.',
                metricIds: [],
              },
            ],
            actions: [
              {
                type: 'open_scenario',
                label: 'Uji Skema Harga',
                reason: 'Bandingkan penyesuaian harga jual Rp1.000 di Simulasi Bisnis.',
                priority: 'high',
              },
            ],
            assumptions: ['Volume jual 60 porsi/hari tetap stabil.'],
            limitations: ['Harga pasar adalah proyeksi sampai harga pemasok dikonfirmasi.'],
            cacheHit: false,
            latencyMs: 900,
            generatedAt: '2026-12-07T08:30:00Z',
          }),
          { status: 200, headers: { 'Content-Type': 'application/json' } }
        );
      }
      return new Response(JSON.stringify({}), {
        status: 404,
        headers: { 'Content-Type': 'application/json' },
      });
    });

    try {
      render(
        <MemoryRouter initialEntries={['/app/risiko']}>
          <AppProvider repository={new MemoryRepo(seeded)}>
            <Routes>
              <Route path="/app" element={<AppShell />}>
                <Route path="risiko" element={<RiskRadarPage />} />
              </Route>
            </Routes>
          </AppProvider>
        </MemoryRouter>
      );

      // 0. Interactive coverage strip starts compact and reveals plain-language explanation + ingredient list on pill click
      expect(screen.queryByTestId('coverage-detail-panel')).toBeNull();
      fireEvent.click(screen.getByTestId('coverage-pill-direct'));
      expect(screen.getByTestId('coverage-detail-panel').textContent).toContain('Pantau Harga Pasar');
      expect(screen.getByTestId('coverage-detail-panel').textContent).toContain('Daging ayam ras');
      fireEvent.click(screen.getByTestId('coverage-pill-manual'));
      expect(screen.getByTestId('coverage-detail-panel').textContent).toContain('Catat Manual');
      expect(screen.getByTestId('coverage-detail-panel').textContent).toContain('Mi basah');
      fireEvent.click(screen.getByTestId('btn-toggle-coverage-info'));
      expect(screen.queryByTestId('coverage-detail-panel')).toBeNull();

      // Trigger +20% demo shock to create a Risk Radar alert
      fireEvent.click(screen.getByTestId('radar-simulate-shock-btn'));

      const card = screen.getAllByTestId(/^risk-alert-card-/)[0]!;
      const alertId = card.getAttribute('data-testid')!.replace('risk-alert-card-', '');

      // 1. Alert card MUST start compact (detail panel hidden by default)
      expect(screen.queryByTestId(`alert-detail-panel-${alertId}`)).toBeNull();
      expect(screen.queryByTestId('risk-impact-prod-putra-mi-ayam')).toBeNull();

      // 2. Clicking Detail expands inside the same card; clicking Tutup Detail collapses it
      fireEvent.click(screen.getByTestId(`btn-toggle-alert-detail-${alertId}`));
      expect(within(card).getByTestId(`alert-detail-panel-${alertId}`)).toBeTruthy();
      expect(within(card).getByTestId('risk-impact-prod-putra-mi-ayam')).toBeTruthy();

      fireEvent.click(screen.getByTestId(`btn-toggle-alert-detail-${alertId}`));
      expect(screen.queryByTestId(`alert-detail-panel-${alertId}`)).toBeNull();

      // 3. Clicking "Jelaskan Risiko Ini" expands the card and renders AI inline inside THIS card
      fireEvent.click(screen.getByTestId(`btn-explain-risk-${alertId}`));

      await waitFor(() => {
        expect(within(card).getByTestId(`alert-ai-explained-notice-${alertId}`)).toBeTruthy();
      });

      // Badge on card + toast notification confirm risk has been explained
      expect(within(card).getByTestId(`badge-ai-explained-${alertId}`).textContent).toContain(
        'Sudah dijelaskan AI'
      );
      expect(screen.getByTestId('app-toast-stack').textContent).toContain(
        'telah dijelaskan oleh AI'
      );

      // AI result renders INSIDE the alert card (not above alert list) AND starts with collapsed AI details
      const aiSection = within(card).getByTestId(`alert-ai-section-${alertId}`);
      expect(within(aiSection).getByTestId('ai-result-card').textContent).toContain(
        'Kenaikan daging ayam ras +20%'
      );
      expect(within(aiSection).queryByTestId('ai-result-details')).toBeNull();

      // Clicking "Detail Analisis" inside the AI card expands findings, actions, assumptions
      fireEvent.click(within(aiSection).getByTestId('ai-toggle-detail-btn'));
      const aiDetails = within(aiSection).getByTestId('ai-result-details');
      expect(aiDetails.textContent).toContain('Hasil Analisis');
      expect(aiDetails.textContent).toContain('Rekomendasi Tindakan');
      expect(aiDetails.textContent).toContain('Asumsi');

      // Clicking again collapses AI details cleanly
      fireEvent.click(within(aiSection).getByTestId('ai-toggle-detail-btn'));
      expect(within(aiSection).queryByTestId('ai-result-details')).toBeNull();
    } finally {
      fetchSpy.mockRestore();
    }
  });
});
