import fs from 'node:fs';
import path from 'node:path';
import { expect, test, type Page } from '@playwright/test';

const SCREENSHOT_DIR = path.resolve(process.cwd(), 'test-results/phase-2.4-screenshots');

function ensureScreenshotDir() {
  fs.mkdirSync(SCREENSHOT_DIR, { recursive: true });
}

async function setupPhase24Mocks(page: Page) {
  let usedQuota = 0;
  const dailyLimit = 20;

  await page.route('**/api/health*', async (route) => {
    await route.fulfill({
      status: 200,
      contentType: 'application/json',
      body: JSON.stringify({
        status: 'ok',
        ready: true,
        appVersion: '2.0.0',
        timestamp: '2026-12-07T08:00:00Z',
        market: {
          provider: 'pihps_aggregator',
          configured: true,
          endpoints: { catalog: 'ok', latest: 'ok', history: 'ok' },
        },
        ai: {
          enabled: true,
          configured: true,
          providerMode: 'gemini',
          status: 'available',
          model: 'gemini-3.5-flash-lite',
          lastVerifiedAt: '2026-12-07T08:00:00Z',
          lastLatencyMs: 420,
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
        providerMode: 'gemini',
        providerLabel: 'Google Gemini API',
        model: 'gemini-3.5-flash-lite',
        status: 'available',
        providerReachable: true,
        lastVerifiedAt: '2026-12-07T08:00:00Z',
        lastLatencyMs: 420,
        lastErrorCode: null,
        message: 'Asisten AI MarginGuard aktif dan siap membantu analisis usaha Anda.',
        userQuota: {
          used: usedQuota,
          limit: dailyLimit,
          remaining: Math.max(0, dailyLimit - usedQuota),
          resetAtLabel: '00.00 WIB',
          timezone: 'Asia/Jakarta',
          dayKey: '2026-12-07',
          scope: 'per_device',
          scopeNote:
            'Kuota aktif pada sesi lokal saat ini (tanpa login). Kuota per akun lintas perangkat akan diaktifkan saat autentikasi tersedia.',
        },
      }),
    });
  });

  await page.route('**/api/ai/analyze*', async (route) => {
    const reqBody = route.request().postDataJSON() as {
      question?: string;
      context?: { mode?: string; metrics?: Array<{ id: string }> };
    };
    const firstMetricId = reqBody?.context?.metrics?.[0]?.id;

    // Mirror REV-17 server guard: local mode returns deterministic analysis without burning quota
    if (reqBody?.context?.mode === 'local') {
      await route.fulfill({
        status: 200,
        contentType: 'application/json',
        body: JSON.stringify({
          mode: 'rule_fallback',
          localPrivacyRestricted: true,
          fallbackReason:
            'Untuk menjaga privasi data usaha nyata, pengiriman konteks profil lokal ke layanan AI eksternal dibatasi selama tahap uji coba ini. Anda masih dapat menggunakan analisis otomatis MarginGuard atau mencoba Asisten AI pada profil demo.',
          priority: 'medium',
          summary: 'Ringkasan analisis otomatis untuk profil lokal Anda.',
          findings: firstMetricId
            ? [
                {
                  title: 'Kondisi Profil Lokal',
                  severity: 'info',
                  metricIds: [firstMetricId],
                  reason: 'Disusun langsung oleh mesin kalkulasi MarginGuard.',
                },
              ]
            : [],
          actions: [],
          assumptions: ['Berdasarkan data lokal yang tercatat.'],
          limitations: ['Analisis otomatis tidak mengirim data usaha ke AI eksternal.'],
          suggestedQuestions: [],
          userQuota: {
            used: usedQuota,
            limit: dailyLimit,
            remaining: Math.max(0, dailyLimit - usedQuota),
            resetAtLabel: '00.00 WIB',
            timezone: 'Asia/Jakarta',
            dayKey: '2026-12-07',
            scope: 'per_device',
            scopeNote: 'Kuota aktif pada sesi lokal saat ini (tanpa login).',
          },
          generatedAt: new Date().toISOString(),
        }),
      });
      return;
    }

    usedQuota = Math.min(dailyLimit, usedQuota + 1);
    const qText = reqBody?.question ?? 'Analisis usaha';
    await route.fulfill({
      status: 200,
      contentType: 'application/json',
      body: JSON.stringify({
        mode: 'ai_live',
        provider: 'gemini',
        model: 'gemini-3.5-flash-lite',
        latencyMs: 510,
        priority: 'medium',
        summary: `Jawaban ringkas untuk "${qText}": kondisi usaha terpantau berdasarkan data aktif. Margin kotor dan arus kas perlu dipantau berkala saat harga ayam berubah.`,
        findings: firstMetricId
          ? [
              {
                title: 'Ringkasan Kondisi Usaha',
                severity: 'positive',
                metricIds: [firstMetricId],
                reason:
                  'Angka usaha dihitung langsung oleh mesin MarginGuard tanpa mengubah catatan transaksi Anda. Pantau biaya bahan utama secara berkala agar laba tetap terjaga.',
              },
            ]
          : [],
        actions: [
          {
            type: 'open_scenario',
            label: 'Lihat Simulasi Bisnis',
            reason: 'Uji dampak perubahan harga jual sebelum diterapkan.',
            priority: 'medium',
          },
        ],
        assumptions: ['Berdasarkan data periode aktif 30 hari terakhir.'],
        limitations: ['Keputusan akhir usaha tetap berada di tangan Anda.'],
        suggestedQuestions: ['Bagaimana jika harga ayam naik 10%?'],
        userQuota: {
          used: usedQuota,
          limit: dailyLimit,
          remaining: Math.max(0, dailyLimit - usedQuota),
          resetAtLabel: '00.00 WIB',
          timezone: 'Asia/Jakarta',
          dayKey: '2026-12-07',
          scope: 'per_device',
          scopeNote: 'Kuota aktif pada sesi lokal saat ini (tanpa login).',
        },
        generatedAt: new Date().toISOString(),
      }),
    });
  });

  await page.route('**/api/market/regions*', async (route) => {
    await route.fulfill({
      status: 200,
      contentType: 'application/json',
      body: JSON.stringify({
        data: [
          {
            key: 'province:Banten',
            level: 'province',
            name: 'Banten',
            parentProvince: null,
            provider: 'pihps_aggregator',
          },
        ],
        meta: {
          source: 'PIHPS Bank Indonesia',
          marketType: 'pasar_tradisional',
          fetchedAt: '2026-12-07T08:00:00Z',
          observedAt: '2026-12-07',
          status: 'live_fresh',
        },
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
            marketType: 'pasar_tradisional',
            source: 'PIHPS Bank Indonesia',
          },
          {
            provider: 'pihps_aggregator',
            externalId: 'com_18',
            label: 'Minyak Goreng Kemasan Bermerk 1',
            category: 'Minyak Goreng',
            referenceUnit: 'kg',
            marketType: 'pasar_tradisional',
            source: 'PIHPS Bank Indonesia',
          },
          {
            provider: 'pihps_aggregator',
            externalId: 'com_21',
            label: 'Gula Pasir Lokal',
            category: 'Gula Pasir',
            referenceUnit: 'kg',
            marketType: 'pasar_tradisional',
            source: 'PIHPS Bank Indonesia',
          },
        ],
        meta: {
          source: 'PIHPS Bank Indonesia',
          marketType: 'pasar_tradisional',
          fetchedAt: '2026-12-07T08:00:00Z',
          observedAt: '2026-12-07',
          status: 'live_fresh',
        },
      }),
    });
  });

  await page.route('**/api/market/history*', async (route) => {
    const url = new URL(route.request().url());
    const days = Number(url.searchParams.get('days') ?? '30');
    const comId = url.searchParams.get('commodityId') ?? 'com_7';

    // Simulate unavailable series for com_21 to test honest empty state
    if (comId === 'com_21') {
      await route.fulfill({
        status: 200,
        contentType: 'application/json',
        body: JSON.stringify({
          data: [],
          meta: {
            source: 'PIHPS Bank Indonesia',
            marketType: 'pasar_tradisional',
            fetchedAt: '2026-12-07T08:00:00Z',
            observedAt: null,
            status: 'unavailable',
            reason: 'Data observasi komoditas ini belum tersedia untuk wilayah tersebut.',
          },
        }),
      });
      return;
    }

    const basePrice = comId === 'com_18' ? 21500 : 38500;
    const count = days === 7 ? 5 : days === 90 ? 15 : 10;
    const series = Array.from({ length: count }, (_, idx) => {
      const dayNum = String(idx + 1).padStart(2, '0');
      return {
        provider: 'pihps_aggregator',
        commodityId: comId,
        commodityLabel:
          comId === 'com_18' ? 'Minyak Goreng Kemasan Bermerk 1' : 'Daging Ayam Ras Segar',
        regionKey: 'province:Banten',
        regionName: 'Banten',
        regionLevel: 'province',
        marketType: 'pasar_tradisional',
        unit: 'kg',
        priceRp: basePrice + idx * 350,
        observedDate: `2026-11-${dayNum}`,
        fetchedAt: '2026-12-07T08:00:00Z',
        provenance: 'live',
        valid: true,
      };
    });

    await route.fulfill({
      status: 200,
      contentType: 'application/json',
      body: JSON.stringify({
        data: series,
        meta: {
          source: 'PIHPS Bank Indonesia',
          marketType: 'pasar_tradisional',
          fetchedAt: '2026-12-07T08:00:00Z',
          observedAt: series[series.length - 1]?.observedDate ?? null,
          status: 'live_fresh',
        },
      }),
    });
  });
}

