import { describe, expect, it, vi } from 'vitest';
import { fireEvent, render, screen, waitFor } from '@testing-library/react';
import { MemoryRouter, Route, Routes } from 'react-router-dom';
import { AuthProvider, type AuthContextValue } from '../auth/AuthProvider';
import { AppProvider, useApp } from '../app/AppProvider';
import { AppRoutes } from '../app/App';
import { LoginPage } from '../pages/auth/LoginPage';
import { LandingPage } from '../pages/LandingPage';
import { OnboardingPage } from '../pages/OnboardingPage';
import { BusinessProfilePage } from '../pages/BusinessProfilePage';
import { SettingsPage } from '../pages/SettingsPage';
import { clearApiGetCache, fetchMarketRegions } from '../services/apiClient';
import { sanitizeRedirectPath } from '../lib/supabaseClient';
import {
  detectLegacyLocalBusinesses,
  removeImportedLegacyBusiness,
} from '../repositories/legacyMigration';
import { LocalStorageAppRepository, STORAGE_KEY } from '../repositories/localStorageRepository';
import { createInitialAppState, PUTRA_BUSINESS_ID } from '../repositories/demoSeeds';
import { createLocalBusinessState, addIngredientWithInitialPriceState } from '../repositories/useCases';
import type { PersistedAppState } from '../domain/types';
import type { AppStateRepository } from '../repositories/types';
import type {
  CloudAccountBundle,
  SupabaseBusinessRepository,
} from '../repositories/supabaseRepository';

class MemoryStorage {
  private map = new Map<string, string>();
  getItem(key: string) {
    return this.map.get(key) ?? null;
  }
  setItem(key: string, value: string) {
    this.map.set(key, value);
  }
  removeItem(key: string) {
    this.map.delete(key);
  }
}

class MemoryRepo implements AppStateRepository {
  savedSnapshots: PersistedAppState[] = [];
  constructor(private state: PersistedAppState) { }
  load() {
    return { state: this.state, quarantinedNotice: null };
  }
  save(next: PersistedAppState) {
    this.state = next;
    this.savedSnapshots.push(next);
  }
  clearQuarantine() { }
}

