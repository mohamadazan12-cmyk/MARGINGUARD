import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { fireEvent, render, screen, waitFor } from '@testing-library/react';
import { MemoryRouter, Route, Routes } from 'react-router-dom';
import { AuthProvider, type AuthContextValue } from '../auth/AuthProvider';
import { AppProvider } from '../app/AppProvider';
import { AppShell } from '../app/AppShell';
import { PwaInstallCard } from '../components/PwaInstallCard';
import { NotificationSettingsCard } from '../components/NotificationSettingsCard';
import { NotificationBellCenter } from '../components/NotificationBellCenter';
import { AiAnalystPage } from '../pages/AiAnalystPage';
import { createInitialAppState, PUTRA_BUSINESS_ID } from '../repositories/demoSeeds';
import { createLocalBusinessState } from '../repositories/useCases';
import type { PersistedAppState } from '../domain/types';
import type { AppStateRepository } from '../repositories/types';
import * as apiClient from '../services/apiClient';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);
const FRONTEND_PUBLIC_DIR = path.resolve(__dirname, '../../public');

class MemoryRepo implements AppStateRepository {
  constructor(private state: PersistedAppState) {}
  load() {
    return { state: this.state, quarantinedNotice: null };
  }
  save(next: PersistedAppState) {
    this.state = next;
  }
  clearQuarantine() {}
}

afterEach(() => {
  vi.restoreAllMocks();
});

