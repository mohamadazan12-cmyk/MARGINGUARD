import { expect, test } from '@playwright/test';

const PALETTES = [
  'ink-cobalt',
  'graphite',
  'midnight',
  'sandstone',
  'burgundy',
  'terracotta',
  'slate',
  'plum',
  'copper',
  'monochrome',
] as const;

function parseRgb(cssColor: string): [number, number, number] {
  const match = cssColor.match(/rgba?\((\d+),\s*(\d+),\s*(\d+)/i);
  if (!match) return [0, 0, 0];
  return [Number(match[1]), Number(match[2]), Number(match[3])];
}

function relativeLuminance([r, g, b]: [number, number, number]): number {
  const toLinear = (c: number) => {
    const s = c / 255;
    return s <= 0.03928 ? s / 12.92 : Math.pow((s + 0.055) / 1.055, 2.4);
  };
  return 0.2126 * toLinear(r) + 0.7152 * toLinear(g) + 0.0722 * toLinear(b);
}

function contrastRatio(rgb1: [number, number, number], rgb2: [number, number, number]): number {
  const l1 = relativeLuminance(rgb1);
  const l2 = relativeLuminance(rgb2);
  const lighter = Math.max(l1, l2);
  const darker = Math.min(l1, l2);
  return (lighter + 0.05) / (darker + 0.05);
}

async function mockExternalApis(page: import('@playwright/test').Page) {
  await page.route('**/api/health*', async (route) => {
    await route.fulfill({
      status: 200,
      contentType: 'application/json',
      body: JSON.stringify({
        ok: true,
        appVersion: '2.0.0',
        market: {
          provider: 'pihps_aggregator',
          endpoints: { catalog: 'ok', latest: 'ok', history: 'ok' },
        },
      }),
    });
  });

  await page.route('**/api/ai/health*', async (route) => {
    await route.fulfill({
      status: 200,
      contentType: 'application/json',
      body: JSON.stringify({
        enabled: true,
        configured: true,
        status: 'available',
        providerReachable: true,
        lastVerifiedAt: '2026-12-06T00:00:00Z',
        message: 'Koneksi MarginGuard AI siap digunakan.',
      }),
    });
  });

  await page.route('**/api/ai/analyze*', async (route) => {
    const reqBody = route.request().postDataJSON() as {
      question?: string;
      context?: { metrics?: Array<{ id: string }> };
    };
    const firstMetricId = reqBody?.context?.metrics?.[0]?.id;
    await route.fulfill({
      status: 200,
      contentType: 'application/json',
      body: JSON.stringify({
        mode: 'ai_live',
        latencyMs: 900,
        priority: 'high',
        summary: `Analisis terverifikasi untuk "${reqBody?.question ?? 'skenario'}" berdasarkan angka mesin profil aktif.`,
        findings: firstMetricId
          ? [
              {
                title: 'Dampak Kenaikan Bahan',
                severity: 'warning',
                metricIds: [firstMetricId],
                reason: 'Angka bersumber langsung dari mesin HPP dan simulator.',
              },
            ]
          : [],
        actions: [
          {
            type: 'open_scenario',
            label: 'Evaluasi Harga Jual',
            reason: 'Pertahankan margin tanpa kehilangan volume berlebih.',
            priority: 'high',
          },
        ],
        assumptions: ['Asumsi volume harian mengikuti kondisi awal terkunci.'],
        limitations: ['Bukan prediksi permintaan pasar nyata.'],
        suggestedQuestions: ['Berapa minimal penjualan jika harga naik Rp1.000?'],
        generatedAt: '2026-12-06T00:00:00Z',
      }),
    });
  });

  await page.route('**/api/market/catalog*', async (route) => {
    await route.fulfill({
      status: 200,
      contentType: 'application/json',
      body: JSON.stringify({
        data: [
          {
            provider: 'pihps_aggregator',
            externalId: 'com_7',
            label: 'Daging Ayam Ras Segar',
            category: 'Daging Ayam',
            referenceUnit: 'kg',
          },
          {
            provider: 'pihps_aggregator',
            externalId: 'com_21',
            label: 'Gula Pasir Lokal',
            category: 'Gula Pasir',
            referenceUnit: 'kg',
          },
        ],
        meta: { status: 'live_fresh', source: 'PIHPS Bank Indonesia' },
      }),
    });
  });

  await page.route('**/api/market/regions*', async (route) => {
    await route.fulfill({
      status: 200,
      contentType: 'application/json',
      body: JSON.stringify({
        data: [{ key: 'province:Banten', level: 'province', name: 'Banten', parentProvince: null }],
        meta: { status: 'live_fresh', source: 'PIHPS Bank Indonesia' },
      }),
    });
  });

  await page.route('**/api/market/history*', async (route) => {
    await route.fulfill({
      status: 200,
      contentType: 'application/json',
      body: JSON.stringify({
        data: [
          {
            provider: 'pihps_aggregator',
            commodityId: 'com_7',
            commodityLabel: 'Daging Ayam Ras Segar',
            regionKey: 'province:Banten',
            regionName: 'Banten',
            regionLevel: 'province',
            marketType: 'pasar_tradisional',
            observedDate: '2026-12-01',
            priceRp: 38000,
            unit: 'kg',
            provenance: 'live',
            valid: true,
            fetchedAt: '2026-12-05T08:00:00Z',
          },
          {
            provider: 'pihps_aggregator',
            commodityId: 'com_7',
            commodityLabel: 'Daging Ayam Ras Segar',
            regionKey: 'province:Banten',
            regionName: 'Banten',
            regionLevel: 'province',
            marketType: 'pasar_tradisional',
            observedDate: '2026-12-05',
            priceRp: 40000,
            unit: 'kg',
            provenance: 'live',
            valid: true,
            fetchedAt: '2026-12-05T08:00:00Z',
          },
        ],
        meta: {
          status: 'live_fresh',
          source: 'PIHPS Bank Indonesia',
          marketType: 'pasar_tradisional',
          fetchedAt: '2026-12-05T08:00:00Z',
          observedAt: '2026-12-05',
        },
      }),
    });
  });
}

test.describe('MarginGuard — Phase 2 Appearance, Responsive & Competition Flow', () => {
  test.beforeEach(async ({ page }) => {
    await mockExternalApis(page);
  });

  test('P2-01: Default theme is Light + Ink & Cobalt (#F5F5F3 / #2453D4) with zero flash on reload', async ({
    page,
  }) => {
    await page.goto('/');

    const initialAttrs = await page.evaluate(() => ({
      theme: document.documentElement.dataset.theme,
      palette: document.documentElement.dataset.palette,
      bg: getComputedStyle(document.documentElement).getPropertyValue('--background').trim(),
      primary: getComputedStyle(document.documentElement).getPropertyValue('--primary').trim(),
    }));
    expect(initialAttrs.theme).toBe('light');
    expect(initialAttrs.palette).toBe('ink-cobalt');
    expect(initialAttrs.bg.toLowerCase()).toBe('#f5f5f3');
    expect(initialAttrs.primary.toLowerCase()).toBe('#2453d4');

    // Enter Putra demo -> go to Settings -> switch to Dark + Burgundy -> reload & verify zero flash
    await page.getByTestId('cta-demo-putra').click();
    await page.waitForURL('**/app');
    await page.goto('/app/pengaturan');
    await expect(page.getByTestId('appearance-settings')).toBeVisible();

    await page.getByTestId('theme-mode-dark').click();
    await page.getByTestId('palette-card-burgundy').click();

    // Capture first-paint attributes via addInitScript on reload
    await page.addInitScript(() => {
      window.addEventListener('DOMContentLoaded', () => {
        (window as unknown as { __firstPaintTheme?: string }).__firstPaintTheme =
          `${document.documentElement.dataset.theme}:${document.documentElement.dataset.palette}`;
      });
    });

    await page.reload({ waitUntil: 'domcontentloaded' });
    const afterReload = await page.evaluate(() => ({
      firstPaint: (window as unknown as { __firstPaintTheme?: string }).__firstPaintTheme,
      currentTheme: document.documentElement.dataset.theme,
      currentPalette: document.documentElement.dataset.palette,
    }));

    expect(afterReload.firstPaint).toBe('dark:burgundy');
    expect(afterReload.currentTheme).toBe('dark');
    expect(afterReload.currentPalette).toBe('burgundy');
  });

  test('P2-02: All 20 combinations (10 palettes x Light/Dark) meet WCAG AA contrast, trigger 0 API calls, and preserve business data', async ({
    page,
  }) => {
    await page.goto('/');
    await page.getByTestId('cta-demo-putra').click();
    await page.waitForURL('**/app');
    await page.goto('/app/pengaturan');
    await expect(page.getByTestId('appearance-settings')).toBeVisible();

    const businessStateBefore = await page.evaluate(() =>
      localStorage.getItem('marginguard:v2:state')
    );

    let apiCallsDuringThemeSwitch = 0;
    page.on('request', (req) => {
      if (req.url().includes('/api/')) apiCallsDuringThemeSwitch++;
    });

    for (const mode of ['light', 'dark'] as const) {
      await page.getByTestId(`theme-mode-${mode}`).click();
      for (const palette of PALETTES) {
        await page.getByTestId(`palette-card-${palette}`).click();

        const check = await page.evaluate(() => {
          const probe = document.createElement('div');
          probe.style.cssText =
            'position:fixed;left:-9999px;background:var(--surface);color:var(--foreground);';
          const btnProbe = document.createElement('div');
          btnProbe.style.cssText =
            'position:fixed;left:-9999px;background:var(--primary);color:var(--primary-foreground);';
          const mutedProbe = document.createElement('div');
          mutedProbe.style.cssText =
            'position:fixed;left:-9999px;background:var(--surface);color:var(--foreground-muted);';
          document.body.append(probe, btnProbe, mutedProbe);

          const res = {
            theme: document.documentElement.dataset.theme,
            palette: document.documentElement.dataset.palette,
            surfaceBg: getComputedStyle(probe).backgroundColor,
            surfaceFg: getComputedStyle(probe).color,
            mutedFg: getComputedStyle(mutedProbe).color,
            primaryBg: getComputedStyle(btnProbe).backgroundColor,
            primaryFg: getComputedStyle(btnProbe).color,
          };
          probe.remove();
          btnProbe.remove();
          mutedProbe.remove();
          return res;
        });

        expect(check.theme).toBe(mode);
        expect(check.palette).toBe(palette);

        const bodyContrast = contrastRatio(parseRgb(check.surfaceBg), parseRgb(check.surfaceFg));
        const mutedContrast = contrastRatio(parseRgb(check.surfaceBg), parseRgb(check.mutedFg));
        const primaryContrast = contrastRatio(parseRgb(check.primaryBg), parseRgb(check.primaryFg));

        expect(
          bodyContrast,
          `${palette}/${mode} body text contrast (${bodyContrast.toFixed(2)})`
        ).toBeGreaterThanOrEqual(7.0);
        expect(
          mutedContrast,
          `${palette}/${mode} muted text contrast (${mutedContrast.toFixed(2)})`
        ).toBeGreaterThanOrEqual(4.5);
        expect(
          primaryContrast,
          `${palette}/${mode} primary button contrast (${primaryContrast.toFixed(2)})`
        ).toBeGreaterThanOrEqual(4.5);
      }
    }

    expect(apiCallsDuringThemeSwitch).toBe(0);

    // Reset to default button restores Light + Ink & Cobalt
    await page.getByTestId('btn-reset-appearance').click();
    const afterReset = await page.evaluate(() => ({
      theme: document.documentElement.dataset.theme,
      palette: document.documentElement.dataset.palette,
      stateAfter: localStorage.getItem('marginguard:v2:state'),
    }));
    expect(afterReset.theme).toBe('light');
    expect(afterReset.palette).toBe('ink-cobalt');
    expect(afterReset.stateAfter).toBe(businessStateBefore);
  });

  test('P2-03: System Mode follows OS light & dark preference dynamically and persists on reload', async ({
    page,
  }) => {
    await page.emulateMedia({ colorScheme: 'dark' });
    await page.goto('/');
    await page.getByTestId('cta-demo-putra').click();
    await page.waitForURL('**/app');
    await page.goto('/app/pengaturan');

    await page.getByTestId('theme-mode-system').click();
    await expect.poll(() => page.evaluate(() => document.documentElement.dataset.theme)).toBe('dark');

    await page.emulateMedia({ colorScheme: 'light' });
    await expect.poll(() => page.evaluate(() => document.documentElement.dataset.theme)).toBe('light');

    await page.emulateMedia({ colorScheme: 'dark' });
    await page.reload();
    await expect.poll(() => page.evaluate(() => document.documentElement.dataset.theme)).toBe('dark');
  });

  test('P2-04: 6 viewports have 0 horizontal overflow, collapsible sidebar works, and toast never covers header actions', async ({
    page,
    browserName,
  }, testInfo) => {
    test.skip(testInfo.project.name === 'mobile-chromium', '6-viewport matrix runs once on desktop project');
    test.setTimeout(90_000);
    void browserName;

    const consoleErrors: string[] = [];
    page.on('console', (m) => {
      if (m.type() === 'error') consoleErrors.push(m.text());
    });
    page.on('pageerror', (err) => consoleErrors.push(err.message));

    await page.goto('/');
    await page.getByTestId('cta-demo-putra').click();
    await page.waitForURL('**/app');

    // Check desktop collapsible sidebar
    const sidebar = page.locator('aside[aria-label="Navigasi utama"]');
    await expect(sidebar).toHaveAttribute('data-collapsed', 'false');
    await page.getByTestId('btn-toggle-sidebar').click();
    await expect(sidebar).toHaveAttribute('data-collapsed', 'true');
    await page.getByTestId('btn-toggle-sidebar').click();
    await expect(sidebar).toHaveAttribute('data-collapsed', 'false');

    // Trigger toast (via Business Profile save) and verify bottom-right toast does not overlap top header area
    await page.goto('/app/profil-usaha');
    await page.getByRole('button', { name: 'Simpan Pengaturan Profil' }).click();
    const toast = page.getByTestId('app-toast').first();
    await expect(toast).toBeVisible();
    const toastBox = await toast.boundingBox();
    expect(toastBox).not.toBeNull();
    // Toast must reside in bottom half of 900px viewport (never top-right over header actions)
    expect(toastBox!.y).toBeGreaterThan(500);

    // 6-viewport responsive matrix across core routes
    const viewports = [
      { width: 1920, height: 1080 },
      { width: 1440, height: 900 },
      { width: 1280, height: 720 },
      { width: 768, height: 1024 },
      { width: 390, height: 844 },
      { width: 360, height: 800 },
    ];
    const routes = [
      '/app',
      '/app/bahan',
      '/app/produk',
      '/app/risiko',
      '/app/simulasi',
      '/app/asisten',
      '/app/profil-usaha',
      '/app/pengaturan',
    ];

    for (const vp of viewports) {
      await page.setViewportSize(vp);
      for (const route of routes) {
        await page.goto(route);
        await page.waitForSelector('h1');
        const overflow = await page.evaluate(
          () => document.documentElement.scrollWidth > document.documentElement.clientWidth
        );
        expect(overflow, `Overflow detected on ${route} at ${vp.width}x${vp.height}`).toBe(false);
      }
    }

    expect(consoleErrors).toEqual([]);
  });

  test('P2-05: Entrance animation respects prefers-reduced-motion and filter switch causes 0 CLS', async ({
    page,
  }) => {
    await page.emulateMedia({ reducedMotion: 'reduce' });
    await page.goto('/');
    await page.getByTestId('cta-demo-putra').click();
    await page.waitForURL('**/app');
    await page.waitForSelector('[data-testid="kpi-revenue"]');

    const animName = await page.evaluate(() => {
      const el = document.querySelector('.mg-stagger-1');
      return el ? getComputedStyle(el).animationName : 'none';
    });
    expect(animName).toBe('none');

    // Measure CLS while switching period filter buttons
    await page.evaluate(() => {
      (window as unknown as { __filterCls: number }).__filterCls = 0;
      new PerformanceObserver((list) => {
        for (const entry of list.getEntries()) {
          const ls = entry as PerformanceEntry & { hadRecentInput?: boolean; value?: number };
          if (!ls.hadRecentInput) {
            (window as unknown as { __filterCls: number }).__filterCls += ls.value ?? 0;
          }
        }
      }).observe({ type: 'layout-shift', buffered: false });
    });

    await page.getByRole('button', { name: '30 Hari' }).click();
    await page.getByRole('button', { name: 'Bulan ini' }).click();
    await page.getByRole('button', { name: '7 Hari' }).click();
    await page.waitForTimeout(200);

    const filterCls = await page.evaluate(
      () => (window as unknown as { __filterCls: number }).__filterCls
    );
    expect(filterCls).toBeLessThanOrEqual(0.01);
  });

  test('P2-06: Competition Demo Flow — Mi Ayam Putra 11-step integrated journey works end-to-end', async ({
    page,
  }) => {
    // 1-2. Putra opens Dashboard & sees business condition
    await page.goto('/');
    await page.getByTestId('cta-demo-putra').click();
    await page.waitForURL('**/app');
    await expect(page.getByTestId('kpi-revenue')).toBeVisible();
    await expect(page.getByTestId('kpi-operating-profit')).toBeVisible();

    // 3-4. Putra opens Bahan & Harga Pangan and triggers Ayam +20% demo shock
    await page.goto('/app/bahan');
    await expect(page.getByRole('heading', { name: 'Daging ayam ras' })).toBeVisible();
    await page.goto('/app/pasar');
    await page.getByTestId('market-simulate-shock-btn').click();
    await page.waitForURL('**/app/risiko');

    // 5-7. Profit Risk Radar starts compact; expand Detail to inspect impacted product, projected HPP increase, and profit drop
    await page.locator('[data-testid^="btn-toggle-alert-detail-"]').first().click();
    const impactCard = page.locator('[data-testid^="risk-impact-"]').first();
    await expect(impactCard).toBeVisible();
    await expect(impactCard).toContainText('Mi Ayam Komplit');

    // 8-9. Putra opens Decision Simulator directly from Risk Radar and compares options
    await page.locator('[data-testid^="btn-risk-simulate-"]').first().click();
    await page.waitForURL('**/app/simulasi*');
    await page.getByTestId('btn-lock-baseline').click();
    await expect(page.getByTestId('baseline-operating-profit')).toBeVisible();
    await expect(page.getByTestId('scenario-result-0')).toBeVisible();

    // 10-11. Putra requests MarginGuard AI comparison explanation grounded in real numbers
    await page.getByTestId('btn-ai-compare-scenario').click();
    await expect(page.getByTestId('ai-result-card')).toBeVisible();
    await expect(page.getByTestId('ai-mode-badge')).toContainText('Analisis MarginGuard AI');
  });
});