describe('Phase 3.3 — Open Redirect Prevention & Authentication Pages', () => {
  it('sanitizes post-login redirect URLs strictly against open redirects and auth loops', () => {
    expect(sanitizeRedirectPath('/app/keuangan')).toBe('/app/keuangan');
    expect(sanitizeRedirectPath('/app/risiko?tab=active')).toBe('/app/risiko?tab=active');
    expect(sanitizeRedirectPath('https://evil.example.com/phish')).toBe('/app');
    expect(sanitizeRedirectPath('//evil.example.com')).toBe('/app');
    expect(sanitizeRedirectPath('/\\evil.example.com')).toBe('/app');
    expect(sanitizeRedirectPath('javascript:alert(1)')).toBe('/app');
    expect(sanitizeRedirectPath('/masuk')).toBe('/app');
    expect(sanitizeRedirectPath('/daftar?foo=1')).toBe('/app');
  });

  it('renders passwordless Google welcome card on /masuk, invokes signInWithGoogle with sanitized next path, and displays OAuth errors cleanly', async () => {
    const mockGoogleSignIn = vi
      .fn<NonNullable<AuthContextValue['signInWithGoogle']>>()
      .mockResolvedValueOnce({
        ok: false,
        message: 'Login Google belum diaktifkan pada proyek Supabase.',
      })
      .mockResolvedValueOnce({
        ok: true,
        message: 'Mengarahkan ke halaman pemilihan akun Google...',
      });

    const authOverride: Partial<AuthContextValue> = {
      isSupabaseConfigured: true,
      supabaseNotice: null,
      signInWithGoogle: mockGoogleSignIn,
    };

    render(
      <AuthProvider initialAuthOverride={authOverride}>
        <AppProvider
          repository={new MemoryRepo(createInitialAppState('2026-12-07'))}
          cloudRepository={null}
        >
          <MemoryRouter initialEntries={['/masuk?next=%2Fapp%2Fkeuangan']}>
            <Routes>
              <Route path="/masuk" element={<LoginPage />} />
            </Routes>
          </MemoryRouter>
        </AppProvider>
      </AuthProvider>
    );

    expect(screen.getByText('Selamat datang.')).toBeTruthy();
    expect(screen.getByText(/Tidak perlu membuat kata sandi baru/i)).toBeTruthy();

    fireEvent.click(screen.getByTestId('submit-google-login-btn'));
    await waitFor(() => {
      expect(screen.getByTestId('login-error').textContent).toContain('Login Google belum diaktifkan');
    });
    expect(mockGoogleSignIn).toHaveBeenCalledWith('/app/keuangan');

    fireEvent.click(screen.getByTestId('submit-google-login-btn'));
    await waitFor(() => {
      expect(mockGoogleSignIn).toHaveBeenCalledTimes(2);
    });
  });

  it('LandingPage presents Google OAuth Usaha Saya card, Mode Demo card, and right spotlight card clearly', () => {
    const mockGoogleSignIn = vi.fn(async () => ({
      ok: true,
      message: 'Mengarahkan ke Google...',
    }));
    render(
      <AuthProvider
        initialAuthOverride={{
          isSupabaseConfigured: true,
          supabaseNotice: null,
          signInWithGoogle: mockGoogleSignIn,
        }}
      >
        <AppProvider repository={new MemoryRepo(createInitialAppState('2026-12-07'))} cloudRepository={null}>
          <MemoryRouter>
            <LandingPage />
          </MemoryRouter>
        </AppProvider>
      </AuthProvider>
    );

    expect(screen.getByTestId('landing-path-my-business')).toBeTruthy();
    expect(screen.getByTestId('cta-google-login')).toBeTruthy();
    expect(screen.getByText(/Lanjutkan dengan Google/i)).toBeTruthy();
    expect(screen.getByText(/Tiga Pertanyaan Utama Pemilik UMKM/i)).toBeTruthy();
    expect(screen.getByTestId('landing-path-demo')).toBeTruthy();
    expect(screen.getByTestId('cta-demo-putra')).toBeTruthy();
    expect(screen.getByTestId('cta-demo-rani')).toBeTruthy();

    fireEvent.click(screen.getByTestId('cta-google-login'));
    expect(mockGoogleSignIn).toHaveBeenCalledWith('/app');
  });

  it('ProtectedAppRoute blocks unauthenticated direct URL access to /app/keuangan when Supabase Auth is active', async () => {
    const emptyState = {
      ...createInitialAppState('2026-12-07'),
      activeBusinessId: null,
    };

    render(
      <AuthProvider
        initialAuthOverride={{
          isSupabaseConfigured: true,
          supabaseNotice: null,
          user: null,
          isAuthenticated: false,
          loading: false,
        }}
      >
        <AppProvider repository={new MemoryRepo(emptyState)} cloudRepository={null}>
          <MemoryRouter initialEntries={['/app/keuangan']}>
            <AppRoutes />
          </MemoryRouter>
        </AppProvider>
      </AuthProvider>
    );

    await waitFor(() => {
      expect(screen.getByTestId('login-form')).toBeTruthy();
    });
  });
});