describe('Phase 3.1 — PWA Manifest, Icons, Offline Page & Security-Safe Service Worker (Section 3, 15D)', () => {
  it('ships valid manifest.webmanifest with standalone mode, MarginGuard branding, and 192/512/maskable icons', () => {
    const manifestPath = path.join(FRONTEND_PUBLIC_DIR, 'manifest.webmanifest');
    expect(fs.existsSync(manifestPath)).toBe(true);

    const manifest = JSON.parse(fs.readFileSync(manifestPath, 'utf8'));
    expect(manifest.name).toBe('MarginGuard');
    expect(manifest.short_name).toBe('MarginGuard');
    expect(manifest.display).toBe('standalone');
    expect(manifest.start_url).toBe('/?source=pwa');
    expect(manifest.scope).toBe('/');

    const sizes = manifest.icons.map((i: { sizes: string; purpose?: string }) => `${i.sizes}:${i.purpose ?? 'any'}`);
    expect(sizes).toContain('192x192:any');
    expect(sizes).toContain('512x512:any');
    expect(sizes).toContain('512x512:maskable');

    // Every declared icon PNG actually exists on disk
    for (const icon of manifest.icons as Array<{ src: string }>) {
      const iconFile = path.join(FRONTEND_PUBLIC_DIR, icon.src.replace(/^\//, ''));
      expect(fs.existsSync(iconFile)).toBe(true);
      expect(fs.statSync(iconFile).size).toBeGreaterThan(1000);
    }

    // Apple touch icon & informative offline.html exist
    expect(fs.existsSync(path.join(FRONTEND_PUBLIC_DIR, 'icons/apple-touch-icon-180.png'))).toBe(true);
    const offlineHtml = fs.readFileSync(path.join(FRONTEND_PUBLIC_DIR, 'offline.html'), 'utf8');
    expect(offlineHtml).toContain('MarginGuard');
    expect(offlineHtml).toContain('offline');
  });

  it('enforces strict Service Worker cache isolation (never caches /api, /auth, Authorization, or private data)', () => {
    const swPath = path.join(FRONTEND_PUBLIC_DIR, 'sw.js');
    expect(fs.existsSync(swPath)).toBe(true);
    const sw = fs.readFileSync(swPath, 'utf8');

    expect(sw).toContain("pathname.startsWith('/api/')");
    expect(sw).toContain("pathname.startsWith('/auth/')");
    expect(sw).toContain("request.headers.has('authorization')");
    expect(sw).toContain('CLEAR_RUNTIME_CACHES');
    expect(sw).toContain('SKIP_WAITING');
    expect(sw).toContain("self.addEventListener('push'");
    expect(sw).toContain("self.addEventListener('notificationclick'");
    // Anti-open-redirect guard inside notificationclick
    expect(sw).toContain("trimmed.startsWith('/app')");
  });

  it('hides Instal MarginGuard button when beforeinstallprompt is unavailable and renders honest Android & iOS guides', () => {
    render(<PwaInstallCard />);
    expect(screen.getByTestId('pwa-install-card')).toBeTruthy();
    // Must NEVER display a broken install button when browser does not emit beforeinstallprompt
    expect(screen.queryByTestId('btn-install-pwa')).toBeNull();
    expect(screen.getByText(/Panduan Android/i)).toBeTruthy();
    expect(screen.getByText(/Panduan iOS/i)).toBeTruthy();
    expect(screen.getByText(/Token login, data keuangan usaha/i)).toBeTruthy();
  });
});

describe('Phase 3.1 — Notification Settings & Notification Bell Center UI (Section 6, 15E)', () => {
  it('renders clearly labeled Simulation control in Mode Demo and delivers in-app simulated alert to Bell Center (never real device push)', async () => {
    vi.spyOn(apiClient, 'fetchNotificationConfig').mockResolvedValue({
      pushConfigured: false,
      vapidPublicKey: null,
    });

    const demoState = {
      ...createInitialAppState('2026-12-08'),
      activeBusinessId: PUTRA_BUSINESS_ID,
    };
    render(
      <AuthProvider initialAuthOverride={{ isSupabaseConfigured: false, isAuthenticated: false }}>
        <AppProvider repository={new MemoryRepo(demoState)} cloudRepository={null}>
          <MemoryRouter initialEntries={['/app/pengaturan']}>
            <NotificationBellCenter />
            <NotificationSettingsCard />
          </MemoryRouter>
        </AppProvider>
      </AuthProvider>
    );

    expect(screen.getByText(/Mode Demo — Simulasi/i)).toBeTruthy();
    // Mode Demo must NEVER show real device push activation button
    expect(screen.queryByTestId('btn-enable-push')).toBeNull();

    const simBtn = screen.getByTestId('btn-demo-simulate-notification');
    fireEvent.click(simBtn);

    // Bell badge updates to 1 unread
    await waitFor(() => {
      expect(screen.getByTestId('notification-bell-badge').textContent).toBe('1');
    });

    // Open bell popover -> displays Simulasi badge -> mark all read clears badge
    fireEvent.click(screen.getByTestId('btn-notification-bell'));
    expect(screen.getByTestId('notification-center-popover')).toBeTruthy();
    expect(screen.getByText(/Peringatan Harga Bahan \(Simulasi\)/i)).toBeTruthy();

    fireEvent.click(screen.getByTestId('btn-mark-all-notifications-read'));
    await waitFor(() => {
      expect(screen.queryByTestId('notification-bell-badge')).toBeNull();
    });
  });

  it('shows device push activation & category toggles for authenticated cloud business WITHOUT auto-requesting Notification permission on mount', async () => {
    const requestPermissionMock = vi.fn().mockResolvedValue('granted');
    Object.defineProperty(window, 'Notification', {
      configurable: true,
      value: {
        permission: 'default',
        requestPermission: requestPermissionMock,
      },
    });
    Object.defineProperty(window, 'PushManager', {
      configurable: true,
      value: function MockPushManager() {},
    });

    vi.spyOn(apiClient, 'fetchNotificationConfig').mockResolvedValue({
      pushConfigured: true,
      vapidPublicKey: 'BEl62iUYgUivxIkv69yViEuiBIa-Ib9-SkvMeAtA3LFgDzkrxZJjSgSnfckjBJuBkr3qBUYIHBQFLXYp5Nksh8U',
    });
    vi.spyOn(apiClient, 'fetchNotificationsFeed').mockResolvedValue({
      items: [],
      unreadCount: 0,
      preferences: {
        userId: 'user-cloud-1',
        businessId: '11111111-1111-4111-8111-111111111111',
        pushEnabled: false,
        priceAlertEnabled: true,
        hppRiskEnabled: true,
        marginRiskEnabled: true,
        cooldownHours: 12,
        updatedAt: '2026-12-08T00:00:00Z',
      },
      activeDeviceCount: 0,
      pushConfigured: true,
    });

    const baseState = createInitialAppState('2026-12-08');
    const created = createLocalBusinessState(baseState, {
      name: 'Warung Cloud Uji',
      type: 'Warung Nasi',
      referenceRegion: {
        level: 'province',
        key: 'prov:14',
        name: 'Jawa Tengah',
        parentProvince: null,
      },
      targetMarginPct: 40,
    });
    const cloudBiz = { ...created.business, id: '11111111-1111-4111-8111-111111111111' };
    const cloudState: PersistedAppState = {
      ...created.nextState,
      activeBusinessId: cloudBiz.id,
      businesses: created.nextState.businesses.map((b) =>
        b.id === created.business.id ? cloudBiz : b
      ),
    };

    const cloudRepoMock = {
      loadAccountBundle: vi.fn().mockResolvedValue({
        profile: { id: 'user-cloud-1', fullName: 'Owner Uji', email: 'owner@test.id' },
        aiExternalConsent: false,
        business: cloudBiz,
        ingredients: [],
        priceEntries: [],
        products: [],
        sales: [],
        cashflows: [],
        scenarios: [],
      }),
      syncBusinessState: vi.fn().mockResolvedValue(undefined),
    };

    const authOverride: Partial<AuthContextValue> = {
      isSupabaseConfigured: true,
      isAuthenticated: true,
      user: { id: 'user-cloud-1', email: 'owner@test.id' } as AuthContextValue['user'],
    };

    render(
      <AuthProvider initialAuthOverride={authOverride}>
        <AppProvider repository={new MemoryRepo(cloudState)} cloudRepository={cloudRepoMock as never}>
          <MemoryRouter initialEntries={['/app/pengaturan']}>
            <NotificationSettingsCard />
          </MemoryRouter>
        </AppProvider>
      </AuthProvider>
    );

    await waitFor(() => {
      expect(screen.getByTestId('btn-enable-push')).toBeTruthy();
    });
    expect(screen.getByTestId('btn-send-test-notification')).toBeTruthy();
    expect(screen.getByTestId('toggle-pref-price')).toBeTruthy();
    expect(screen.getByTestId('toggle-pref-hpp')).toBeTruthy();
    expect(screen.getByTestId('toggle-pref-margin')).toBeTruthy();

    // Critical Section 6 requirement: Notification.requestPermission MUST NEVER fire automatically on mount!
    expect(requestPermissionMock).not.toHaveBeenCalled();
  });
});

describe('Phase 3.1 — AI Mode Demo Quota UI (Section 9)', () => {
  it('renders remaining Mode Demo quota (3 dari 5) cleanly and displays exact exhausted text + Google sign-in CTA when 0/5', async () => {
    const fetchSpy = vi.spyOn(apiClient, 'fetchAiHealth').mockResolvedValueOnce({
      enabled: true,
      configured: true,
      providerMode: 'gemini',
      status: 'available',
      model: 'gemini-2.5-flash',
      lastVerifiedAt: '2026-12-08T01:00:00Z',
      lastLatencyMs: 120,
      lastErrorCode: null,
      dataPolicy: 'demo_only',
      userQuota: {
        used: 2,
        limit: 5,
        remaining: 3,
        resetAtLabel: '00.00 WIB',
        timezone: 'Asia/Jakarta',
        dayKey: '2026-12-08',
        scope: 'demo_session',
        scopeNote: 'Kuota harian khusus Mode Demo.',
      },
    });

    const demoState = {
      ...createInitialAppState('2026-12-08'),
      activeBusinessId: PUTRA_BUSINESS_ID,
    };

    const firstRender = render(
      <AuthProvider initialAuthOverride={{ isSupabaseConfigured: true, isAuthenticated: false }}>
        <AppProvider repository={new MemoryRepo(demoState)} cloudRepository={null}>
          <MemoryRouter initialEntries={['/app/asisten-ai']}>
            <AiAnalystPage />
          </MemoryRouter>
        </AppProvider>
      </AuthProvider>
    );

    await waitFor(() => {
      expect(screen.getByText(/Sisa penggunaan AI hari ini: 3 dari 5\./i)).toBeTruthy();
    });
    expect(screen.getByTestId('ai-quota-counter').textContent).toContain('2/5');
    firstRender.unmount();

    // Now simulate exhausted 5/5 Mode Demo quota
    fetchSpy.mockResolvedValueOnce({
      enabled: true,
      configured: true,
      providerMode: 'gemini',
      status: 'available',
      model: 'gemini-2.5-flash',
      lastVerifiedAt: '2026-12-08T01:00:00Z',
      lastLatencyMs: 120,
      lastErrorCode: null,
      dataPolicy: 'demo_only',
      userQuota: {
        used: 5,
        limit: 5,
        remaining: 0,
        resetAtLabel: '00.00 WIB',
        timezone: 'Asia/Jakarta',
        dayKey: '2026-12-08',
        scope: 'demo_session',
        scopeNote: 'Kuota harian khusus Mode Demo.',
      },
    });

    render(
      <AuthProvider initialAuthOverride={{ isSupabaseConfigured: true, isAuthenticated: false }}>
        <AppProvider repository={new MemoryRepo(demoState)} cloudRepository={null}>
          <MemoryRouter initialEntries={['/app/asisten-ai']}>
            <AiAnalystPage />
          </MemoryRouter>
        </AppProvider>
      </AuthProvider>
    );

    await waitFor(() => {
      expect(
        screen.getByText(
          /Kuota AI Mode Demo hari ini telah habis\. Anda tetap dapat menggunakan fitur analisis dan simulasi MarginGuard\./i
        )
      ).toBeTruthy();
    });
    expect(screen.getByTestId('ai-demo-google-login-btn')).toBeTruthy();
    // Must NEVER make a misleading promise that real accounts have live AI when policy is demo_only!
    expect(screen.queryByText(/AI tanpa batas/i)).toBeNull();
  });

  it('shows live cooldown countdown banner and disables send button when AI returns 503/unavailable with retryAfterSec', async () => {
    vi.spyOn(apiClient, 'fetchAiHealth').mockResolvedValue({
      enabled: true,
      configured: true,
      providerMode: 'gemini',
      status: 'available',
      model: 'gemini-2.5-flash',
      lastVerifiedAt: '2026-12-08T01:00:00Z',
      lastLatencyMs: 120,
      lastErrorCode: null,
      dataPolicy: 'production',
      userQuota: {
        used: 1,
        limit: 5,
        remaining: 4,
        resetAtLabel: '00.00 WIB',
        timezone: 'Asia/Jakarta',
        dayKey: '2026-12-08',
        scope: 'demo_session',
        scopeNote: 'Kuota harian khusus Mode Demo.',
      },
    });

    vi.spyOn(apiClient, 'requestAiAnalysis').mockResolvedValue({
      mode: 'rule_fallback',
      provider: 'gemini',
      model: undefined,
      fallbackReason:
        'Asisten AI sedang sibuk sementara. Anda masih dapat menggunakan analisis otomatis MarginGuard.',
      retryAfterSec: 30,
      priority: 'medium',
      summary: 'Ringkasan analisis otomatis sementara.',
      findings: [],
      actions: [],
      assumptions: ['Analisis otomatis lokal.'],
      limitations: ['Model AI sedang sibuk.'],
      suggestedQuestions: [],
      generatedAt: '2026-12-08T02:05:00Z',
    });

    const demoState = {
      ...createInitialAppState('2026-12-08'),
      activeBusinessId: PUTRA_BUSINESS_ID,
    };

    render(
      <AuthProvider initialAuthOverride={{ isSupabaseConfigured: true, isAuthenticated: false }}>
        <AppProvider repository={new MemoryRepo(demoState)} cloudRepository={null}>
          <MemoryRouter initialEntries={['/app/asisten']}>
            <AiAnalystPage />
          </MemoryRouter>
        </AppProvider>
      </AuthProvider>
    );

    await waitFor(() => {
      expect(screen.getByTestId('ai-question-input')).toBeTruthy();
    });

    fireEvent.change(screen.getByTestId('ai-question-input'), {
      target: { value: 'Produk mana yang paling menguntungkan?' },
    });
    fireEvent.click(screen.getByTestId('ai-submit-btn'));

    await waitFor(() => {
      expect(screen.getByTestId('ai-cooldown-banner')).toBeTruthy();
    });
    expect(screen.getByTestId('ai-cooldown-banner').textContent).toMatch(/30 detik|29 detik/);
    expect((screen.getByTestId('ai-submit-btn') as HTMLButtonElement).disabled).toBe(true);
    expect(screen.getByTestId('ai-submit-btn').textContent).toMatch(/Tunggu (30|29) dtk/);
  });

  it('shows clear closure toast notifications for AI live success, rule_fallback warning, and network error', async () => {
    vi.spyOn(apiClient, 'fetchAiHealth').mockResolvedValue({
      enabled: true,
      configured: true,
      providerMode: 'gemini',
      providerLabel: 'Google Gemini API',
      model: 'gemini-3.5-flash-lite',
      status: 'available',
      providerReachable: true,
      lastVerifiedAt: '2026-12-08T02:00:00Z',
      lastLatencyMs: 250,
      lastErrorCode: null,
      message: 'Asisten AI MarginGuard aktif.',
      dataPolicy: 'production',
      userQuota: {
        used: 0,
        limit: 5,
        remaining: 5,
        resetAtLabel: '00.00 WIB',
        timezone: 'Asia/Jakarta',
        dayKey: '2026-12-08',
        scope: 'demo_session',
        scopeNote: 'Kuota harian khusus Mode Demo.',
      },
    });

    const aiSpy = vi.spyOn(apiClient, 'requestAiAnalysis');
    aiSpy.mockResolvedValueOnce({
      mode: 'ai_live',
      provider: 'gemini',
      model: 'gemini-3.5-flash-lite',
      priority: 'low',
      summary: 'Margin usaha cukup sehat.',
      findings: [
        {
          title: 'HPP stabil',
          reason: 'Harga bahan utama belum berubah signifikan minggu ini.',
          metricIds: [],
        },
      ],
      actions: [],
      assumptions: ['Volume penjualan normal.'],
      limitations: [],
      suggestedQuestions: [],
      cacheHit: false,
      generatedAt: '2026-12-08T02:10:00Z',
    });

    const demoState = {
      ...createInitialAppState('2026-12-08'),
      activeBusinessId: PUTRA_BUSINESS_ID,
    };

    const { unmount } = render(
      <AuthProvider initialAuthOverride={{ isSupabaseConfigured: true, isAuthenticated: false }}>
        <AppProvider repository={new MemoryRepo(demoState)} cloudRepository={null}>
          <MemoryRouter initialEntries={['/app/asisten']}>
            <Routes>
              <Route path="/app" element={<AppShell />}>
                <Route path="asisten" element={<AiAnalystPage />} />
              </Route>
            </Routes>
          </MemoryRouter>
        </AppProvider>
      </AuthProvider>
    );

    await waitFor(() => {
      expect(screen.getByTestId('ai-question-input')).toBeTruthy();
    });

    // 1. Live AI success -> success toast + compact summary with "Lihat Lebih Lanjut" toggle
    fireEvent.change(screen.getByTestId('ai-question-input'), {
      target: { value: 'Bagaimana kondisi keuntungan saya bulan ini?' },
    });
    fireEvent.click(screen.getByTestId('ai-submit-btn'));

    await waitFor(() => {
      const toasts = screen.getAllByTestId('app-toast');
      expect(
        toasts.some(
          (t) =>
            t.getAttribute('data-tone') === 'success' &&
            t.textContent?.includes('Jawaban Asisten AI selesai')
        )
      ).toBe(true);
    });

    // Detailed findings start collapsed so user reads the summary first without scrolling up
    expect(screen.getByTestId('ai-latest-answer')).toBeTruthy();
    expect(screen.queryByTestId('ai-result-details')).toBeNull();
    const toggleDetailBtn = screen.getByTestId('ai-toggle-detail-btn');
    expect(toggleDetailBtn.textContent).toContain('Lihat Lebih Lanjut');
    fireEvent.click(toggleDetailBtn);
    expect(screen.getByTestId('ai-result-details').textContent).toContain('HPP stabil');
    expect(toggleDetailBtn.textContent).toContain('Tutup Rincian');
    fireEvent.click(toggleDetailBtn);
    expect(screen.queryByTestId('ai-result-details')).toBeNull();

    // 2. Network/server error -> error toast
    aiSpy.mockRejectedValueOnce(new Error('Koneksi ke server AI terputus.'));
    fireEvent.change(screen.getByTestId('ai-question-input'), {
      target: { value: 'Produk apa yang paling rawan rugi?' },
    });
    fireEvent.click(screen.getByTestId('ai-submit-btn'));

    await waitFor(() => {
      const toasts = screen.getAllByTestId('app-toast');
      expect(
        toasts.some(
          (t) =>
            t.getAttribute('data-tone') === 'error' &&
            t.textContent?.includes('Koneksi ke server AI terputus.')
        )
      ).toBe(true);
    });

    // 3. Fallback response -> warning toast
    aiSpy.mockResolvedValueOnce({
      mode: 'rule_fallback',
      provider: 'gemini',
      priority: 'medium',
      summary: 'Ringkasan otomatis sementara.',
      findings: [],
      actions: [],
      assumptions: [],
      limitations: [],
      suggestedQuestions: [],
      generatedAt: '2026-12-08T02:11:00Z',
    });
    fireEvent.change(screen.getByTestId('ai-question-input'), {
      target: { value: 'Apa saran hemat biaya produksi?' },
    });
    fireEvent.click(screen.getByTestId('ai-submit-btn'));

    await waitFor(() => {
      const toasts = screen.getAllByTestId('app-toast');
      expect(
        toasts.some(
          (t) =>
            t.getAttribute('data-tone') === 'warning' &&
            t.textContent?.includes('Analisis Otomatis Sederhana')
        )
      ).toBe(true);
    });

    unmount();
  });
});