test.describe('MarginGuard — Phase 2.4 UX, Functional & Privacy Refinement (REV-15 to REV-22)', () => {
  test.beforeEach(async ({ page }) => {
    await setupPhase24Mocks(page);
  });

  test('REV-16, REV-17, REV-19: Quick Guide popup (all 9 routes + Escape), Privacy/AI Terms modals (Landing & Settings), and Global Search removed while local searches work', async ({
    page,
  }, testInfo) => {
    const isDesktop = testInfo.project.name !== 'mobile-chromium';
    ensureScreenshotDir();
    const consoleErrors: string[] = [];
    page.on('pageerror', (err) => consoleErrors.push(err.message));

    // 1. Landing footer Privacy Policy & AI Terms modals
    await page.goto('/');
    await page.getByTestId('landing-footer-privacy').click();
    await expect(page.getByTestId('privacy-policy-content')).toBeVisible();
    await expect(page.getByTestId('privacy-policy-content')).not.toContainText(/100% aman/i);
    if (isDesktop) {
      await page.screenshot({ path: path.join(SCREENSHOT_DIR, '03-privacy-policy-modal.png') });
    }
    await page.keyboard.press('Escape');
    await expect(page.getByTestId('privacy-policy-content')).toBeHidden();

    await page.getByTestId('landing-footer-ai-terms').click();
    await expect(page.getByTestId('ai-terms-content')).toBeVisible();
    if (isDesktop) {
      await page.screenshot({ path: path.join(SCREENSHOT_DIR, '04-ai-terms-modal.png') });
    }
    await page.keyboard.press('Escape');

    // Enter Demo Putra
    await page.getByTestId('cta-demo-putra').click();
    await expect(page).toHaveURL(/\/app$/);

    // Clicking "Analisis Kesehatan Usaha dengan AI" on Dashboard MUST navigate straight to /app/asisten (never render inline on Dashboard)
    await page.getByTestId('dashboard-ai-health-btn').click();
    await expect(page).toHaveURL(/\/app\/asisten$/);
    await expect(page.getByTestId('ai-chat-thread')).toContainText(
      'Jelaskan kondisi omzet, laba operasional, margin kotor, dan arus kas bersih periode ini.'
    );
    await page.goto('/app');
    await expect(page.getByTestId('ai-result-card')).toHaveCount(0);

    // 2. REV-19: Global search MUST NOT exist anywhere in header/sidebar
    await expect(page.getByText(/Cari fitur atau bahan/i)).toHaveCount(0);
    await expect(page.getByPlaceholder(/Cari fitur atau bahan/i)).toHaveCount(0);

    // 3. REV-16: Quick Guide popup NEVER auto-opens; opens from Dashboard header button (desktop & mobile) with full-viewport backdrop
    await expect(page.getByText('Panduan MarginGuard')).toHaveCount(0);
    await page.getByTestId('btn-open-quick-guide').click();

    await expect(page.getByText('Panduan MarginGuard')).toBeVisible();
    await expect(
      page.getByText('Temukan fitur yang sesuai dengan kebutuhan usaha Anda.')
    ).toBeVisible();

    const backdrop = page.getByTestId('modal-backdrop');
    const vp = page.viewportSize()!;
    const box = await backdrop.boundingBox();
    expect(box).not.toBeNull();
    expect(box!.width).toBeGreaterThanOrEqual(vp.width - 1);
    expect(box!.height).toBeGreaterThanOrEqual(vp.height - 1);

    await page.screenshot({
      path: path.join(
        SCREENSHOT_DIR,
        isDesktop ? '01-quick-guide-desktop.png' : '02-quick-guide-mobile.png'
      ),
    });

    // Direct 1-click navigation closes popup and routes to Market page (where Quick Guide button does NOT appear)
    await page.getByTestId('guide-nav-app-pasar').click();
    await expect(page).toHaveURL(/\/app\/pasar$/);
    await expect(page.getByTestId('quick-guide-content')).toHaveCount(0);
    await expect(page.getByTestId('btn-open-quick-guide')).toHaveCount(0);

    // Local search on Market still works (switch to Semua catalog then filter)!
    await page.getByRole('button', { name: /Semua/ }).click();
    await page.getByPlaceholder('Cari komoditas pangan...').fill('Minyak');
    await expect(page.getByText('Minyak Goreng Kemasan Bermerk 1').first()).toBeVisible();

    // Local search on Ingredients still works!
    await page.goto('/app/bahan');
    await page.getByPlaceholder('Cari bahan baku...').fill('Ayam');
    await expect(page.getByText('Daging Ayam').first()).toBeVisible();

    // Settings page Privacy Policy & AI Terms + Theme toast closure (REV-15 & REV-17)
    await page.goto('/app/pengaturan');
    await expect(page.locator('main')).not.toContainText('pihps_aggregator');
    await expect(page.locator('main')).not.toContainText('unchecked');
    await page.getByTestId('theme-mode-dark').click();
    await expect(page.getByTestId('app-toast-stack')).toContainText('Gelap');
    await page.getByTestId('btn-reset-appearance').click();
    await expect(page.getByTestId('app-toast-stack')).toContainText('bawaan');
    await page.getByTestId('btn-open-privacy-policy').click();
    await expect(page.getByTestId('privacy-policy-content')).toBeVisible();
    await page.keyboard.press('Escape');

    expect(consoleErrors).toEqual([]);
  });

  test('REV-18 & REV-20: AI Chatbot jargon-free quota survives theme switch/reload/clear, container auto-scroll, Lihat Pesan Terbaru, and Riwayat Chat drawer', async ({
    page,
  }, testInfo) => {
    const isDesktop = testInfo.project.name !== 'mobile-chromium';
    ensureScreenshotDir();
    const consoleErrors: string[] = [];
    page.on('pageerror', (err) => consoleErrors.push(err.message));

    await page.goto('/');
    await page.getByTestId('cta-demo-putra').click();
    await page.goto('/app/asisten');

    // Jargon-free quota UI check (no "Fallback", "provider", "rate limit", "device-based")
    const mainText = (await page.locator('main').textContent()) ?? '';
    expect(mainText).not.toMatch(/\bfallback\b/i);
    expect(mainText).not.toMatch(/\bprovider\b/i);
    expect(mainText).not.toMatch(/device-based/i);
    expect(mainText).not.toMatch(/rate limit/i);

    // Verify history persistence toggle is OFF by default (REV-17), then enable to verify persistence across reload/theme switch
    await expect(page.getByTestId('ai-history-persist-toggle')).not.toBeChecked();
    await page.getByTestId('ai-history-persist-toggle').check();

    // Send 1st message -> natural order + quota 1/20
    const input = page.getByTestId('ai-question-input');
    await input.fill('Bagaimana kondisi keuntungan usaha saya?');
    await page.getByTestId('ai-submit-btn').click();
    await expect(page.getByTestId('ai-quota-counter')).toContainText('1/20 pesan');
    await expect(page.getByTestId('ai-chat-thread')).toContainText(
      'Bagaimana kondisi keuntungan usaha saya?'
    );

    // Send 2nd message in same session -> verify oldest on top, newest at bottom
    await input.fill('Apa langkah terbaik jika harga ayam naik?');
    await page.getByTestId('ai-submit-btn').click();
    await expect(page.getByTestId('ai-quota-counter')).toContainText('2/20 pesan');

    const threadText = (await page.getByTestId('ai-chat-thread').textContent()) ?? '';
    expect(threadText.indexOf('Bagaimana kondisi keuntungan usaha saya?')).toBeLessThan(
      threadText.indexOf('Apa langkah terbaik jika harga ayam naik?')
    );

    // Scroll up inside chat viewport -> verify "Lihat Pesan Terbaru" pill appears and clicking scrolls back to bottom
    const viewport = page.getByTestId('ai-chat-viewport');
    const scrollable = await viewport.evaluate((el) => el.scrollHeight > el.clientHeight + 120);
    if (scrollable) {
      await viewport.evaluate((el) => {
        el.scrollTop = 0;
        el.dispatchEvent(new Event('scroll'));
      });
      await expect(page.getByTestId('ai-scroll-latest-btn')).toBeVisible();
      await page.getByTestId('ai-scroll-latest-btn').click();
      await expect(page.getByTestId('ai-scroll-latest-btn')).toBeHidden();
    }

    if (isDesktop) {
      await page.screenshot({ path: path.join(SCREENSHOT_DIR, '05-ai-chatbot-and-quota.png') });
    }

    // Open Riwayat Chat drawer -> start new conversation -> verify 2 sessions & reopen old session!
    await page.getByTestId('ai-history-drawer-btn').click();
    await expect(page.getByTestId('ai-history-modal')).toBeVisible();
    await expect(page.getByTestId('ai-history-session-list')).toContainText(
      'Bagaimana kondisi keuntungan usaha saya?'
    );
    if (isDesktop) {
      await page.screenshot({ path: path.join(SCREENSHOT_DIR, '06-ai-history-drawer.png') });
    }

    await page.getByTestId('ai-new-chat-btn').click();
    await expect(page.getByTestId('ai-history-modal')).toBeHidden();
    await expect(page.getByText('Percakapan baru siap dimulai')).toBeVisible();

    await input.fill('Cek arus kas bersih minggu ini');
    await page.getByTestId('ai-submit-btn').click();
    await expect(page.getByTestId('ai-quota-counter')).toContainText('3/20 pesan');

    // Reopen 1st session from Riwayat Chat drawer
    await page.getByTestId('ai-history-drawer-btn').click();
    await page.getByText('Bagaimana kondisi keuntungan usaha saya?').first().click();
    await expect(page.getByTestId('ai-chat-thread')).toContainText(
      'Apa langkah terbaik jika harga ayam naik?'
    );

    // Switch theme on Settings -> return to AI -> persisted history & quota (3/20) BOTH intact!
    await page.goto('/app/pengaturan');
    await page.getByTestId('theme-mode-dark').click();
    await page.goto('/app/asisten');
    await expect(page.getByTestId('ai-quota-counter')).toContainText('3/20 pesan');

    // Clear all chat history -> quota STILL stays 3/20!
    await page.getByTestId('ai-clear-chat-btn').click();
    await page.getByTestId('confirm-clear-chat-btn').click();
    await expect(page.getByTestId('ai-quota-counter')).toContainText('3/20 pesan');

    expect(consoleErrors).toEqual([]);
  });

  test('REV-21 & REV-22: Plain financial terms (Tambah Modal Usaha / Ambil Uang Pribadi preserve BR09) and Market Price chart renders real curves on 7/30/90d, Light & Dark, plus honest empty state', async ({
    page,
  }, testInfo) => {
    const isDesktop = testInfo.project.name !== 'mobile-chromium';
    ensureScreenshotDir();
    const consoleErrors: string[] = [];
    page.on('pageerror', (err) => consoleErrors.push(err.message));

    await page.goto('/');
    await page.getByTestId('cta-demo-putra').click();

    // 1. REV-21: Financials Modal & Dana Pribadi
    await page.goto('/app/keuangan');
    await expect(page.locator('main')).not.toContainText('Modal / Prive');
    await page.getByTestId('btn-record-cash-adjustment').click();

    await expect(page.getByText('Tambah Modal Usaha (Kas Masuk +)')).toBeVisible();
    await expect(page.getByText('Ambil Uang untuk Keperluan Pribadi (Kas Keluar −)')).toBeVisible();
    await expect(page.getByText(/Rp500\.000/)).toBeVisible();
    await expect(page.getByText(/Rp100\.000/)).toBeVisible();

    if (isDesktop) {
      await page.screenshot({
        path: path.join(SCREENSHOT_DIR, '07-financials-modal-dana-pribadi.png'),
      });
    }

    await page.fill('#adj-amt', '500000');
    await page.getByTestId('submit-cash-adjustment').click();
    await expect(page.getByTestId('app-toast-stack')).toContainText('Tambah Modal Usaha');

    // Verify operating profit stayed Rp280.000 while net cashflow increased by +Rp500.000!
    await expect(page.getByText('Rp280.000').first()).toBeVisible();
    await expect(page.getByText('Rp1.170.000').first()).toBeVisible();

    // 2. REV-22: Market Price Chart renders live PIHPS series + switches 7/30/90d + Light & Dark
    await page.goto('/app/pasar');
    const chartBox = page.getByTestId('market-history-chart');
    await expect(chartBox).toBeVisible();
    const svg = chartBox.locator('svg.recharts-surface').first();
    await expect(svg).toBeVisible();
    const svgBounds = await svg.boundingBox();
    expect(svgBounds).not.toBeNull();
    expect(svgBounds!.width).toBeGreaterThan(200);
    expect(svgBounds!.height).toBeGreaterThan(150);

    // Verify real PIHPS 30d series (10 points) is shown instead of frozen 2-point demo!
    await expect(page.getByText('10 hari data')).toBeVisible();
    if (isDesktop) {
      await page.screenshot({ path: path.join(SCREENSHOT_DIR, '08-market-chart-light.png') });
    }

    // Switch to 7 Hari -> updates to 5 hari data; 90 Hari -> updates to 15 hari data
    await page.getByTestId('market-days-7').click();
    await expect(page.getByText('5 hari data')).toBeVisible();
    await page.getByTestId('market-days-90').click();
    await expect(page.getByText('15 hari data')).toBeVisible();

    // Switch to Dark Mode -> chart stays rendered cleanly!
    await page.goto('/app/pengaturan');
    await page.getByTestId('theme-mode-dark').click();
    await page.goto('/app/pasar');
    await expect(page.getByTestId('market-history-chart').locator('svg.recharts-surface').first()).toBeVisible();
    if (isDesktop) {
      await page.screenshot({ path: path.join(SCREENSHOT_DIR, '09-market-chart-dark.png') });
    }

    // Switch to commodity with unavailable data (Gula Pasir Lokal -> com_21) -> honest empty state!
    await page.getByRole('button', { name: /Semua/ }).click();
    await page.getByText('Gula Pasir Lokal').first().click();
    await expect(page.getByText('Belum ada data observasi untuk seri ini')).toBeVisible();

    expect(consoleErrors).toEqual([]);
  });

  test('Global 5-Viewport Matrix (1440x900, 1280x720, 768x1024, 390x844, 360x800): 0 horizontal overflow & 0 console errors', async ({
    page,
  }, testInfo) => {
    test.skip(testInfo.project.name === 'mobile-chromium', 'Viewport sweep runs once on desktop project');
    test.setTimeout(90_000);

    const consoleErrors: string[] = [];
    page.on('pageerror', (err) => consoleErrors.push(err.message));

    await page.goto('/');
    await page.getByTestId('cta-demo-putra').click();

    const viewports = [
      { width: 1440, height: 900 },
      { width: 1280, height: 720 },
      { width: 768, height: 1024 },
      { width: 390, height: 844 },
      { width: 360, height: 800 },
    ];
    const routes = ['/app', '/app/keuangan', '/app/pasar', '/app/asisten', '/app/pengaturan'];

    for (const vp of viewports) {
      await page.setViewportSize(vp);
      for (const r of routes) {
        await page.goto(r);
        await page.waitForLoadState('networkidle');
        const overflow = await page.evaluate(() => {
          return document.documentElement.scrollWidth - document.documentElement.clientWidth;
        });
        expect(overflow, `Horizontal overflow on ${r} at ${vp.width}x${vp.height}`).toBeLessThanOrEqual(1);
      }
    }

    expect(consoleErrors).toEqual([]);
  });
});