describe('Phase 3.4 & 3.6 — Legacy LocalStorage Detection, Idempotency & Cloud-to-Local Isolation', () => {
  it('detects ONLY non-demo local businesses (never demo-putra or demo-rani) and cleans up safely after verified import', () => {
    const mem = new MemoryStorage();
    const repo = new LocalStorageAppRepository(mem);
    const initial = createInitialAppState('2026-12-07');
    repo.save(initial);

    // Pure demo state produces ZERO migration candidates
    expect(detectLegacyLocalBusinesses(mem)).toHaveLength(0);

    // Create a genuine local user business with an ingredient
    const { nextState: withBiz, business } = createLocalBusinessState(initial, {
      name: 'Warung Bakso Maju',
      type: 'Mi Ayam / Bakso',
    });
    const { nextState: withIng } = addIngredientWithInitialPriceState(withBiz, {
      businessId: business.id,
      name: 'Daging Sapi',
      quantity: 2,
      purchaseUnit: 'kg',
      totalPriceRp: 260_000,
      actualDate: '2026-12-07',
      recordAsCashPurchase: true,
      paymentMethod: 'qris',
      mappingType: 'manual',
    });
    repo.save(withIng);

    const detected = detectLegacyLocalBusinesses(mem);
    expect(detected).toHaveLength(1);
    expect(detected[0]!.business.name).toBe('Warung Bakso Maju');
    expect(detected[0]!.counts.ingredients).toBe(1);
    expect(detected[0]!.counts.purchases).toBe(1);

    // Deterministic idempotencyKey prevents duplicate imports on retry
    const detectedAgain = detectLegacyLocalBusinesses(mem);
    expect(detectedAgain[0]!.idempotencyKey).toBe(detected[0]!.idempotencyKey);

    // Post-verified cleanup removes ONLY legacy local business, preserving Demo profiles untouched
    expect(removeImportedLegacyBusiness(PUTRA_BUSINESS_ID, mem)).toBe(false);
    expect(removeImportedLegacyBusiness(business.id, mem)).toBe(true);
    expect(detectLegacyLocalBusinesses(mem)).toHaveLength(0);
    const afterLoad = repo.load().state;
    expect(afterLoad.businesses.some((b) => b.id === PUTRA_BUSINESS_ID)).toBe(true);
    expect(afterLoad.businesses.some((b) => b.id === business.id)).toBe(false);
  });

  it('loads authenticated cloud business without ever writing cloud user data into browser LocalStorage', async () => {
    const cloudBizId = 'aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa';
    const fakeBundle: CloudAccountBundle = {
      business: {
        id: cloudBizId,
        name: 'Kedai Cloud User A',
        type: 'Kedai Minuman / Es Teh',
        locationText: 'Bandung',
        referenceRegion: null,
        mode: 'local',
        targetMarginPct: 50,
        targetMarginIsExample: false,
        priceAlertThresholdPct: 5,
        manualPriceStaleDays: 14,
        timezone: 'Asia/Jakarta',
        createdAt: '2026-12-07T01:00:00Z',
        updatedAt: '2026-12-07T01:00:00Z',
      },
      ingredients: [],
      priceEntries: [],
      products: [],
      recipeItems: [],
      sales: [],
      purchases: [],
      expenses: [],
      cashAdjustments: [],
      alerts: [],
      scenarios: [],
      consents: {
        privacy_policy: {
          consentType: 'privacy_policy',
          policyVersion: '3.0.0',
          granted: true,
          grantedAt: '2026-12-07T01:00:00Z',
          revokedAt: null,
        },
        ai_external_processing: {
          consentType: 'ai_external_processing',
          policyVersion: '3.0.0',
          granted: false,
          grantedAt: null,
          revokedAt: null,
        },
        ai_chat_history: {
          consentType: 'ai_chat_history',
          policyVersion: '3.0.0',
          granted: false,
          grantedAt: null,
          revokedAt: null,
        },
      },
      conversations: [],
    };

    const mockCloudRepo = {
      loadAccountBundle: vi.fn(async () => fakeBundle),
    } as unknown as SupabaseBusinessRepository;

    const memStorage = new MemoryStorage();
    const localRepo = new LocalStorageAppRepository(memStorage);

    render(
      <AuthProvider
        initialAuthOverride={{
          isSupabaseConfigured: true,
          isAuthenticated: true,
          loading: false,
          user: { id: 'user-a-uuid', email: 'usera@umkm.id', fullName: 'Pemilik A' },
          accessToken: 'eyJ.fake.token',
        }}
      >
        <AppProvider repository={localRepo} cloudRepository={mockCloudRepo}>
          <MemoryRouter initialEntries={['/app']}>
            <AppRoutes />
          </MemoryRouter>
        </AppProvider>
      </AuthProvider>
    );

    await waitFor(() => {
      expect(mockCloudRepo.loadAccountBundle).toHaveBeenCalledWith('user-a-uuid');
    });

    // Cloud business data MUST NOT exist inside browser LocalStorage!
    const storedRaw = memStorage.getItem(STORAGE_KEY) ?? '';
    expect(storedRaw).not.toContain('Kedai Cloud User A');
    expect(storedRaw).not.toContain(cloudBizId);
  });
});

function makeEmptyConsents(): CloudAccountBundle['consents'] {
  return {
    privacy_policy: {
      consentType: 'privacy_policy',
      policyVersion: '3.0.0',
      granted: true,
      grantedAt: '2026-12-07T01:00:00Z',
      revokedAt: null,
    },
    ai_external_processing: {
      consentType: 'ai_external_processing',
      policyVersion: '3.0.0',
      granted: false,
      grantedAt: null,
      revokedAt: null,
    },
    ai_chat_history: {
      consentType: 'ai_chat_history',
      policyVersion: '3.0.0',
      granted: false,
      grantedAt: null,
      revokedAt: null,
    },
  };
}

