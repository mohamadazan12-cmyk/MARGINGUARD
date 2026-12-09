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

test.describe('MarginGuard — Core P0 End-to-End Journeys', () => {
  test.beforeEach(async ({ page }) => {
    // Deterministic mocked AI health & analyze for regular E2E so offline tests NEVER burn live AI quota!
    await page.route('**/api/ai/health*', async (route) => {
      await route.fulfill({
        status: 200,
        contentType: 'application/json',
        body: JSON.stringify({
          enabled: true,
          configured: true,
          providerMode: 'openai-compatible',
          providerLabel: 'OpenAI-Compatible Gateway',
          model: 'deepseek-v4.1-flash-1017',
          status: 'available',
          providerReachable: true,
          lastVerifiedAt: '2026-12-05T07:50:00Z',
          lastLatencyMs: 2400,
          lastErrorCode: null,
          message: 'Koneksi AI terakhir berhasil diverifikasi.',
        }),
      });
    });

    await page.route('**/api/ai/analyze*', async (route) => {
      const reqBody = route.request().postDataJSON() as {
        kind?: string;
        question?: string;
        context?: { metrics?: Array<{ id: string }> };
      };
      const firstMetricId = reqBody?.context?.metrics?.[0]?.id;
      await route.fulfill({
        status: 200,
        contentType: 'application/json',
        body: JSON.stringify({
          mode: 'ai_live',
          provider: 'openai-compatible',
          model: 'deepseek-v4.1-flash-1017',
          latencyMs: 1200,
          priority: 'medium',
          summary: `Ringkasan AI terverifikasi untuk "${reqBody?.question ?? 'analisis'}" berdasarkan metrik profil aktif.`,
          findings: firstMetricId
            ? [
                {
                  title: 'Temuan Utama Berbasis Mesin',
                  severity: 'info',
                  metricIds: [firstMetricId],
                  reason: 'Angka mengacu langsung pada metrik terhitung profil aktif.',
                },
              ]
            : [],
          actions: [
            {
              type: 'open_scenario',
              label: 'Uji di Scenario Lab',
              reason: 'Bandingkan alternatif keputusan tanpa mengubah transaksi aktual.',
              priority: 'high',
            },
          ],
          assumptions: ['Berdasarkan data dan asumsi profil yang aktif saat ini.'],
          limitations: ['Estimasi bukan prediksi permintaan pasar.'],
          suggestedQuestions: ['Produk mana yang paling terdampak oleh kenaikan biaya?'],
          generatedAt: '2026-12-05T08:00:00Z',
        }),
      });
    });

    // Deterministic mocked market/AI endpoints so offline E2E never flakes on external internet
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
            fetchedAt: '2026-12-05T05:00:00Z',
            observedAt: '2026-12-04',
            status: 'live_fresh',
          },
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
            {
              key: 'province:Jawa Tengah',
              level: 'province',
              name: 'Jawa Tengah',
              parentProvince: null,
              provider: 'pihps_aggregator',
            },
          ],
          meta: {
            source: 'PIHPS Bank Indonesia',
            marketType: 'pasar_tradisional',
            fetchedAt: '2026-12-05T05:00:00Z',
            status: 'live_fresh',
          },
        }),
      });
    });
  });

  test('Full Putra -> Shock -> Confirm -> Simulator -> AI -> Rani -> Reload -> Reset Journey', async ({
    page,
  }, testInfo) => {
    const consoleErrors: string[] = [];
    page.on('pageerror', (err) => consoleErrors.push(err.message));

    // 1. Public welcome -> Choose Putra Demo
    await page.goto('/');
    await expect(page.getByText('MarginGuard').first()).toBeVisible();
    await page.getByTestId('cta-demo-putra').click();

    await expect(page).toHaveURL(/\/app$/);
    await expect(page.getByTestId('demo-mode-banner')).toBeVisible();

    // 2. Verify Putra initial HPP Rp6.500 and Coverage 33,33%
    await page.goto('/app/produk');
    await expect(page.getByTestId('product-hpp-prod-putra-mi-ayam')).toHaveText('Rp6.500');
    await expect(page.getByTestId('product-coverage-prod-putra-mi-ayam')).toHaveText('33,33%');

    // 3. Test local autocomplete typo & create manual ingredient without external API
    await page.goto('/app/bahan');
    await page.getByTestId('btn-add-ingredient').click();
    await page.fill('#new-ing-name', 'aym');
    await expect(page.getByTestId('catalog-suggestions')).toContainText('Daging Ayam Ras Segar');

    await page.fill('#new-ing-name', 'Bawang Goreng Manual');
    await page.fill('#new-ing-qty', '1');
    await page.fill('#new-ing-price', '35000');
    await page.getByTestId('submit-new-ingredient').click();
    await expect(page.getByRole('heading', { name: 'Bawang Goreng Manual' })).toBeVisible();

    // 4. Simulate market +20% on Putra -> Risk Radar starts compact; expand Detail to verify projected HPP Rp6.900 & -Rp24.000/hari
    await page.goto('/app/risiko');
    await page.getByTestId('radar-simulate-shock-btn').click();
    await expect(page.locator('[data-testid^="alert-detail-panel-"]')).toHaveCount(0);
    await page.locator('[data-testid^="btn-toggle-alert-detail-"]').first().click();
    const impactCard = page.getByTestId('risk-impact-prod-putra-mi-ayam').first();
    await expect(impactCard).toContainText('Rp6.500 → Rp6.900');
    await expect(impactCard).toContainText('-Rp24.000/hari');

    // Verify actual HPP on Products page is STILL Rp6.500 before supplier confirmation!
    await page.goto('/app/produk');
    await expect(page.getByTestId('product-hpp-prod-putra-mi-ayam')).toHaveText('Rp6.500');

    // 5. Confirm supplier actual purchase 5 kg = Rp220.000 (Rp44.000/kg) from Risk Radar
    await page.goto('/app/risiko');
    await page.locator('[data-testid^="btn-toggle-alert-detail-"]').first().click();
    await page.locator('[data-testid^="btn-confirm-supplier-"]').first().click();
    await page.fill('#conf-qty', '5');
    await page.fill('#conf-total', '220000');
    await page.getByTestId('submit-confirm-supplier').click();

    // Verify actual HPP updated to Rp6.700
    await page.goto('/app/produk');
    await expect(page.getByTestId('product-hpp-prod-putra-mi-ayam')).toHaveText('Rp6.700');

    // 6. Verify historical sale snapshot stayed Rp6.500 AND record today's 60-portion sale at Rp6.700
    await page.goto('/app/keuangan');
    const isMobileProject = testInfo.project.name === 'mobile-chromium';
    const salesContainer = isMobileProject
      ? page.getByTestId('sales-mobile-cards')
      : page.locator('table');
    await expect(salesContainer).toContainText('Rp6.500');
    if (!isMobileProject) {
      await expect(page.getByTestId('sale-row-sale-putra-hist-1')).toContainText('Rp6.500');
    }

    await page.getByTestId('btn-record-sale').click();
    await page.fill('#sale-qty', '60');
    await page.getByTestId('submit-sale').click();
    await expect(salesContainer.getByText('Rp6.700').first()).toBeVisible();

    // 7. Decision Simulator: lock baseline -> check Rp268k, Rp296.5k (+Rp28.5k), min volume 51, save scenario
    await page.goto('/app/simulasi');
    await page.fill('#sim-base-vol', '60');
    await page.fill('#sim-base-opex', '50000');
    await page.getByTestId('btn-lock-baseline').click();

    await expect(page.getByTestId('baseline-operating-profit')).toHaveText('Rp268.000');
    const scen0 = page.getByTestId('scenario-result-0');
    await expect(scen0).toContainText('Rp296.500');
    await expect(scen0).toContainText('+Rp28.500');
    await expect(scen0).toContainText('51 porsi/hari');

    await page.getByTestId('btn-save-scenario').click();
    await expect(page.getByText('Riwayat Skenario Tersimpan (1)')).toBeVisible();

    // 8. Trigger AI Analyst -> renders verified MarginGuard AI branding (NO raw model name on UI!)
    await page.goto('/app/asisten');
    await page.getByTestId('ai-quick-health').click();
    await expect(page.getByTestId('ai-result-card').first()).toBeVisible();
    await expect(page.getByTestId('ai-result-card').first()).toContainText(
      'Analisis MarginGuard AI'
    );
    await expect(page.locator('main')).not.toContainText('deepseek-v4.1-flash-1017');
    await expect(page.locator('main')).not.toContainText('gemini-3.5-flash-lite');

    // 9. Switch to Bu Rani -> verify Laba Operasional Rp90.000 & Kas Bersih -Rp80.000 & profile isolation
    await page.goto('/app/pengaturan');
    await page.getByRole('button', { name: 'Pilih Profil' }).first().click();
    await page.goto('/app');
    await expect(page.getByTestId('kpi-operating-profit')).toContainText('Rp90.000');
    await expect(page.getByTestId('kpi-net-cashflow')).toContainText('-Rp80.000');
    await expect(
      page.getByText('Laba operasional positif, tetapi arus kas periode negatif')
    ).toBeVisible();

    // 10. Reload preserves active profile (Bu Rani) & deep link works
    await page.reload();
    await expect(
      page.getByRole('heading', { name: /Ringkasan — Kedai Es Teh Bu Rani \(Demo\)/ })
    ).toBeVisible();

    // 11. Reset ONLY Putra Demo -> Rani still active & unaffected
    await page.goto('/app/pengaturan');
    await page.getByTestId('btn-reset-demo-putra').click();
    await page.getByTestId('confirm-reset-demo-btn').click();
    await page.goto('/app');
    await expect(page.getByTestId('kpi-operating-profit')).toContainText('Rp90.000');

    // 12. 404 route fallback works cleanly
    await page.goto('/rute-tidak-ada');
    await expect(page.getByText('Halaman tidak ditemukan')).toBeVisible();

    // Zero uncaught page errors
    expect(consoleErrors).toEqual([]);
  });

  test('Auth guard redirects unauthenticated /onboarding & /app to /masuk, and Demo Mode entry has zero horizontal overflow', async ({
    page,
  }) => {
    // 1. Unauthenticated /onboarding MUST redirect cleanly to /masuk?next=%2Fonboarding
    await page.goto('/onboarding');
    await expect(page).toHaveURL(/\/masuk\?next=%2Fonboarding/);
    await expect(page.getByTestId('login-form')).toBeVisible();
    await expect(page.getByTestId('submit-google-login-btn')).toBeVisible();

    // 2. Unauthenticated direct /app (without choosing Mode Demo) MUST redirect to /masuk?next=%2Fapp
    await page.goto('/app');
    await expect(page).toHaveURL(/\/masuk\?next=%2Fapp/);
    await expect(page.getByTestId('submit-google-login-btn')).toBeVisible();

    // 3. Proper unauthenticated entry via Mode Demo lands on /app with demo banner & 0 horizontal overflow
    await page.goto('/');
    await page.getByTestId('cta-demo-putra').click();
    await expect(page).toHaveURL(/\/app$/);
    await expect(page.getByTestId('demo-mode-banner')).toBeVisible();
    await expect(page.getByTestId('kpi-revenue')).toBeVisible();

    // Check no unintentional horizontal overflow on current viewport (covers 1440px desktop and 390px mobile projects!)
    const hasOverflow = await page.evaluate(
      () => document.documentElement.scrollWidth > window.innerWidth + 1
    );
    expect(hasOverflow).toBe(false);
  });

  test('Responsive layout across 360, 390, 768, 1024, 1440px has zero horizontal overflow (F10.1, NFR06)', async ({
    page,
  }) => {
    test.setTimeout(60_000);
    await page.goto('/');
    await page.getByTestId('cta-demo-putra').click();
    await expect(page).toHaveURL(/\/app$/);

    const viewports = [
      { width: 360, height: 800 },
      { width: 390, height: 844 },
      { width: 768, height: 1024 },
      { width: 1024, height: 768 },
      { width: 1440, height: 900 },
    ];

    for (const vp of viewports) {
      await page.setViewportSize(vp);
      for (const route of [
        '/app',
        '/app/bahan',
        '/app/produk',
        '/app/pasar',
        '/app/risiko',
        '/app/keuangan',
        '/app/simulasi',
        '/app/asisten',
        '/app/pengaturan',
      ]) {
        await page.goto(route);
        // Confirm lazy-loaded route rendered its primary heading before measuring layout
        await page.locator('main h1').first().waitFor({ state: 'visible', timeout: 10_000 });
        const overflow = await page.evaluate(
          () => document.documentElement.scrollWidth - window.innerWidth
        );
        expect(overflow, `Overflow on ${route} at ${vp.width}px`).toBeLessThanOrEqual(1);
      }
      // Verify modal stays cleanly inside narrowest 360px viewport and closes via Escape
      if (vp.width === 360) {
        await page.goto('/app/bahan');
        await page.getByTestId('btn-add-ingredient').click();
        const modalBox = await page.getByRole('dialog').boundingBox();
        expect(modalBox).not.toBeNull();
        expect((modalBox?.x ?? -1) >= 0 && (modalBox?.x ?? 0) + (modalBox?.width ?? 999) <= 361).toBe(true);
        await page.keyboard.press('Escape');
      }
    }
  });

  test('Negative cases: API unavailable recovery, invalid inputs, quote vs purchase cash separation, and below-HPP simulator warning', async ({
    page,
  }) => {
    const consoleErrors: string[] = [];
    page.on('pageerror', (err) => consoleErrors.push(err.message));

    // Simulate Market API returning 503 unavailable across all market endpoints
    await page.route('**/api/market/**', async (route) => {
      await route.fulfill({
        status: 503,
        contentType: 'application/json',
        body: JSON.stringify({
          data: [],
          meta: {
            source: 'PIHPS Bank Indonesia',
            marketType: 'pasar_tradisional',
            fetchedAt: '2026-12-05T06:00:00Z',
            observedAt: null,
            status: 'unavailable',
            reason: 'Simulasi API harga pangan tidak tersedia (HTTP 503).',
          },
        }),
      });
    });

    await page.goto('/');
    await page.getByTestId('cta-demo-putra').click();

    // 1. Even with Market API 503, HPP calculation remains 100% functional
    await page.goto('/app/produk');
    await expect(page.getByTestId('product-hpp-prod-putra-mi-ayam')).toHaveText('Rp6.500');

    // 2. Market page shows honest unavailable/demo state without crashing
    await page.goto('/app/pasar');
    await expect(page.getByRole('heading', { name: /Harga Pangan/ })).toBeVisible();

    // 3. Invalid ingredient input (empty price cannot become Rp0) + BR02 cross-dimension guard
    await page.goto('/app/bahan');
    await page.getByTestId('btn-add-ingredient').click();
    await page.fill('#new-ing-name', 'Minyak Goreng Liter');
    await page.selectOption('#new-ing-unit', 'l');
    await page.fill('#new-ing-price', '0');
    await page.getByTestId('submit-new-ingredient').click();
    await expect(
      page.getByTestId('modal-backdrop').getByRole('alert')
    ).toContainText(/Harga Rp0 hanya valid jika bahan ditandai gratis/);
    await expect(
      page.getByTestId('app-toast-stack')
    ).toContainText(/Harga Rp0 hanya valid jika bahan ditandai gratis/);
    await page.keyboard.press('Escape');

    // 4. Quote update adds ZERO purchases (cash untouched)
    await page.getByTestId('btn-quote-ing-putra-ayam').click();
    await page.fill('#act-qty', '1');
    await page.fill('#act-total', '42000');
    await page.getByTestId('submit-price-action').click();
    await page.goto('/app/keuangan');
    await page.getByRole('button', { name: /Pembelian Bahan \(0\)/ }).click();
    await expect(page.getByText('Belum ada pembelian bahan pada periode ini')).toBeVisible();

    // 5. Simulator below-HPP warning (BR18) + baseline relock confirmation modal (F08.2)
    await page.goto('/app/simulasi');
    await page.fill('#sim-base-vol', '60');
    await page.fill('#sim-base-opex', '50000');
    await page.getByTestId('btn-lock-baseline').click();

    // Set Candidate 1 selling price below HPP (Rp5.000 < Rp6.600) -> BR18 warning shown
    await page.getByLabel(/Harga jual Opsi A/).fill('5000');
    await expect(page.getByTestId('scenario-result-0')).toContainText(
      'Kontribusi per porsi ≤ Rp0'
    );

    // Attempting to relock baseline triggers confirmation modal (F08.2)
    await page.getByTestId('btn-lock-baseline').click();
    await expect(page.getByTestId('confirm-relock-baseline-btn')).toBeVisible();
    await page.getByTestId('confirm-relock-baseline-btn').click();

    expect(consoleErrors).toEqual([]);
  });

  test('AI Business Analyst E2E: chat history, follow-up, risk & scenario explanation, fallback, error/retry, and profile isolation (Section 29)', async ({
    page,
  }) => {
    const consoleErrors: string[] = [];
    page.on('pageerror', (err) => consoleErrors.push(err.message));

    let analyzeCallCount = 0;
    let lastConversationHistoryLen = -1;

    await page.route('**/api/ai/analyze*', async (route) => {
      analyzeCallCount += 1;
      const body = route.request().postDataJSON() as {
        kind?: string;
        question?: string;
        conversationHistory?: Array<{ role: string; content: string }>;
        context?: { metrics?: Array<{ id: string }> };
      };
      lastConversationHistoryLen = body?.conversationHistory?.length ?? 0;
      const metricIds = (body?.context?.metrics ?? []).slice(0, 2).map((m) => m.id);

      // Call 1 has a brief delay so the loading indicator is deterministically observable
      if (analyzeCallCount === 1) {
        await new Promise((resolve) => setTimeout(resolve, 180));
      }

      // Call 3 tests mid-flight profile switch cancellation (delayed response)
      if (analyzeCallCount === 3) {
        await new Promise((resolve) => setTimeout(resolve, 450));
        await route.fulfill({
          status: 200,
          contentType: 'application/json',
          body: JSON.stringify({
            mode: 'ai_live',
            provider: 'openai-compatible',
            model: 'deepseek-v4.1-flash-1017',
            latencyMs: 450,
            priority: 'low',
            summary: 'LEAKED_PUTRA_INFLIGHT_RESPONSE_SHOULD_BE_IGNORED',
            findings: [],
            actions: [],
            assumptions: [],
            limitations: [],
            suggestedQuestions: [],
            generatedAt: '2026-12-05T08:00:30Z',
          }),
        });
        return;
      }

      // Call 4 simulates provider fallback (e.g., 429 from upstream)
      if (analyzeCallCount === 4) {
        await route.fulfill({
          status: 200,
          contentType: 'application/json',
          body: JSON.stringify({
            mode: 'rule_fallback',
            provider: 'rule_fallback',
            fallbackReason: 'Batas permintaan layanan AI sementara tercapai (HTTP 429).',
            retryAfterSec: 10,
            priority: 'high',
            summary: 'Analisis berbasis aturan: proyeksi HPP naik dari Rp6.500 ke Rp6.900 per porsi.',
            findings: metricIds.length
              ? [{ title: 'Proyeksi Risiko', metricIds, reason: 'Dihitung deterministik oleh Risk Radar.' }]
              : [],
            actions: [{ type: 'open_ingredients', label: 'Konfirmasi harga pemasok', reason: 'Cek harga nyata.' }],
            assumptions: ['Harga jual tetap.'],
            limitations: ['Analisis Berbasis Aturan — layanan model AI sedang tidak tersedia.'],
            suggestedQuestions: [],
            generatedAt: '2026-12-05T08:01:00Z',
          }),
        });
        return;
      }

      // Call 5 simulates network/500 failure -> test error & retry recovery!
      if (analyzeCallCount === 5) {
        await route.fulfill({
          status: 500,
          contentType: 'application/json',
          body: JSON.stringify({
            error: { code: 'INTERNAL_SERVER_ERROR', message: 'Gangguan sementara server.', retryable: true },
          }),
        });
        return;
      }

      await route.fulfill({
        status: 200,
        contentType: 'application/json',
        body: JSON.stringify({
          mode: 'ai_live',
          provider: 'openai-compatible',
          model: 'deepseek-v4.1-flash-1017',
          latencyMs: 950,
          priority: 'medium',
          summary: `Jawaban AI #${analyzeCallCount} untuk: ${body?.question ?? 'analisis'}.`,
          findings: metricIds.length
            ? [{ title: 'Bukti Metrik', metricIds, reason: 'Mengacu langsung ke angka mesin bisnis.' }]
            : [],
          actions: [{ type: 'open_scenario', label: 'Buka Scenario Lab', reason: 'Uji opsi harga.' }],
          assumptions: ['Berdasarkan profil usaha aktif.'],
          limitations: ['Bukan jaminan keuntungan.'],
          suggestedQuestions: ['Bagaimana kalau saya menaikkan harga jual Rp1.000?'],
          generatedAt: '2026-12-05T08:00:00Z',
        }),
      });
    });

    const switchProfileInApp = async (targetBusinessId: string) => {
      const desktopSwitcher = page.locator('#desktop-profile-switcher');
      if (await desktopSwitcher.isVisible()) {
        await desktopSwitcher.selectOption(targetBusinessId);
      } else {
        await page.getByLabel('Ganti profil usaha').selectOption(targetBusinessId);
      }
    };

    await page.goto('/');
    await page.getByTestId('cta-demo-putra').click();

    // 1. Open AI Business Analyst & verify suggested questions + invalid empty submit guard
    await page.goto('/app/asisten');
    await expect(page.getByTestId('ai-suggested-questions')).toBeVisible();
    await scrollIntoViewClear(page.getByTestId('ai-submit-btn'));
    await page.getByTestId('ai-submit-btn').click();
    await expect(page.getByTestId('ai-input-error')).toContainText('Masukkan pertanyaan');

    // 2. Ask first question -> observe loading state -> MarginGuard AI live response #1 rendered (NO model name!)
    await dismissVisibleToasts(page);
    await page.getByTestId('ai-question-input').fill('Kenapa keuntungan saya menurun?');
    await scrollIntoViewClear(page.getByTestId('ai-submit-btn'));
    await page.getByTestId('ai-submit-btn').click();
    await expect(page.getByTestId('ai-loading-state')).toBeVisible();
    await expect(page.getByTestId('ai-chat-thread')).toContainText('Jawaban AI #1');
    await expect(page.getByTestId('ai-chat-thread')).toContainText('Analisis MarginGuard AI');
    await expect(page.getByTestId('ai-chat-thread')).not.toContainText('deepseek-v4.1-flash-1017');
    expect(lastConversationHistoryLen).toBe(0);

    // 3. Send follow-up question -> verify conversationHistory was passed!
    await dismissVisibleToasts(page);
    await page.getByTestId('ai-question-input').fill('Produk mana yang paling terdampak?');
    await scrollIntoViewClear(page.getByTestId('ai-submit-btn'));
    await page.getByTestId('ai-submit-btn').click();
    await expect(page.getByTestId('ai-chat-thread')).toContainText('Jawaban AI #2');
    expect(lastConversationHistoryLen).toBe(2);

    // 4. Switch profile in-app to Bu Rani -> Putra's chat thread is completely isolated (empty under Rani)!
    await switchProfileInApp('demo-rani');
    await expect(page.getByText('Belum ada percakapan pada profil ini')).toBeVisible();
    await expect(page.getByText('Jawaban AI #1')).toHaveCount(0);

    // 5. Switch back in-app to Putra -> Putra's chat still intact!
    await switchProfileInApp('demo-putra');
    await expect(page.getByTestId('ai-chat-thread')).toContainText('Jawaban AI #1');

    // 6. Mid-flight profile switch: send delayed request #3 on Putra, immediately switch to Rani -> no leak!
    await dismissVisibleToasts(page);
    await page.getByTestId('ai-question-input').fill('Permintaan saat berpindah profil');
    await scrollIntoViewClear(page.getByTestId('ai-submit-btn'));
    await page.getByTestId('ai-submit-btn').click();
    await switchProfileInApp('demo-rani');
    await page.waitForTimeout(550);
    await expect(page.getByText('Belum ada percakapan pada profil ini')).toBeVisible();
    await expect(page.getByText('LEAKED_PUTRA_INFLIGHT_RESPONSE_SHOULD_BE_IGNORED')).toHaveCount(0);

    // 7. Switch back to Putra -> Clear conversation with confirmation modal
    await switchProfileInApp('demo-putra');
    await expect(page.getByTestId('ai-chat-thread')).toContainText('Jawaban AI #1');
    await page.getByTestId('ai-clear-chat-btn').click();
    await page.getByTestId('confirm-clear-chat-btn').click();
    await expect(page.getByText('Belum ada percakapan pada profil ini')).toBeVisible();

    // 8. Open Risk Radar -> simulate +20% -> click "Jelaskan Risiko Ini" -> inline AI inside card + badge + collapsible AI detail (call #4)
    await page.goto('/app/risiko');
    await page.getByTestId('radar-simulate-shock-btn').click();
    await page.getByRole('button', { name: 'Jelaskan Risiko Ini' }).first().click();
    await expect(page.locator('[data-testid^="alert-ai-section-"]').first()).toBeVisible();
    await expect(page.getByTestId('ai-result-card')).toContainText(
      'Analisis Otomatis Sederhana'
    );
    await expect(page.locator('[data-testid^="badge-ai-explained-"]').first()).toContainText(
      'Sudah dijelaskan AI'
    );
    await expect(page.getByTestId('ai-result-details')).toHaveCount(0);
    await dismissVisibleToasts(page);
    await scrollIntoViewClear(page.getByTestId('ai-toggle-detail-btn'));
    await page.getByTestId('ai-toggle-detail-btn').click();
    await expect(page.getByTestId('ai-result-details')).toBeVisible();

    // 9. Open Simulator -> lock baseline -> click "Bandingkan dengan AI" -> HTTP 500 error (call #5) -> click Retry -> recovers to AI live (call #6)!
    await page.goto('/app/simulasi');
    await page.fill('#sim-base-vol', '60');
    await page.fill('#sim-base-opex', '50000');
    await page.getByTestId('btn-lock-baseline').click();
    await dismissVisibleToasts(page);
    await scrollIntoViewClear(page.getByTestId('btn-ai-compare-scenario'));
    await page.getByTestId('btn-ai-compare-scenario').click();
    await expect(page.getByTestId('ai-retry-btn')).toBeVisible();
    await dismissVisibleToasts(page);
    await scrollIntoViewClear(page.getByTestId('ai-retry-btn'));
    await page.getByTestId('ai-retry-btn').click();
    await expect(page.getByTestId('ai-result-card')).toContainText('Jawaban AI #6');

    // 10. Non-AI dashboard still works normally
    await page.goto('/app');
    await expect(page.getByTestId('kpi-revenue')).toBeVisible();

    expect(consoleErrors).toEqual([]);
  });

  test('Scenario A — Auth Guard, Cross-Page Consistency (Custom Ingredient -> Recipe -> Immutable Snapshot -> Purchase -> Risk Radar -> Simulator) & AI Cancel (Sections 7 & 8)', async ({
    page,
  }, testInfo) => {
    const consoleErrors: string[] = [];
    page.on('pageerror', (err) => consoleErrors.push(err.message));

    let aiCalls = 0;
    await page.route('**/api/ai/analyze*', async (route) => {
      aiCalls += 1;
      if (aiCalls === 1) {
        // Slow call to test explicit user cancellation button (ai-cancel-btn)
        await new Promise((r) => setTimeout(r, 1500));
      }
      const reqBody = route.request().postDataJSON() as {
        context?: { metrics?: Array<{ id: string }> };
      };
      const metricIds = (reqBody?.context?.metrics ?? []).slice(0, 2).map((m) => m.id);
      await route.fulfill({
        status: 200,
        contentType: 'application/json',
        body: JSON.stringify({
          mode: 'ai_live',
          provider: 'openai-compatible',
          model: 'deepseek-v4.1-flash-1017',
          latencyMs: 800,
          priority: 'low',
          summary: 'Analisis lintas halaman Nasi Ayam Spesial berhasil dengan metrik terbaru.',
          findings: metricIds.length
            ? [{ title: 'Metrik Profil Aktif', severity: 'info', metricIds, reason: 'Terverifikasi dari mesin bisnis.' }]
            : [],
          actions: [{ type: 'open_scenario', label: 'Buka Scenario Lab', reason: 'Simulasikan strategi.' }],
          assumptions: ['Data terkonfirmasi pengguna.'],
          limitations: ['Data hanya mencakup transaksi yang tercatat.'],
          suggestedQuestions: [],
          generatedAt: '2026-12-05T09:00:00Z',
        }),
      });
    });

    const isMobileProject = testInfo.project.name === 'mobile-chromium';

    // 1. Respect authentication guard on /onboarding, then enter via proper Mode Demo flow
    await page.goto('/onboarding');
    await expect(page).toHaveURL(/\/masuk\?next=%2Fonboarding/);
    await page.goto('/');
    await page.getByTestId('cta-demo-putra').click();
    await expect(page).toHaveURL(/\/app$/);

    // 2. Add custom ingredient (Daging Ayam Lokal, 1 kg = Rp40.000)
    await page.goto('/app/bahan');
    await page.getByTestId('btn-add-ingredient').click();
    await page.fill('#new-ing-name', 'Daging Ayam Lokal');
    await page.fill('#new-ing-qty', '1');
    await page.fill('#new-ing-price', '40000');
    await page.getByTestId('submit-new-ingredient').click();
    await expect(page.getByRole('heading', { name: 'Daging Ayam Lokal' })).toBeVisible();

    // 3. Add custom product (Nasi Ayam Spesial, sell Rp15.000, 0.1 kg Daging Ayam Lokal -> HPP Rp4.000)
    await page.goto('/app/produk');
    await page.getByTestId('btn-add-product').click();
    await page.fill('#prod-name', 'Nasi Ayam Spesial');
    await page.fill('#prod-sell', '15000');
    await page.fill('#prod-vol', '20');
    await page.getByLabel('Bahan baris 1').selectOption({ label: 'Daging Ayam Lokal (kg)' });
    await page.getByLabel('Takaran baris 1').fill('0.1');
    await page.getByTestId('submit-product-recipe').click();
    await expect(page.getByRole('heading', { name: 'Nasi Ayam Spesial' })).toBeVisible();
    const nasiCard = page
      .locator('main .space-y-4')
      .filter({ has: page.getByRole('heading', { name: 'Nasi Ayam Spesial', exact: true }) })
      .last();
    await expect(nasiCard.locator('[data-testid^="product-hpp-"]')).toHaveText('Rp4.000');

    // 4. Record sale for Nasi Ayam Spesial (10 porsi -> +Rp150.000 revenue, HPP snapshot Rp4.000)
    await page.goto('/app/keuangan');
    await page.getByTestId('btn-record-sale').click();
    await page.locator('#sale-prod').selectOption({ label: 'Nasi Ayam Spesial' });
    await page.fill('#sale-qty', '10');
    await page.getByTestId('submit-sale').click();
    const salesContainer = isMobileProject
      ? page.getByTestId('sales-mobile-cards')
      : page.locator('table');
    await expect(salesContainer).toContainText('Nasi Ayam Spesial');
    await expect(salesContainer.getByText('Rp4.000').first()).toBeVisible();

    // 5. Dashboard reflects Rp720.000 seeded + Rp150.000 new sale = Rp870.000 revenue
    await page.goto('/app');
    await expect(page.getByTestId('kpi-revenue')).toContainText('Rp870.000');

    // 6. Cross-page consistency: record new actual purchase for Daging Ayam Lokal (1 kg = Rp50.000)
    await page.goto('/app/bahan');
    const ayamLokalCard = page
      .locator('#ingredients-list-section > div')
      .filter({ has: page.getByRole('heading', { name: 'Daging Ayam Lokal', exact: true }) });
    await ayamLokalCard.locator('[data-testid^="btn-purchase-"]').click();
    await page.fill('#act-qty', '1');
    await page.fill('#act-total', '50000');
    await page.getByTestId('submit-price-action').click();

    // 6a. Products page HPP for Nasi Ayam Spesial updates to Rp5.000 (while Mi Ayam Komplit stays Rp6.500)!
    await page.goto('/app/produk');
    await expect(nasiCard.locator('[data-testid^="product-hpp-"]')).toHaveText('Rp5.000');
    await expect(page.getByTestId('product-hpp-prod-putra-mi-ayam')).toHaveText('Rp6.500');

    // 6b. Financials historical sale snapshot for Nasi Ayam Spesial STILL stays Rp4.000 (immutable!)
    await page.goto('/app/keuangan');
    await expect(salesContainer.getByText('Rp4.000').first()).toBeVisible();

    // 6c. Risk Radar generated actual_cost_update alert automatically for Daging Ayam Lokal!
    await page.goto('/app/risiko');
    await expect(page.getByText('Daging Ayam Lokal').first()).toBeVisible();

    // 7. Scenario Lab: select Nasi Ayam Spesial & lock baseline cleanly (20 * (15k - 5k) - 25k = Rp175.000)
    await page.goto('/app/simulasi');
    await page.locator('#sim-prod').selectOption({ label: 'Nasi Ayam Spesial' });
    await page.fill('#sim-base-vol', '20');
    await page.fill('#sim-base-opex', '25000');
    await page.getByTestId('btn-lock-baseline').click();
    await expect(page.getByTestId('baseline-operating-profit')).toHaveText('Rp175.000');

    // 8. AI Business Analyst: test explicit Cancel during slow AI call, then succeed on next query
    await page.goto('/app/asisten');
    await expect(page.getByTestId('ai-submit-btn')).toBeEnabled();
    await dismissVisibleToasts(page);
    await page.getByTestId('ai-question-input').fill('Bagaimana kondisi Nasi Ayam Spesial?');
    await scrollIntoViewClear(page.getByTestId('ai-submit-btn'));
    await page.getByTestId('ai-submit-btn').click();
    await expect(page.getByTestId('ai-cancel-btn')).toBeVisible();
    await scrollIntoViewClear(page.getByTestId('ai-cancel-btn'));
    await page.getByTestId('ai-cancel-btn').click();
    await expect(page.locator('main')).toContainText(
      'Permintaan analisis AI dibatalkan oleh pengguna.'
    );
    await expect(page.getByTestId('app-toast-stack')).toContainText(
      'Permintaan Asisten AI dibatalkan.'
    );

    await dismissVisibleToasts(page);
    await page.getByTestId('ai-question-input').fill('Bagaimana kondisi Nasi Ayam Spesial?');
    await scrollIntoViewClear(page.getByTestId('ai-submit-btn'));
    await page.getByTestId('ai-submit-btn').click();
    await expect(page.getByTestId('ai-chat-thread')).toContainText(
      'Analisis lintas halaman Nasi Ayam Spesial berhasil dengan metrik terbaru.'
    );

    expect(consoleErrors).toEqual([]);
  });

  test('Section 28 Competition Scenario 1 — Mi Ayam Putra (Sawi Manual, No Archive UX, Delete Confirm, Risk->Simulator Prefill, Chatbot Scope/History & Branding)', async ({
    page,
  }) => {
    const consoleErrors: string[] = [];
    page.on('pageerror', (err) => consoleErrors.push(err.message));

    let aiApiCalls = 0;
    await page.route('**/api/ai/analyze*', async (route) => {
      aiApiCalls += 1;
      const reqBody = route.request().postDataJSON() as {
        context?: { metrics?: Array<{ id: string }> };
      };
      const firstMetric = reqBody?.context?.metrics?.[0]?.id;
      await route.fulfill({
        status: 200,
        contentType: 'application/json',
        body: JSON.stringify({
          mode: 'ai_live',
          provider: 'gemini',
          model: 'gemini-3.5-flash-lite',
          latencyMs: 650,
          priority: 'high',
          summary:
            'Kenaikan harga jual Rp1.000 menjaga margin Mi Ayam Putra dengan volume minimal 51 porsi per hari.',
          findings: firstMetric
            ? [
                {
                  title: 'Perbandingan Kondisi Awal vs Opsi A',
                  severity: 'positive',
                  metricIds: [firstMetric],
                  reason: 'Perhitungan berasal langsung dari Decision Simulator MarginGuard.',
                },
              ]
            : [],
          actions: [
            {
              type: 'open_scenario',
              label: 'Tinjau Simulasi Solusi',
              reason: 'Pantau volume penjualan setelah penyesuaian harga.',
              priority: 'high',
            },
          ],
          assumptions: ['Asumsi volume harian diisi oleh pemilik usaha.'],
          limitations: ['Simulasi bukan jaminan permintaan pasar.'],
          suggestedQuestions: ['Berapa minimal penjualan agar keuntungan tetap sama?'],
          generatedAt: '2026-12-05T10:00:00Z',
        }),
      });
    });

    // 1. Open Putra profile & verify NO confusing archive UX exists
    await page.goto('/');
    await page.getByTestId('cta-demo-putra').click();
    await page.goto('/app/bahan');
    await expect(page.getByText(/Tampilkan bahan diarsipkan/i)).toHaveCount(0);

    // 2. Search "sawi" -> MUST NOT suggest Minyak Sawit/Minyak Goreng; shows honest unavailable notice!
    await page.getByTestId('btn-add-ingredient').click();
    await page.fill('#new-ing-name', 'sawi');
    await expect(page.getByTestId('catalog-suggestions')).toHaveCount(0);
    await expect(page.getByTestId('catalog-not-found-notice')).toContainText(
      'Harga sawi belum tersedia dalam data harga pangan'
    );
    await page.fill('#new-ing-name', 'Sawi Hijau');
    await page.fill('#new-ing-qty', '2');
    await page.fill('#new-ing-price', '20000');
    await expect(page.getByTestId('add-unit-price-preview')).toContainText('Rp10.000/kg');
    await page.getByTestId('submit-new-ingredient').click();
    await expect(page.getByRole('heading', { name: 'Sawi Hijau' })).toBeVisible();

    // 3. Delete confirmation modal + Cancel preserves ingredient
    await page.locator('[aria-label="Hapus bahan Sawi Hijau"]').click();
    await expect(page.getByText('Hapus bahan Sawi Hijau?')).toBeVisible();
    await page.getByRole('button', { name: 'Batal' }).click();
    await expect(page.getByRole('heading', { name: 'Sawi Hijau' })).toBeVisible();

    // 4. Risk Radar +20% shock -> expand Detail -> click "Simulasikan Solusi" -> Simulator prefills product & alert context!
    await page.goto('/app/risiko');
    await page.getByTestId('radar-simulate-shock-btn').click();
    await page.locator('[data-testid^="btn-toggle-alert-detail-"]').first().click();
    await expect(page.getByTestId('risk-impact-prod-putra-mi-ayam').first()).toContainText('Rp6.500 → Rp6.900');
    await page.getByRole('button', { name: 'Simulasikan Solusi' }).first().click();

    await expect(page).toHaveURL(/\/app\/simulasi\?productId=.*alertId=/);
    await expect(page.getByText(/Membawa Konteks Risiko dari Profit Risk Radar/)).toBeVisible();
    await page.fill('#sim-base-vol', '60');
    await page.fill('#sim-base-opex', '50000');
    await page.getByTestId('btn-lock-baseline').click();
    await page.getByTestId('btn-ai-compare-scenario').click();
    await expect(page.getByTestId('ai-result-card')).toContainText('Analisis MarginGuard AI');
    await expect(page.locator('main')).not.toContainText('gemini-3.5-flash-lite');

    // Save scenario then delete with confirmation modal
    await dismissVisibleToasts(page);
    await scrollIntoViewClear(page.getByTestId('btn-save-scenario'));
    await page.getByTestId('btn-save-scenario').click();
    await dismissVisibleToasts(page);
    const deleteScenarioBtn = page.locator('[data-testid^="btn-delete-scenario-"]').first();
    await scrollIntoViewClear(deleteScenarioBtn);
    await deleteScenarioBtn.click();
    await page.getByTestId('confirm-delete-scenario-btn').click();
    await expect(page.getByText('Riwayat Skenario Tersimpan (1)')).toHaveCount(0);

    // 5. Chatbot: local manual price ("Harga sawi berapa?") & out-of-scope ("Siapa presiden Indonesia?") spend 0 extra API calls!
    const callsBeforeLocal = aiApiCalls;
    await page.goto('/app/asisten');
    await page.getByTestId('ai-more-questions-btn').click();
    await expect(page.getByTestId('ai-categorized-questions')).toContainText('Kesehatan Usaha');
    await expect(page.getByTestId('ai-categorized-questions')).toContainText('Strategi dan Keputusan');

    // Enable optional conversation history persistence & verify closure toast
    await page.getByTestId('ai-history-persist-toggle').check();
    await expect(page.getByTestId('app-toast-stack')).toContainText(
      'Penyimpanan riwayat percakapan AI diaktifkan.'
    );
    await dismissVisibleToasts(page);
    // Collapse categorized panel before typing so composer sits clearly in view on mobile & desktop
    await page.getByTestId('ai-more-questions-btn').click();

    await page.getByTestId('ai-question-input').fill('Harga sawi berapa?');
    await scrollIntoViewClear(page.getByTestId('ai-submit-btn'));
    await page.getByTestId('ai-submit-btn').click();
    await expect(page.getByTestId('ai-chat-thread')).toContainText('Rp10.000/kg');
    await expect(page.getByTestId('ai-chat-thread')).toContainText('tidak terdapat dalam API harga pangan');

    await dismissVisibleToasts(page);
    await page.getByTestId('ai-question-input').fill('Siapa presiden Indonesia sekarang?');
    await scrollIntoViewClear(page.getByTestId('ai-submit-btn'));
    await page.getByTestId('ai-submit-btn').click();
    await expect(page.getByTestId('ai-chat-thread')).toContainText(
      'Saya dapat membantu menganalisis harga bahan, biaya produksi, keuntungan, dan keputusan usaha Anda.'
    );
    expect(aiApiCalls).toBe(callsBeforeLocal);

    // Reload preserves persisted history when toggle is ON
    await page.reload();
    await expect(page.getByTestId('ai-chat-thread')).toContainText('Rp10.000/kg');

    // Delete single conversation pair with confirmation modal
    await page.locator('[data-testid^="delete-chat-pair-"]').first().click();
    await page.getByTestId('confirm-delete-single-chat-btn').click();
    await expect(page.getByTestId('ai-chat-thread')).not.toContainText('Rp10.000/kg');
    await expect(page.getByTestId('ai-chat-thread')).toContainText('Saya dapat membantu menganalisis');

    // Verify Settings page hides raw model ID
    await page.goto('/app/pengaturan');
    await expect(page.locator('main')).not.toContainText('gemini-3.5-flash-lite');
    await expect(page.locator('main')).not.toContainText('deepseek-v4.1-flash-1017');

    expect(consoleErrors).toEqual([]);
  });

  test('Section 28 Competition Scenario 2 — Kedai Minuman Non-Putra (Gula Mapping, Unit Conversion, Custom Es Kopi Susu Recipe & Zero Chicken Suggestions)', async ({
    page,
  }) => {
    const consoleErrors: string[] = [];
    page.on('pageerror', (err) => consoleErrors.push(err.message));

    // 1. Enter non-Putra beverage UMKM profile via proper Demo Mode entry (Kedai Es Teh Bu Rani)
    await page.goto('/');
    await page.getByTestId('cta-demo-rani').click();
    await expect(page).toHaveURL(/\/app$/);
    await expect(page.getByTestId('demo-mode-banner')).toContainText('Kedai Es Teh Bu Rani');

    // 2. Add ingredients: Gula Pasir Khusus (1 kg Rp18.000 -> mapped to com_21) & Susu UHT (1 l Rp20.000 -> manual)
    await page.goto('/app/bahan');
    await page.getByTestId('btn-add-ingredient').click();
    await page.fill('#new-ing-name', 'Gula Pasir');
    await expect(page.getByTestId('catalog-suggestions')).toContainText('Gula Pasir Lokal');
    await page.getByTestId('catalog-suggestions').getByRole('button').first().click();
    await page.fill('#new-ing-name', 'Gula Pasir Khusus');
    await page.fill('#new-ing-qty', '1');
    await page.fill('#new-ing-price', '18000');
    await page.getByLabel(/Saya mengonfirmasi pemantauan otomatis/).check();
    await page.getByTestId('submit-new-ingredient').click();
    await expect(page.getByRole('heading', { name: 'Gula Pasir Khusus' })).toBeVisible();

    await page.getByTestId('btn-add-ingredient').click();
    await page.fill('#new-ing-name', 'Susu UHT Full Cream');
    await page.selectOption('#new-ing-unit', 'l');
    await page.fill('#new-ing-qty', '1');
    await page.fill('#new-ing-price', '20000');
    await page.getByTestId('submit-new-ingredient').click();
    await expect(page.getByRole('heading', { name: 'Susu UHT Full Cream' })).toBeVisible();

    // 3. Create 1-Portion Single-Unit Product: "Es Kopi Susu" (0.05 kg gula = Rp900 + 0.1 l susu = Rp2.000 + extra Rp1.100 = Rp4.000/porsi)
    await page.goto('/app/produk');
    await page.getByTestId('btn-add-product').click();
    await page.fill('#prod-name', 'Es Kopi Susu');
    await page.fill('#prod-sell', '12000');
    await page.fill('#prod-extra', '1100');
    await page.getByLabel('Bahan baris 1').selectOption({ label: 'Gula Pasir Khusus (kg)' });
    await page.getByLabel('Takaran baris 1').fill('0,05');
    await page.getByRole('button', { name: /\+ Tambah Bahan/ }).click();
    await page.getByLabel('Bahan baris 2').selectOption({ label: 'Susu UHT Full Cream (liter)' });
    await page.getByLabel('Takaran baris 2').fill('0,1');
    await page.getByTestId('submit-product-recipe').click();

    await expect(page.getByRole('heading', { name: 'Es Kopi Susu' })).toBeVisible();
    const kopiCard = page
      .locator('main .space-y-4')
      .filter({ has: page.getByRole('heading', { name: 'Es Kopi Susu', exact: true }) })
      .last();
    await expect(kopiCard.locator('[data-testid^="product-hpp-"]')).toHaveText('Rp4.000');

    // 4. Record 20 cups sale -> Bu Rani Rp200.000 seeded + Rp240.000 = Rp440.000
    await page.goto('/app/keuangan');
    await page.getByTestId('btn-record-sale').click();
    await page.locator('#sale-prod').selectOption({ label: 'Es Kopi Susu' });
    await page.fill('#sale-qty', '20');
    await page.getByTestId('submit-sale').click();
    await page.goto('/app');
    await expect(page.getByTestId('kpi-revenue')).toContainText('Rp440.000');

    // 5. AI Assistant categorized suggestions MUST NOT mention "ayam" for this beverage shop!
    await page.goto('/app/asisten');
    await page.getByTestId('ai-more-questions-btn').click();
    await expect(page.getByTestId('ai-categorized-questions')).not.toContainText(/harga ayam/i);

    // 6. Delete Product confirmation modal removes Es Kopi Susu cleanly while preserving existing menu
    await page.goto('/app/produk');
    await page.getByRole('button', { name: 'Hapus Es Kopi Susu' }).click();
    await page.getByTestId('confirm-delete-product-btn').click();
    await expect(page.getByRole('heading', { name: 'Es Kopi Susu' })).toHaveCount(0);

    expect(consoleErrors).toEqual([]);
  });
});
