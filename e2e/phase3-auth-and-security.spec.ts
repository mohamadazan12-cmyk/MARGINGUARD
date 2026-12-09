import fs from 'node:fs';
import path from 'node:path';
import { test, expect } from '@playwright/test';

const SCREENSHOT_DIR = path.resolve(process.cwd(), 'test-results/phase-3-screenshots');

test.describe('Phase 3 — Google OAuth Welcome Card, Dual Mode Landing, Privacy Disclosures & Responsive QA', () => {
  test.beforeAll(() => {
    fs.mkdirSync(SCREENSHOT_DIR, { recursive: true });
  });

  test('P3-E2E-01: Landing Google OAuth card + right spotlight + Mode Demo, /masuk full welcome card, legacy redirects, Privacy Policy & zero overflow', async ({
    page,
  }, testInfo) => {
    const consoleErrors: string[] = [];
    page.on('console', (msg) => {
      if (msg.type() === 'error') consoleErrors.push(msg.text());
    });
    page.on('pageerror', (err) => consoleErrors.push(err.message));

    // 1. Landing Page dual paths + preserved right spotlight card + Light/Dark header toggle
    await page.goto('/');
    await expect(page.getByTestId('landing-theme-toggle')).toBeVisible();
    await page.getByTestId('landing-theme-dark').click();
    await expect(page.locator('html')).toHaveAttribute('data-theme', 'dark');
    if (testInfo.project.name === 'desktop-chromium') {
      await page.waitForTimeout(520);
      await page.screenshot({
        path: path.join(SCREENSHOT_DIR, '01b-landing-dark-desktop.png'),
        fullPage: false,
      });
    }
    await page.getByTestId('landing-theme-light').click();
    await expect(page.locator('html')).toHaveAttribute('data-theme', 'light');
    await expect(page.getByTestId('landing-path-my-business')).toBeVisible();
    await expect(page.getByTestId('cta-google-login')).toBeVisible();
    await expect(page.getByTestId('cta-google-login')).toContainText('Lanjutkan dengan Google');
    await expect(page.getByText('Tiga Pertanyaan Utama Pemilik UMKM')).toBeVisible();
    await expect(page.getByTestId('landing-path-demo')).toBeVisible();
    await expect(page.getByTestId('cta-demo-putra')).toBeVisible();
    await expect(page.getByTestId('cta-demo-rani')).toBeVisible();

    if (testInfo.project.name === 'desktop-chromium') {
      await page.screenshot({
        path: path.join(SCREENSHOT_DIR, '01-landing-dual-mode-desktop.png'),
        fullPage: false,
      });
    }

    // Check updated Phase 3 Privacy Policy & AI Terms from Landing footer
    await page.getByTestId('landing-footer-privacy').click();
    const privText = page.getByTestId('privacy-policy-content');
    await expect(privText).toBeVisible();
    await expect(privText).toContainText('Supabase');
    await expect(privText).toContainText('Row Level Security');
    await expect(privText).not.toContainText(/100% aman/i);
    await page.getByTestId('close-privacy-policy-btn').click();

    await page.getByTestId('landing-footer-ai-terms').click();
    await expect(page.getByTestId('ai-terms-content')).toContainText('20 penggunaan/hari');
    await page.getByTestId('close-ai-terms-btn').click();

    // 2. Navigate to /masuk and verify passwordless Google welcome card
    await page.goto('/masuk');
    await page.waitForURL('**/masuk');
    await expect(page.getByTestId('login-form')).toBeVisible();
    await expect(page.getByRole('heading', { name: 'Selamat datang.' })).toBeVisible();
    await expect(page.getByTestId('submit-google-login-btn')).toContainText('Lanjutkan dengan Google');
    await expect(page.getByText('Tidak perlu membuat kata sandi baru.')).toBeVisible();

    if (testInfo.project.name === 'desktop-chromium') {
      await page.screenshot({
        path: path.join(SCREENSHOT_DIR, '02-login-page-desktop.png'),
        fullPage: false,
      });
    }

    // 3. Legacy password routes cleanly redirect to /masuk
    for (const legacyPath of ['/daftar', '/lupa-password', '/reset-password']) {
      await page.goto(legacyPath);
      await page.waitForURL('**/masuk');
      await expect(page.getByTestId('submit-google-login-btn')).toBeVisible();
    }

    // 4. Verify zero horizontal overflow across key mobile & desktop widths on /masuk
    if (testInfo.project.name === 'desktop-chromium') {
      for (const width of [360, 390, 768, 1280, 1440]) {
        await page.setViewportSize({ width, height: 844 });
        await page.goto('/masuk');
        const hasOverflow = await page.evaluate(
          () => document.documentElement.scrollWidth > window.innerWidth + 1
        );
        expect(hasOverflow, `Overflow on /masuk at ${width}px`).toBe(false);
      }
      await page.setViewportSize({ width: 1280, height: 800 });
    }

    expect(consoleErrors).toEqual([]);
  });

  test('P3-E2E-02: Mode Demo works without login, Riwayat Pembelian + QRIS + RiskRadar compact card & interactive coverage + Settings Google Account card all function smoothly', async ({
    page,
  }, testInfo) => {
    const consoleErrors: string[] = [];
    page.on('console', (msg) => {
      if (msg.type() === 'error') consoleErrors.push(msg.text());
    });

    await page.goto('/');
    await page.getByTestId('cta-demo-rani').click();
    await page.waitForURL('**/app');
    await expect(page.getByTestId('demo-mode-banner')).toBeVisible();

    // Check Riwayat Pembelian tab & hidden-by-default table on Bahan & Pembelian
    await page.goto('/app/bahan');
    await page.getByTestId('tab-purchase-history').click();
    await expect(page.getByTestId('purchase-history-section')).toBeVisible();
    await expect(page.getByTestId('purchase-history-table')).toHaveCount(0);
    await page.getByTestId('btn-toggle-purchase-table').click();
    await expect(page.getByTestId('purchase-history-table')).toBeVisible();

    if (testInfo.project.name === 'desktop-chromium') {
      await page.screenshot({
        path: path.join(SCREENSHOT_DIR, '04-riwayat-pembelian-desktop.png'),
        fullPage: false,
      });
    }

    // Check Risk Radar interactive coverage pills + compact alert card
    await page.goto('/app/risiko');
    await page.getByTestId('coverage-pill-direct').click();
    await expect(page.getByTestId('coverage-detail-panel')).toContainText('Pantau Harga Pasar');
    await page.getByTestId('radar-simulate-shock-btn').click();
    await expect(page.locator('[data-testid^="alert-detail-panel-"]')).toHaveCount(0);

    if (testInfo.project.name === 'desktop-chromium') {
      await page.screenshot({
        path: path.join(SCREENSHOT_DIR, '05-risk-radar-compact-coverage-desktop.png'),
        fullPage: false,
      });
    }

    // Check Settings Account & Security card in guest/demo mode -> Google CTA (and ZERO duplicate Profil Usaha form!)
    await page.goto('/app/pengaturan');
    await expect(page.getByTestId('settings-account-card')).toBeVisible();
    await expect(page.getByTestId('settings-login-btn')).toContainText('Lanjutkan dengan Google');
    await expect(page.getByTestId('business-profile-form')).toHaveCount(0);

    // Check dedicated Profil Usaha menu & page (desktop sidebar / mobile Lainnya + PIHPS province selector!)
    if (testInfo.project.name === 'desktop-chromium') {
      await page.locator('aside[aria-label="Navigasi utama"]').getByRole('link', { name: 'Profil Usaha' }).click();
    } else {
      await page.getByRole('button', { name: 'Menu navigasi lainnya' }).click();
      await page.getByRole('dialog', { name: 'Menu navigasi lainnya' }).getByRole('button', { name: 'Profil Usaha', exact: true }).click();
    }
    await page.waitForURL('**/app/profil-usaha');
    await expect(page.getByTestId('business-profile-page')).toBeVisible();
    await expect(page.locator('#set-name')).toBeVisible();
    await expect(page.locator('#set-type')).toBeVisible();
    await expect(page.locator('#set-loc')).toBeVisible();
    await expect(page.locator('#set-target')).toBeVisible();
    // Verify province dropdown loads PIHPS provinces cleanly (regression for StrictMode abort race)
    await expect
      .poll(async () => page.locator('#set-region option').count(), { timeout: 15_000 })
      .toBeGreaterThan(20);
    await page.locator('#set-region').selectOption('Jawa Barat');
    await page.getByTestId('btn-save-business-profile').click();
    await expect(page.getByTestId('app-toast').first()).toBeVisible();

    if (testInfo.project.name === 'desktop-chromium') {
      await page.screenshot({
        path: path.join(SCREENSHOT_DIR, '06-settings-account-card-desktop.png'),
        fullPage: false,
      });
    }

    expect(consoleErrors).toEqual([]);
  });

  test('P31-E2E-03: PWA assets (/manifest.webmanifest, /sw.js, /offline.html), Notification Settings + Bell Center simulation, all 6 responsive viewports & all 10 palettes (Light + Dark)', async ({
    page,
    request,
  }, testInfo) => {
    const consoleErrors: string[] = [];
    page.on('console', (msg) => {
      if (msg.type() === 'error') consoleErrors.push(msg.text());
    });
    page.on('pageerror', (err) => consoleErrors.push(err.message));

    // 1. Verify PWA static assets serve cleanly
    const manifestRes = await request.get('/manifest.webmanifest');
    expect(manifestRes.status()).toBe(200);
    const manifestJson = await manifestRes.json();
    expect(manifestJson.name).toBe('MarginGuard');
    expect(manifestJson.display).toBe('standalone');

    const swRes = await request.get('/sw.js');
    expect(swRes.status()).toBe(200);
    expect(await swRes.text()).toContain("pathname.startsWith('/api/')");

    const offlineRes = await request.get('/offline.html');
    expect(offlineRes.status()).toBe(200);
    expect(await offlineRes.text()).toContain('MarginGuard');

    // 2. Enter Mode Demo Putra & test PWA card + Notification Settings + Bell Center
    await page.goto('/');
    await page.getByTestId('cta-demo-putra').click();
    await page.waitForURL('**/app');
    await page.goto('/app/pengaturan');

    await expect(page.getByTestId('pwa-install-card')).toBeVisible();
    await expect(page.getByTestId('notification-settings-card')).toBeVisible();

    // Trigger clearly labeled Mode Demo in-app simulation -> verify Bell badge + popover + mark all read
    const visibleBellBtn = page.locator('[data-testid="btn-notification-bell"]:visible');
    const visibleBellBadge = page.locator('[data-testid="notification-bell-badge"]:visible');
    await page.getByTestId('btn-demo-simulate-notification').click();
    await expect(visibleBellBadge).toHaveText('1');
    await visibleBellBtn.click();
    const visiblePopover = page.locator('[data-testid="notification-center-popover"]:visible');
    await expect(visiblePopover).toBeVisible();
    await expect(visiblePopover).toContainText('Simulasi');
    await page.locator('[data-testid="btn-mark-all-notifications-read"]:visible').click();
    await expect(visibleBellBadge).toHaveCount(0);

    // 3. Test all 6 responsive widths (360, 390, 768, 1024, 1280, 1440) + all 10 palettes in Light & Dark Mode
    if (testInfo.project.name === 'desktop-chromium') {
      const palettes = [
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
      ];
      for (const mode of ['light', 'dark'] as const) {
        await page.getByTestId(`theme-mode-${mode}`).click();
        await expect(page.locator('html')).toHaveAttribute('data-theme', mode);
        for (const palette of palettes) {
          await page.getByTestId(`palette-card-${palette}`).click();
          await expect(page.locator('html')).toHaveAttribute('data-palette', palette);
        }
      }
      // Restore default palette & light mode
      await page.getByTestId('theme-mode-light').click();
      await page.getByTestId('palette-card-ink-cobalt').click();

      for (const width of [360, 390, 768, 1024, 1280, 1440]) {
        await page.setViewportSize({ width, height: 844 });
        for (const route of ['/app/pengaturan', '/app/asisten']) {
          await page.goto(route);
          const hasOverflow = await page.evaluate(
            () => document.documentElement.scrollWidth > window.innerWidth + 1
          );
          expect(hasOverflow, `Horizontal overflow on ${route} at ${width}px`).toBe(false);
        }
      }
      await page.setViewportSize({ width: 1280, height: 800 });
    }

    expect(consoleErrors).toEqual([]);
  });
});