function makeCloudBundle(
  bizId: string,
  name: string,
  ingredients: CloudAccountBundle['ingredients'] = []
): CloudAccountBundle {
  return {
    business: {
      id: bizId,
      name,
      type: 'Warung Nasi / Warteg',
      locationText: 'Bandung',
      referenceRegion: {
        key: 'province:Jawa Barat',
        level: 'province',
        name: 'Jawa Barat',
        parentProvince: null,
      },
      mode: 'local',
      targetMarginPct: 45,
      targetMarginIsExample: false,
      priceAlertThresholdPct: 5,
      manualPriceStaleDays: 14,
      timezone: 'Asia/Jakarta',
      createdAt: '2026-12-07T01:00:00Z',
      updatedAt: '2026-12-07T01:00:00Z',
    },
    ingredients,
    priceEntries: [],
    products: [],
    recipeItems: [],
    sales: [],
    purchases: [],
    expenses: [],
    cashAdjustments: [],
    alerts: [],
    scenarios: [],
    consents: makeEmptyConsents(),
    conversations: [],
  };
}

describe('Phase 3 Bug Fixes — Auth Routing, Strict Isolation, Onboarding Provinces & Dedicated Profil Usaha', () => {
  it('routes brand-new Google user (0 businesses) to /onboarding (never Demo Putra) and returning user straight to /app', async () => {
    const emptyBundle: CloudAccountBundle = {
      business: null,
      ingredients: [],
      priceEntries: [],
      products: [],
      recipeItems: [],
      sales: [],
      purchases: [],
      expenses: [],
      cashAdjustments: [],
      alerts: [],
      scenarios: [],
      consents: makeEmptyConsents(),
      conversations: [],
    };
    const mockCloudRepoNew = {
      loadAccountBundle: vi.fn(async () => emptyBundle),
    } as unknown as SupabaseBusinessRepository;

    // Even if LocalStorage previously had Demo Putra active, signing in as a new Google user MUST go to /onboarding!
    const demoPreselected = {
      ...createInitialAppState('2026-12-07'),
      activeBusinessId: PUTRA_BUSINESS_ID,
    };

    const { unmount } = render(
      <AuthProvider
        initialAuthOverride={{
          isSupabaseConfigured: true,
          isAuthenticated: true,
          loading: false,
          user: { id: 'new-google-user', email: 'baru@gmail.com', fullName: 'Pengguna Baru' },
          accessToken: 'eyJ.new.token',
        }}
      >
        <AppProvider repository={new MemoryRepo(demoPreselected)} cloudRepository={mockCloudRepoNew}>
          <MemoryRouter initialEntries={['/app']}>
            <AppRoutes />
          </MemoryRouter>
        </AppProvider>
      </AuthProvider>
    );

    await waitFor(() => {
      expect(screen.getByText('Siapkan Profil Usaha Anda')).toBeTruthy();
    });
    expect(screen.queryByTestId('demo-mode-banner')).toBeNull();
    unmount();

    // Returning user visiting /onboarding directly MUST be redirected straight to /app (never redo onboarding!)
    const returningBizId = 'bbbbbbbb-bbbb-4bbb-8bbb-bbbbbbbbbbbb';
    const mockCloudRepoReturning = {
      loadAccountBundle: vi.fn(async () => makeCloudBundle(returningBizId, 'Warung Lama Cloud')),
    } as unknown as SupabaseBusinessRepository;

    render(
      <AuthProvider
        initialAuthOverride={{
          isSupabaseConfigured: true,
          isAuthenticated: true,
          loading: false,
          user: { id: 'returning-user', email: 'lama@gmail.com', fullName: 'Pengguna Lama' },
          accessToken: 'eyJ.ret.token',
        }}
      >
        <AppProvider
          repository={new MemoryRepo(createInitialAppState('2026-12-07'))}
          cloudRepository={mockCloudRepoReturning}
        >
          <MemoryRouter initialEntries={['/onboarding']}>
            <Routes>
              <Route path="/onboarding" element={<OnboardingPage />} />
              <Route path="/app" element={<div data-testid="reached-dashboard">Dashboard</div>} />
            </Routes>
          </MemoryRouter>
        </AppProvider>
      </AuthProvider>
    );

    await waitFor(() => {
      expect(screen.getByTestId('reached-dashboard')).toBeTruthy();
    });
  });

  it('CRITICAL: adding an ingredient in a cloud account saves to Supabase and NEVER switches activeBusinessId to Demo Putra', async () => {
    const cloudBizId = 'cccccccc-cccc-4ccc-8ccc-cccccccccccc';
    const savedIngredients: CloudAccountBundle['ingredients'] = [];

    const mockCloudRepo = {
      loadAccountBundle: vi.fn(async () =>
        makeCloudBundle(cloudBizId, 'Warung Asli Cloud', [...savedIngredients])
      ),
      syncIngredientInsert: vi.fn(async (_uid: string, ing: CloudAccountBundle['ingredients'][number]) => {
        savedIngredients.push({ ...ing, id: '11111111-1111-4111-8111-111111111111' });
      }),
    } as unknown as SupabaseBusinessRepository;

    const memStorage = new MemoryStorage();
    const localRepo = new LocalStorageAppRepository(memStorage);

    function Harness() {
      const { activeBusiness, activeIngredients, addIngredient } = useApp();
      return (
        <div>
          <span data-testid="active-biz-id">{activeBusiness?.id ?? 'none'}</span>
          <span data-testid="active-biz-name">{activeBusiness?.name ?? 'none'}</span>
          <span data-testid="ing-names">{activeIngredients.map((i) => i.name).join(',')}</span>
          <button
            type="button"
            data-testid="btn-add-test-ing"
            onClick={() => {
              addIngredient({
                name: 'Sawi Hijau Cloud',
                quantity: 1,
                purchaseUnit: 'kg',
                totalPriceRp: 12000,
                actualDate: '2026-12-07',
                recordAsCashPurchase: false,
                mappingType: 'manual',
              });
            }}
          >
            Add
          </button>
        </div>
      );
    }

    render(
      <AuthProvider
        initialAuthOverride={{
          isSupabaseConfigured: true,
          isAuthenticated: true,
          loading: false,
          user: { id: 'cloud-user-1', email: 'owner@gmail.com', fullName: 'Owner' },
          accessToken: 'eyJ.cloud.token',
        }}
      >
        <AppProvider repository={localRepo} cloudRepository={mockCloudRepo}>
          <Harness />
        </AppProvider>
      </AuthProvider>
    );

    await waitFor(() => {
      expect(screen.getByTestId('active-biz-id').textContent).toBe(cloudBizId);
    });

    fireEvent.click(screen.getByTestId('btn-add-test-ing'));

    await waitFor(() => {
      expect(mockCloudRepo.syncIngredientInsert).toHaveBeenCalledTimes(1);
      expect(screen.getByTestId('ing-names').textContent).toContain('Sawi Hijau Cloud');
    });

    // Must remain locked on the real cloud business — NEVER hijacked to demo-putra!
    expect(screen.getByTestId('active-biz-id').textContent).toBe(cloudBizId);
    expect(screen.getByTestId('active-biz-id').textContent).not.toBe(PUTRA_BUSINESS_ID);

    // LocalStorage must contain ZERO trace of cloud business or Sawi Hijau Cloud!
    const storedRaw = memStorage.getItem(STORAGE_KEY) ?? '';
    expect(storedRaw).not.toContain('Sawi Hijau Cloud');
    expect(storedRaw).not.toContain(cloudBizId);
  });

  it('shows explicit Cloud Connection Error + retry (NEVER falls back to Demo Putra) when Supabase fails to load', async () => {
    const cloudBizId = 'dddddddd-dddd-4ddd-8ddd-dddddddddddd';
    const loadMock = vi
      .fn()
      .mockRejectedValueOnce(new Error('Koneksi ke server Supabase terputus.'))
      .mockResolvedValueOnce(makeCloudBundle(cloudBizId, 'Warung Pulih Cloud'));

    const mockCloudRepo = {
      loadAccountBundle: loadMock,
    } as unknown as SupabaseBusinessRepository;

    // Even if LocalStorage previously had demo-putra active, DB error MUST NOT fall back to Demo!
    const withDemoActive = {
      ...createInitialAppState('2026-12-07'),
      activeBusinessId: PUTRA_BUSINESS_ID,
    };

    render(
      <AuthProvider
        initialAuthOverride={{
          isSupabaseConfigured: true,
          isAuthenticated: true,
          loading: false,
          user: { id: 'user-net-err', email: 'net@gmail.com', fullName: 'User Net' },
          accessToken: 'eyJ.net.token',
        }}
      >
        <AppProvider repository={new MemoryRepo(withDemoActive)} cloudRepository={mockCloudRepo}>
          <MemoryRouter initialEntries={['/app']}>
            <AppRoutes />
          </MemoryRouter>
        </AppProvider>
      </AuthProvider>
    );

    await waitFor(() => {
      expect(screen.getByTestId('cloud-connection-error')).toBeTruthy();
    });
    expect(screen.queryByTestId('demo-mode-banner')).toBeNull();
    expect(screen.getByText(/Koneksi ke server Supabase terputus/i)).toBeTruthy();

    // Retry recovers cleanly into user's real business
    fireEvent.click(screen.getByTestId('btn-retry-cloud-load'));
    await waitFor(() => {
      expect(loadMock).toHaveBeenCalledTimes(2);
      expect(screen.queryByTestId('cloud-connection-error')).toBeNull();
    });
  });

  it('purges User A cloud state cleanly when switching to User B in the same browser', async () => {
    const bizA = 'aaaa1111-1111-4111-8111-111111111111';
    const bizB = 'bbbb2222-2222-4222-8222-222222222222';
    const mockCloudRepo = {
      loadAccountBundle: vi.fn(async (uid: string) =>
        uid === 'user-a'
          ? makeCloudBundle(bizA, 'Usaha Milik Akun A')
          : makeCloudBundle(bizB, 'Usaha Milik Akun B')
      ),
    } as unknown as SupabaseBusinessRepository;

    function StatusProbe() {
      const { activeBusiness, state } = useApp();
      return (
        <div>
          <span data-testid="probe-active">{activeBusiness?.name ?? 'none'}</span>
          <span data-testid="probe-all">{state.businesses.map((b) => b.name).join('|')}</span>
        </div>
      );
    }

    const memRepo = new MemoryRepo(createInitialAppState('2026-12-07'));
    const { rerender } = render(
      <AuthProvider
        initialAuthOverride={{
          isSupabaseConfigured: true,
          isAuthenticated: true,
          loading: false,
          user: { id: 'user-a', email: 'a@gmail.com', fullName: 'Akun A' },
          accessToken: 'eyJ.a.token',
        }}
      >
        <AppProvider repository={memRepo} cloudRepository={mockCloudRepo}>
          <StatusProbe />
        </AppProvider>
      </AuthProvider>
    );

    await waitFor(() => {
      expect(screen.getByTestId('probe-active').textContent).toBe('Usaha Milik Akun A');
    });

    // Switch to User B in the exact same browser session
    rerender(
      <AuthProvider
        initialAuthOverride={{
          isSupabaseConfigured: true,
          isAuthenticated: true,
          loading: false,
          user: { id: 'user-b', email: 'b@gmail.com', fullName: 'Akun B' },
          accessToken: 'eyJ.b.token',
        }}
      >
        <AppProvider repository={memRepo} cloudRepository={mockCloudRepo}>
          <StatusProbe />
        </AppProvider>
      </AuthProvider>
    );

    await waitFor(() => {
      expect(screen.getByTestId('probe-active').textContent).toBe('Usaha Milik Akun B');
    });
    expect(screen.getByTestId('probe-all').textContent).not.toContain('Usaha Milik Akun A');
  });

  it('fetchMarketRegions stays immune to React 19 StrictMode mount #1 abort poisoning and never caches unavailable responses', async () => {
    clearApiGetCache();
    let resolveFetch!: (res: Response) => void;
    const fetchSpy = vi.spyOn(globalThis, 'fetch').mockImplementation(
      () =>
        new Promise<Response>((resolve) => {
          resolveFetch = resolve;
        })
    );

    try {
      const c1 = new AbortController();
      const c2 = new AbortController();

      // Mount #1 calls fetchMarketRegions then StrictMode immediately aborts Mount #1
      const p1 = fetchMarketRegions({ level: 'province', signal: c1.signal });
      c1.abort();

      // Mount #2 subscribes to the exact same cache key while request #1 is still in-flight
      const p2 = fetchMarketRegions({ level: 'province', signal: c2.signal });

      // Upstream completes
      resolveFetch(
        new Response(
          JSON.stringify({
            data: [
              { key: 'province:Aceh', level: 'province', name: 'Aceh', parentProvince: null, provider: 'pihps_aggregator' },
              { key: 'province:Jawa Barat', level: 'province', name: 'Jawa Barat', parentProvince: null, provider: 'pihps_aggregator' },
            ],
            meta: {
              source: 'PIHPS Bank Indonesia',
              marketType: 'pasar_tradisional',
              fetchedAt: '2026-12-07T08:00:00Z',
              status: 'live_fresh',
            },
          }),
          { status: 200, headers: { 'Content-Type': 'application/json' } }
        )
      );

      await expect(p1).rejects.toMatchObject({ name: 'AbortError' });
      const res2 = await p2;
      expect(res2.data.map((r) => r.name)).toEqual(['Aceh', 'Jawa Barat']);
      expect(fetchSpy).toHaveBeenCalledTimes(1);
    } finally {
      fetchSpy.mockRestore();
      clearApiGetCache();
    }
  });

  it('separates Profil Usaha (/app/profil-usaha) cleanly from Pengaturan (/app/pengaturan) with zero duplication', async () => {
    const initial = {
      ...createInitialAppState('2026-12-07'),
      activeBusinessId: PUTRA_BUSINESS_ID,
    };

    const { unmount } = render(
      <AuthProvider initialAuthOverride={{ isSupabaseConfigured: false, loading: false }}>
        <AppProvider repository={new MemoryRepo(initial)} cloudRepository={null}>
          <MemoryRouter initialEntries={['/app/profil-usaha']}>
            <Routes>
              <Route path="/app/profil-usaha" element={<BusinessProfilePage />} />
            </Routes>
          </MemoryRouter>
        </AppProvider>
      </AuthProvider>
    );

    expect(screen.getByTestId('business-profile-page')).toBeTruthy();
    expect(screen.getByLabelText(/Nama Usaha/i)).toBeTruthy();
    expect(screen.getByLabelText(/Jenis Usaha/i)).toBeTruthy();
    expect(screen.getByLabelText(/Lokasi Usaha/i)).toBeTruthy();
    expect(screen.getByLabelText(/Provinsi Referensi Harga Pangan/i)).toBeTruthy();
    expect(screen.getByLabelText(/Target Margin Kotor/i)).toBeTruthy();
    expect(screen.getByTestId('btn-save-business-profile')).toBeTruthy();

    // Info popovers for Ambang Sinyal & Batas Hari Harga Manual stay hidden until clicked and close on Escape
    expect(screen.queryByTestId('info-popover-threshold')).toBeNull();
    expect(screen.queryByTestId('info-popover-stale')).toBeNull();
    fireEvent.click(screen.getByTestId('info-btn-threshold'));
    expect(screen.getByTestId('info-popover-threshold')).toBeTruthy();
    fireEvent.click(screen.getByTestId('info-btn-stale'));
    expect(screen.queryByTestId('info-popover-threshold')).toBeNull();
    expect(screen.getByTestId('info-popover-stale')).toBeTruthy();
    fireEvent.keyDown(window, { key: 'Escape' });
    expect(screen.queryByTestId('info-popover-stale')).toBeNull();
    unmount();

    render(
      <AuthProvider initialAuthOverride={{ isSupabaseConfigured: false, loading: false }}>
        <AppProvider repository={new MemoryRepo(initial)} cloudRepository={null}>
          <MemoryRouter initialEntries={['/app/pengaturan']}>
            <Routes>
              <Route path="/app/pengaturan" element={<SettingsPage />} />
            </Routes>
          </MemoryRouter>
        </AppProvider>
      </AuthProvider>
    );

    expect(screen.getByTestId('settings-account-card')).toBeTruthy();
    // Zero duplication: Profil Usaha form MUST NOT appear in SettingsPage!
    expect(screen.queryByTestId('business-profile-form')).toBeNull();
    expect(screen.queryByTestId('btn-save-business-profile')).toBeNull();
    expect(screen.queryByLabelText(/Jenis Usaha/i)).toBeNull();
  });

  it('auto-redirects returning authenticated users from `/` straight into `/app` (or `/onboarding` if brand new) without flashing LandingPage', async () => {
    const existingBizId = '99999999-9999-4999-8999-999999999999';
    const baseState = createInitialAppState('2026-12-08');

    const cloudRepoReturning = {
      loadAccountBundle: vi.fn().mockResolvedValue(
        makeCloudBundle(existingBizId, 'Warung Kembali')
      ),
    };

    const { unmount } = render(
      <AuthProvider
        initialAuthOverride={{
          isSupabaseConfigured: true,
          isAuthenticated: true,
          loading: false,
          user: { id: 'user-ret-1', email: 'ret@example.com', fullName: 'Owner Kembali' },
        }}
      >
        <AppProvider
          repository={new MemoryRepo(baseState)}
          cloudRepository={cloudRepoReturning as unknown as SupabaseBusinessRepository}
        >
          <MemoryRouter initialEntries={['/?source=pwa']}>
            <Routes>
              <Route path="/" element={<LandingPage />} />
              <Route path="/app" element={<div data-testid="redirected-app-dashboard">Dashboard Usaha</div>} />
              <Route path="/onboarding" element={<div data-testid="redirected-onboarding">Onboarding</div>} />
            </Routes>
          </MemoryRouter>
        </AppProvider>
      </AuthProvider>
    );

    // Must never flash Landing CTA buttons for an already logged-in user
    expect(screen.queryByTestId('landing-path-my-business')).toBeNull();

    await waitFor(() => {
      expect(screen.getByTestId('redirected-app-dashboard')).toBeTruthy();
    });
    unmount();

    // Brand-new authenticated user (business: null) goes directly to /onboarding
    const emptyBundle: CloudAccountBundle = {
      business: null,
      ingredients: [],
      priceEntries: [],
      products: [],
      recipeItems: [],
      sales: [],
      purchases: [],
      expenses: [],
      cashAdjustments: [],
      alerts: [],
      scenarios: [],
      consents: makeEmptyConsents(),
      conversations: [],
    };
    const cloudRepoNewUser = {
      loadAccountBundle: vi.fn().mockResolvedValue(emptyBundle),
    };

    const { unmount: unmountNewUser } = render(
      <AuthProvider
        initialAuthOverride={{
          isSupabaseConfigured: true,
          isAuthenticated: true,
          loading: false,
          user: { id: 'user-new-2', email: 'new@example.com', fullName: 'Owner Baru' },
        }}
      >
        <AppProvider
          repository={new MemoryRepo(baseState)}
          cloudRepository={cloudRepoNewUser as unknown as SupabaseBusinessRepository}
        >
          <MemoryRouter initialEntries={['/']}>
            <Routes>
              <Route path="/" element={<LandingPage />} />
              <Route path="/app" element={<div data-testid="redirected-app-dashboard">Dashboard Usaha</div>} />
              <Route path="/onboarding" element={<div data-testid="redirected-onboarding">Onboarding</div>} />
            </Routes>
          </MemoryRouter>
        </AppProvider>
      </AuthProvider>
    );

    expect(screen.queryByTestId('landing-path-my-business')).toBeNull();
    await waitFor(() => {
      expect(screen.getByTestId('redirected-onboarding')).toBeTruthy();
    });
    unmountNewUser();

    // Returning user while Supabase session is still hydrating (persisted sb-*-auth-token)
    // must see redirect loading screen without flashing LandingPage
    window.localStorage.setItem(
      'sb-demo123-auth-token',
      JSON.stringify({ access_token: 'fake-persisted-jwt-token-value' })
    );
    try {
      const { unmount: unmountHydrating } = render(
        <AuthProvider
          initialAuthOverride={{
            isSupabaseConfigured: true,
            isAuthenticated: false,
            loading: true,
            user: null,
          }}
        >
          <AppProvider repository={new MemoryRepo(baseState)} cloudRepository={null}>
            <MemoryRouter initialEntries={['/']}>
              <Routes>
                <Route path="/" element={<LandingPage />} />
              </Routes>
            </MemoryRouter>
          </AppProvider>
        </AuthProvider>
      );

      expect(screen.getByTestId('landing-auth-redirect-loading')).toBeTruthy();
      expect(screen.queryByTestId('landing-path-my-business')).toBeNull();
      unmountHydrating();
    } finally {
      window.localStorage.removeItem('sb-demo123-auth-token');
    }
  });
});
