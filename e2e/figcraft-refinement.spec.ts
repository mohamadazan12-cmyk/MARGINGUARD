import { expect, test, type Locator, type Page } from '@playwright/test';

async function dismissVisibleToasts(page: Page) {
  const closeBtns = page.locator('[data-testid="app-toast"] button[aria-label="Tutup notifikasi"]');
  while ((await closeBtns.count()) > 0) {
    await closeBtns.first().click();
  }
}

async function scrollIntoViewClear(locator: Locator) {
  await locator.evaluate((el) => {
    el.scrollIntoView({ block: 'center', inline: 'nearest' });
  });
}

test.describe('MarginGuard — FigCraft Functional Fix & UX Refinement E2E Regressions', () => {
  test.beforeEach(async ({ page }) => {
    let usedQuota = 0;
    const dailyLimit = 20;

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
          lastVerifiedAt: '2026-12-06T10:00:00Z',
          lastLatencyMs: 620,
          lastErrorCode: null,
          message: 'MarginGuard AI siap digunakan.',
          userQuota: {
            used: usedQuota,
            limit: dailyLimit,
            remaining: Math.max(0, dailyLimit - usedQuota),
            resetAtLabel: '00.00 WIB',
            timezone: 'Asia/Jakarta',
            dayKey: '2026-12-06',
            scope: 'per_device',
            scopeNote: 'Kuota berlaku per perangkat pada sesi server aktif.',
          },
        }),
      });
    });

    await page.route('**/api/ai/analyze*', async (route) => {
      const reqBody = route.request().postDataJSON() as {
        question?: string;
        context?: { metrics?: Array<{ id: string }> };
      };
      const firstMetricId = reqBody?.context?.metrics?.[0]?.id;
      usedQuota = Math.min(dailyLimit, usedQuota + 1);
      await route.fulfill({
        status: 200,
        contentType: 'application/json',
        body: JSON.stringify({
          mode: 'ai_live',
          provider: 'gemini',
          model: 'gemini-3.5-flash-lite',
          latencyMs: 650,
          priority: 'high',
          summary: 'Skenario kenaikan harga Rp1.000 menjaga keuntungan usaha Anda.',
          findings: firstMetricId
            ? [
                {
                  title: 'Perbandingan Kondisi Awal',
                  severity: 'positive',
                  metricIds: [firstMetricId],
                  reason: 'Berdasarkan perhitungan simulasi usaha aktif.',
                },
              ]
            : [],
          actions: [
            {
              type: 'open_scenario',
              label: 'Tinjau Simulasi Bisnis',
              reason: 'Bandingkan opsi harga tanpa mengubah transaksi aktual.',
              priority: 'high',
            },
            {
              type: 'open_ingredients',
              label: 'Cek Harga Bahan',
              reason: 'Konfirmasi harga pemasok ayam terbaru.',
              priority: 'medium',
            },
          ],
          assumptions: ['Berdasarkan kondisi awal terkunci.'],
          limitations: ['Simulasi bukan jaminan permintaan pasar.'],
          suggestedQuestions: ['Produk mana yang paling menguntungkan?'],
          userQuota: {
            used: usedQuota,
            limit: dailyLimit,
            remaining: Math.max(0, dailyLimit - usedQuota),
            resetAtLabel: '00.00 WIB',
            timezone: 'Asia/Jakarta',
            dayKey: '2026-12-06',
            scope: 'per_device',
            scopeNote: 'Kuota berlaku per perangkat pada sesi server aktif.',
          },
          generatedAt: new Date().toISOString(),
        }),
      });
    });

    await page.route('**/api/market/**', async (route) => {
      await route.fulfill({
        status: 200,
        contentType: 'application/json',
        body: JSON.stringify({
          data: [],
          meta: {
            source: 'PIHPS Bank Indonesia',
            marketType: 'pasar_tradisional',
            fetchedAt: '2026-12-06T08:00:00Z',
            observedAt: '2026-12-06',
            status: 'live_fresh',
          },
        }),
      });
    });
  });

  test('FR-01, FR-02, FR-04, FR-05, FR-06: Input focus never drops while typing, modal backdrop covers 100% viewport, 1-portion single-unit recipe & Rp0 selling price blocked', async ({
    page,
  }) => {
    const consoleErrors: string[] = [];
    page.on('pageerror', (err) => consoleErrors.push(err.message));

    await page.goto('/');
    await page.getByTestId('cta-demo-putra').click();
    await expect(page).toHaveURL(/\/app$/);

    // 1. Open Add Ingredient modal -> verify FULL-VIEWPORT backdrop covering sidebar + header + main
    await page.goto('/app/bahan');
    await page.getByTestId('btn-add-ingredient').click();

    const backdrop = page.getByTestId('modal-backdrop');
    await expect(backdrop).toBeVisible();
    const vp = page.viewportSize()!;
    const box = await backdrop.boundingBox();
    expect(box).not.toBeNull();
    expect(box!.x).toBeLessThanOrEqual(1);
    expect(box!.y).toBeLessThanOrEqual(1);
    expect(box!.width).toBeGreaterThanOrEqual(vp.width - 1);
    expect(box!.height).toBeGreaterThanOrEqual(vp.height - 1);

    // 2. Real character-by-character typing in modal input MUST retain focus without clicking again!
    const nameInput = page.locator('#new-ing-name');
    await nameInput.click();
    await page.keyboard.type('Kecap Manis Asli', { delay: 15 });
    await expect(nameInput).toHaveValue('Kecap Manis Asli');
    await expect(nameInput).toBeFocused();
    await page.keyboard.press('Escape');
    await expect(backdrop).toBeHidden();

    // 3. Products page: 1-portion simplified editor (NO mode/yield/unit dropdowns) + Rp0 selling price blocked inline!
    await page.goto('/app/produk');
    await page.getByTestId('btn-add-product').click();
    await expect(page.locator('#prod-mode')).toHaveCount(0);
    await expect(page.locator('#prod-yield')).toHaveCount(0);
    await expect(page.getByLabel('Satuan baris 1')).toHaveCount(0);
    await expect(page.getByTestId('recipe-unit-badge-0')).toBeVisible();

    const prodName = page.locator('#prod-name');
    await prodName.click();
    await page.keyboard.type('Mi Ayam Spesial Uji', { delay: 12 });
    await expect(prodName).toHaveValue('Mi Ayam Spesial Uji');
    await expect(prodName).toBeFocused();

    // Enter Rp0 selling price -> blocked with inline error "Harga jual harus lebih dari Rp0."
    await page.fill('#prod-sell', '0');
    await page.getByTestId('submit-product-recipe').click();
    await expect(page.getByTestId('prod-sell-error')).toHaveText('Harga jual harus lebih dari Rp0.');

    // Enter valid Rp15.000 & decimal 0,05 kg -> saves cleanly!
    await page.fill('#prod-sell', '15000');
    await page.getByLabel('Takaran baris 1').fill('0,05');
    await page.getByTestId('submit-product-recipe').click();
    await expect(page.getByRole('heading', { name: 'Mi Ayam Spesial Uji' })).toBeVisible();

    expect(consoleErrors).toEqual([]);
  });

  test('FR-03, FR-08, FR-12, FR-13, FR-14: Simulator AI button works, Sale dropdown clean with live preview, Risk Priority explained, Stress renamed, & AI Daily Quota persists across reload and chat clear', async ({
    page,
  }) => {
    const consoleErrors: string[] = [];
    page.on('pageerror', (err) => consoleErrors.push(err.message));

    await page.goto('/');
    await page.getByTestId('cta-demo-putra').click();

    // 1. FR-08: Sale recording dropdown shows clean product name (NO duplicate "(Rp12.000)") + live total preview + preserves default product price
    await page.goto('/app/keuangan');
    await page.getByTestId('btn-record-sale').click();
    const saleOptionText = await page.locator('#sale-prod option').first().textContent();
    expect(saleOptionText?.trim()).toBe('Mi Ayam Komplit');
    await expect(page.locator('#sale-price')).toHaveValue('12000');
    await page.fill('#sale-qty', '5');
    await page.fill('#sale-price', '13000');
    await expect(page.getByTestId('sale-total-preview')).toContainText('Rp65.000');
    await page.getByTestId('submit-sale').click();

    // Confirm product default price stayed Rp12.000 (not mutated by transaction override!)
    await page.goto('/app/produk');
    await expect(page.getByText('Rp12.000').first()).toBeVisible();

    // 2. FR-12: Risk Radar Priority clearly explained ("Segera diperiksa")
    await page.goto('/app/risiko');
    await page.getByTestId('radar-simulate-shock-btn').click();
    await expect(page.getByText('Segera diperiksa').first()).toBeVisible();

    // 3. FR-03 & FR-13: Simulator renamed "Simulasi Kenaikan Harga Bahan" + AI action buttons work (no dead "Buka Halaman Terkait")
    await page.goto('/app/simulasi');
    await page.fill('#sim-base-vol', '60');
    await page.fill('#sim-base-opex', '50000');
    await page.getByTestId('btn-lock-baseline').click();
    await expect(page.getByText('Simulasi Kenaikan Harga Bahan').first()).toBeVisible();
    await expect(
      page.getByText(
        'Coba lihat bagaimana keuntungan usaha Anda berubah apabila harga bahan baku mengalami kenaikan.'
      ).first()
    ).toBeVisible();

    await page.getByTestId('btn-ai-compare-scenario').click();
    await expect(page.getByTestId('ai-result-card')).toBeVisible();
    await expect(page.getByTestId('ai-result-details')).toHaveCount(0);
    await expect(page.getByText('Buka Halaman Terkait')).toHaveCount(0);

    // Expand collapsed "Lihat Lebih Lanjut" section before invoking verified AI actions
    await dismissVisibleToasts(page);
    await scrollIntoViewClear(page.getByTestId('ai-toggle-detail-btn'));
    await page.getByTestId('ai-toggle-detail-btn').click();
    await expect(page.getByTestId('ai-result-details')).toBeVisible();

    // Same-page action scrolls & shows closure toast instead of doing nothing!
    await scrollIntoViewClear(page.getByTestId('ai-action-btn-open_scenario'));
    await page.getByTestId('ai-action-btn-open_scenario').click();
    await expect(page.getByTestId('app-toast-stack')).toContainText('Simulasi Bisnis');
    await dismissVisibleToasts(page);

    // Cross-page action navigates to Ingredients page cleanly!
    await scrollIntoViewClear(page.getByTestId('ai-action-btn-open_ingredients'));
    await page.getByTestId('ai-action-btn-open_ingredients').click();
    await expect(page).toHaveURL(/\/app\/bahan$/);

    // 4. FR-14: Daily AI Quota widget tracks real usage, persists on reload & chat clear, hides model names
    await page.goto('/app/asisten');
    await expect(page.getByTestId('ai-quota-card')).toBeVisible();
    await expect(page.getByTestId('ai-quota-counter')).toContainText('1/20 pesan');
    await expect(page.getByTestId('ai-quota-status-text')).toContainText(
      'Sisa 19 pesan hari ini. Kuota diperbarui pukul 00.00 WIB.'
    );

    await page.getByTestId('ai-question-input').fill('Bagaimana kondisi usaha saya hari ini?');
    await dismissVisibleToasts(page);
    await scrollIntoViewClear(page.getByTestId('ai-submit-btn'));
    await page.getByTestId('ai-submit-btn').click();
    await expect(page.getByTestId('ai-quota-counter')).toContainText('2/20 pesan');

    // Clear chat history MUST NOT reset daily quota!
    await page.getByTestId('ai-clear-chat-btn').click();
    await page.getByTestId('confirm-clear-chat-btn').click();
    await expect(page.getByTestId('ai-quota-counter')).toContainText('2/20 pesan');

    // Page reload MUST NOT reset daily quota!
    await page.reload();
    await expect(page.getByTestId('ai-quota-counter')).toContainText('2/20 pesan');
    await expect(page.locator('main')).not.toContainText('gemini-3.5-flash-lite');

    expect(consoleErrors).toEqual([]);
  });

  test('Section 19: 5-viewport responsiveness (360x800, 390x844, 768x1024, 1366x768, 1920x1080) with 0 overflow and full-viewport modal backdrop', async ({
    page,
  }, testInfo) => {
    test.skip(testInfo.project.name === 'mobile-chromium', '5-viewport matrix runs once on desktop project');
    test.setTimeout(90_000);

    const consoleErrors: string[] = [];
    page.on('pageerror', (err) => consoleErrors.push(err.message));

    await page.goto('/');
    await page.getByTestId('cta-demo-putra').click();

    const viewports = [
      { width: 360, height: 800 },
      { width: 390, height: 844 },
      { width: 768, height: 1024 },
      { width: 1366, height: 768 },
      { width: 1920, height: 1080 },
    ];
    const routes = ['/app', '/app/bahan', '/app/produk', '/app/keuangan', '/app/risiko', '/app/simulasi', '/app/asisten', '/app/profil-usaha', '/app/pengaturan'];

    for (const vp of viewports) {
      await page.setViewportSize(vp);
      for (const route of routes) {
        await page.goto(route);
        await page.locator('main h1').first().waitFor({ state: 'visible', timeout: 10_000 });
        const overflow = await page.evaluate(
          () => document.documentElement.scrollWidth - window.innerWidth
        );
        expect(overflow, `Horizontal overflow on ${route} at ${vp.width}x${vp.height}`).toBeLessThanOrEqual(1);
      }

      // Check full-viewport backdrop & unclipped modal at every viewport
      await page.goto('/app/produk');
      await page.getByTestId('btn-add-product').click();
      const backdropBox = await page.getByTestId('modal-backdrop').boundingBox();
      expect(backdropBox).not.toBeNull();
      expect(backdropBox!.width).toBeGreaterThanOrEqual(vp.width - 1);
      expect(backdropBox!.height).toBeGreaterThanOrEqual(vp.height - 1);
      await page.keyboard.press('Escape');
    }

    expect(consoleErrors).toEqual([]);
  });
});
