import React, { createContext, useCallback, useContext, useEffect, useMemo, useRef, useState } from 'react';
import type {
  Alert,
  AlertResolutionAction,
  AlertStatus,
  Business,
  CashAdjustment,
  Commodity,
  DemoKey,
  Expense,
  ExpenseType,
  Ingredient,
  IngredientPriceEntry,
  MappingType,
  Observation,
  PaymentMethod,
  PersistedAppState,
  Product,
  Purchase,
  RecipeItem,
  ReferenceRegion,
  Sale,
  Scenario,
  Unit,
} from '../domain/types';
import { LocalStorageAppRepository, STORAGE_KEY } from '../repositories/localStorageRepository';
import type { AppStateRepository } from '../repositories/types';
import {
  addIngredientWithInitialPriceState,
  applyProductSellingPriceState,
  archiveOrDeleteIngredientState,
  archiveOrDeleteProductState,
  createLocalBusinessState,
  deleteCashAdjustmentState,
  deleteExpenseState,
  deletePurchaseState,
  deleteSaleState,
  deleteScenarioState,
  editSaleState,
  recordCashAdjustmentState,
  recordExpenseState,
  recordPriceQuoteState,
  recordPurchaseState,
  recordSaleState,
  resetDemoProfileState,
  saveProductWithRecipeState,
  saveScenarioState,
  selectBusinessState,
  simulateDemoMarketShockState,
  syncLiveObservationsAndEvaluateRiskState,
  updateAlertStatusState,
  updateBusinessProfileState,
  updateCatalogCacheState,
  updateIngredientMappingState,
} from '../repositories/useCases';
import {
  ApiClientError,
  clearAiBackendCache,
  fetchMarketCatalog,
  fetchMarketHistory,
  requestAiAnalysis,
  setApiAiConsentHeader,
  type AiAnalyzeRequestPayload,
  type AiAnalyzeResponseDto,
  type ApiMarketMeta,
  type UserDailyQuotaDto,
} from '../services/apiClient';
import { useOptionalAuth } from '../auth/AuthProvider';
import { supabase } from '../lib/supabaseClient';
import {
  SupabaseBusinessRepository,
  type CloudAccountBundle,
  type ConsentRecord,
  type ConsentType,
} from '../repositories/supabaseRepository';
import {
  removeImportedLegacyBusiness,
  type LegacyLocalBusinessCandidate,
} from '../repositories/legacyMigration';
import { getJakartaToday } from '../domain/pricing';
import { PUTRA_BUSINESS_ID, RANI_BUSINESS_ID } from '../repositories/demoSeeds';

export interface ToastMessage {
  id: string;
  tone: 'success' | 'error' | 'info' | 'warning';
  message: string;
}

export interface MarketSyncStatus {
  syncing: boolean;
  lastSyncedAt: string | null;
  lastMeta: ApiMarketMeta | null;
  error: string | null;
  succeededCount: number;
  failedCommodities: Array<{ commodityId: string; label: string; reason: string }>;
  partialFailure: boolean;
}

export interface AiChatEntry {
  id: string;
  pairId?: string;
  role: 'user' | 'assistant';
  question?: string;
  content: string;
  response?: AiAnalyzeResponseDto;
  requestPayload?: AiAnalyzeRequestPayload;
  dataFingerprint?: string;
  createdAt: string;
}

export interface AiChatSession {
  id: string;
  businessId: string;
  title: string;
  entries: AiChatEntry[];
  createdAt: string;
  updatedAt: string;
}

export interface AiAnalysisSessionState {
  loading: boolean;
  error: string | null;
  result: AiAnalyzeResponseDto | null;
  lastRequestPayload: AiAnalyzeRequestPayload | null;
  retryAfterSec?: number;
  cooldownStartedAt?: number;
}

const AI_CONSENT_STORAGE_KEY = 'marginguard:v2:ai_external_consent';
const AI_HISTORY_OPTIN_KEY = 'marginguard:v2:ai_history_persist';
const AI_HISTORY_PREFIX = 'marginguard:v2:ai_history:';
const AI_SESSIONS_PREFIX = 'marginguard:v2:ai_sessions:';
const MARKET_AUTO_SYNC_INTERVAL_MS = 15 * 60 * 1000; // 15 minutes while tab active (Section 7.1)
const MAX_CHAT_ENTRIES_PER_SESSION = 20; // 10 user+assistant exchanges per session
const MAX_CHAT_SESSIONS_PER_PROFILE = 15;

function deriveChatSessionTitle(firstQuestion: string): string {
  const cleaned = firstQuestion.trim().replace(/\s+/g, ' ');
  if (!cleaned) return 'Percakapan Usaha';
  return cleaned.length > 56 ? `${cleaned.slice(0, 56).trim()}…` : cleaned;
}

function loadPersistedSessionsForBusiness(businessId: string): AiChatSession[] {
  try {
    const rawSessions = window.localStorage.getItem(`${AI_SESSIONS_PREFIX}${businessId}`);
    if (rawSessions) {
      const parsed = JSON.parse(rawSessions) as unknown;
      if (Array.isArray(parsed)) {
        return (parsed as AiChatSession[])
          .filter((s) => s && typeof s.id === 'string' && Array.isArray(s.entries))
          .slice(0, MAX_CHAT_SESSIONS_PER_PROFILE)
          .map((s) => ({
            ...s,
            businessId,
            entries: s.entries.slice(-MAX_CHAT_ENTRIES_PER_SESSION),
          }));
      }
    }
    // Backward compatibility: migrate legacy single-thread chat history if present
    const rawLegacy = window.localStorage.getItem(`${AI_HISTORY_PREFIX}${businessId}`);
    if (!rawLegacy) return [];
    const parsedLegacy = JSON.parse(rawLegacy) as unknown;
    if (!Array.isArray(parsedLegacy) || parsedLegacy.length === 0) return [];
    const entries = (parsedLegacy as AiChatEntry[]).slice(-MAX_CHAT_ENTRIES_PER_SESSION);
    const firstUser = entries.find((e) => e.role === 'user');
    const createdAt = entries[0]?.createdAt ?? new Date().toISOString();
    const updatedAt = entries[entries.length - 1]?.createdAt ?? createdAt;
    return [
      {
        id: `sess-legacy-${businessId}`,
        businessId,
        title: deriveChatSessionTitle(firstUser?.content ?? 'Percakapan Sebelumnya'),
        entries,
        createdAt,
        updatedAt,
      },
    ];
  } catch {
    return [];
  }
}

function savePersistedSessionsForBusiness(businessId: string, sessions: AiChatSession[]) {
  try {
    const nonEmpty = sessions
      .filter((s) => s.entries.length > 0)
      .slice(0, MAX_CHAT_SESSIONS_PER_PROFILE)
      .map((s) => ({
        ...s,
        entries: s.entries.slice(-MAX_CHAT_ENTRIES_PER_SESSION),
      }));
    if (nonEmpty.length === 0) {
      window.localStorage.removeItem(`${AI_SESSIONS_PREFIX}${businessId}`);
      window.localStorage.removeItem(`${AI_HISTORY_PREFIX}${businessId}`);
    } else {
      window.localStorage.setItem(`${AI_SESSIONS_PREFIX}${businessId}`, JSON.stringify(nonEmpty));
      window.localStorage.removeItem(`${AI_HISTORY_PREFIX}${businessId}`);
    }
  } catch {
    // Ignore restricted storage
  }
}

function clearPersistedChatForBusiness(businessId: string) {
  try {
    window.localStorage.removeItem(`${AI_SESSIONS_PREFIX}${businessId}`);
    window.localStorage.removeItem(`${AI_HISTORY_PREFIX}${businessId}`);
  } catch {
    // Ignore restricted storage
  }
}

function stripBusinessFromState(base: PersistedAppState, targetBizId: string): PersistedAppState {
  const remainingBusinesses = base.businesses.filter((b) => b.id !== targetBizId);
  return {
    ...base,
    // NEVER fall back to Demo Putra (remainingBusinesses[0]) when removing a business!
    activeBusinessId: base.activeBusinessId === targetBizId ? null : base.activeBusinessId,
    businesses: remainingBusinesses,
    ingredients: base.ingredients.filter((i) => i.businessId !== targetBizId),
    priceEntries: base.priceEntries.filter((p) => p.businessId !== targetBizId),
    products: base.products.filter((p) => p.businessId !== targetBizId),
    recipeItems: base.recipeItems.filter((r) => r.businessId !== targetBizId),
    sales: base.sales.filter((s) => s.businessId !== targetBizId),
    purchases: base.purchases.filter((p) => p.businessId !== targetBizId),
    expenses: base.expenses.filter((e) => e.businessId !== targetBizId),
    cashAdjustments: base.cashAdjustments.filter((c) => c.businessId !== targetBizId),
    alerts: base.alerts.filter((a) => a.businessId !== targetBizId),
    scenarios: base.scenarios.filter((s) => s.businessId !== targetBizId),
  };
}

function mergeCloudBundleIntoState(
  base: PersistedAppState,
  bundle: CloudAccountBundle,
  prevCloudId: string | null,
  preferActivate: boolean
): PersistedAppState {
  // Capture prior active mode BEFORE stripping so cloud mutations/reloads NEVER hijack to Demo Putra
  const wasActiveCloud = Boolean(
    (prevCloudId && base.activeBusinessId === prevCloudId) ||
      (bundle.business && base.activeBusinessId === bundle.business.id)
  );
  const activeWasDemo = Boolean(
    base.activeBusinessId &&
      base.businesses.find((b) => b.id === base.activeBusinessId)?.mode === 'demo'
  );

  let cleaned = prevCloudId ? stripBusinessFromState(base, prevCloudId) : base;
  if (bundle.business) {
    cleaned = stripBusinessFromState(cleaned, bundle.business.id);
  }
  if (!bundle.business) {
    // Brand-new authenticated user with no cloud business yet: clear activeBusinessId (go to /onboarding),
    // never leave or fall back to Demo Putra unless user explicitly remained in Demo without preferActivate.
    return preferActivate || wasActiveCloud || !activeWasDemo
      ? { ...cleaned, activeBusinessId: null }
      : cleaned;
  }

  const nextActiveId =
    preferActivate || wasActiveCloud || !activeWasDemo || !cleaned.activeBusinessId
      ? bundle.business.id
      : cleaned.activeBusinessId;

  return {
    ...cleaned,
    activeBusinessId: nextActiveId,
    businesses: [bundle.business, ...cleaned.businesses],
    ingredients: [...bundle.ingredients, ...cleaned.ingredients],
    priceEntries: [...bundle.priceEntries, ...cleaned.priceEntries],
    products: [...bundle.products, ...cleaned.products],
    recipeItems: [...bundle.recipeItems, ...cleaned.recipeItems],
    sales: [...bundle.sales, ...cleaned.sales],
    purchases: [...bundle.purchases, ...cleaned.purchases],
    expenses: [...bundle.expenses, ...cleaned.expenses],
    cashAdjustments: [...bundle.cashAdjustments, ...cleaned.cashAdjustments],
    alerts: [...bundle.alerts, ...cleaned.alerts],
    scenarios: [...bundle.scenarios, ...cleaned.scenarios],
  };
}

export interface RiskAiExplanationEntry {
  alertId: string;
  result: AiAnalyzeResponseDto;
  requestPayload: AiAnalyzeRequestPayload;
  explainedAt: string;
}

export interface AppContextValue {
  state: PersistedAppState;
  activeBusiness: Business | null;
  activeIngredients: Ingredient[];
  activePriceEntries: IngredientPriceEntry[];
  activeProducts: Product[];
  activeRecipeItems: RecipeItem[];
  activeSales: Sale[];
  activePurchases: Purchase[];
  activeExpenses: Expense[];
  activeCashAdjustments: CashAdjustment[];
  activeAlerts: Alert[];
  activeScenarios: Scenario[];
  activeObservations: Observation[];
  unreadAlertsCount: number;
  quarantinedNotice: string | null;
  dismissQuarantineNotice: () => void;
  storageConflictNotice: string | null;
  dismissStorageConflict: () => void;
  toasts: ToastMessage[];
  pushToast: (tone: ToastMessage['tone'], message: string) => void;
  dismissToast: (id: string) => void;
  marketSync: MarketSyncStatus;
  aiSession: AiAnalysisSessionState;
  aiUserQuota: UserDailyQuotaDto | null;
  setAiUserQuota: (quota: UserDailyQuotaDto | null) => void;
  activeAiChatHistory: AiChatEntry[];
  activeAiChatSessions: AiChatSession[];
  activeAiChatSessionId: string | null;
  activeRiskAiExplanations: Record<string, RiskAiExplanationEntry>;
  saveRiskAiExplanation: (alertId: string, entry: RiskAiExplanationEntry) => void;
  aiExternalConsent: boolean;
  setAiExternalConsent: (granted: boolean) => void;
  aiHistoryPersistEnabled: boolean;
  setAiHistoryPersistEnabled: (enabled: boolean) => void;
  activeDataFingerprint: string;
  cloudLoading: boolean;
  cloudSyncing: boolean;
  cloudError: string | null;
  cloudBusinessId: string | null;
  cloudResolvedForUserId: string | null;
  privacyConsents: Record<ConsentType, ConsentRecord> | null;
  refreshCloudData: (options?: { preferActivate?: boolean; silent?: boolean }) => Promise<void>;
  createCloudBusiness: (input: {
    name: string;
    type: string;
    locationText?: string | null;
    referenceRegion?: ReferenceRegion | null;
    targetMarginPct?: number | null;
    targetMarginIsExample?: boolean;
    onError?: (message: string) => void;
  }) => Promise<Business | null>;
  importLegacyLocalToCloud: (
    candidate: LegacyLocalBusinessCandidate,
    removeLocalAfter: boolean
  ) => Promise<{
    ok: boolean;
    alreadyImported?: boolean;
    summary?: Record<string, number>;
    message: string;
  }>;
  clearAiSession: () => void;
  cancelAiAnalysis: () => void;
  clearActiveAiChat: () => void;
  startNewAiChatSession: () => void;
  selectAiChatSession: (sessionId: string) => void;
  deleteAiChatSession: (sessionId: string) => void;
  deleteAiChatPair: (pairIdOrEntryId: string) => void;
  appendLocalAiChatPair: (input: {
    question: string;
    response: AiAnalyzeResponseDto;
    requestPayload?: AiAnalyzeRequestPayload;
  }) => void;
  runAiAnalysis: (
    payload: AiAnalyzeRequestPayload,
    options?: { recordInChat?: boolean; suppressResultToast?: boolean }
  ) => Promise<AiAnalyzeResponseDto | null>;

  // Profile actions
  selectBusiness: (businessId: string) => boolean;
  selectDemoProfile: (demoKey: DemoKey) => boolean;
  createLocalBusiness: (input: {
    name: string;
    type: string;
    locationText?: string | null;
    referenceRegion?: ReferenceRegion | null;
    targetMarginPct?: number | null;
    targetMarginIsExample?: boolean;
  }) => Business | null;
  updateActiveBusiness: (
    patch: Partial<
      Pick<
        Business,
        | 'name'
        | 'type'
        | 'locationText'
        | 'referenceRegion'
        | 'targetMarginPct'
        | 'targetMarginIsExample'
        | 'priceAlertThresholdPct'
        | 'manualPriceStaleDays'
      >
    >
  ) => boolean;
  resetDemoProfile: (demoKey: DemoKey) => boolean;

  // Ingredient & price actions
  addIngredient: (input: {
    name: string;
    quantity: number;
    purchaseUnit: Unit;
    totalPriceRp: number;
    isExplicitFree?: boolean;
    actualDate: string;
    supplier?: string | null;
    note?: string | null;
    recordAsCashPurchase: boolean;
    paymentMethod?: PaymentMethod;
    mappingType: MappingType;
    commodityId?: string | null;
    commodityLabel?: string | null;
    commodityUnit?: string | null;
    mappingConfirmed?: boolean;
  }) => Ingredient | null;
  updateIngredientMapping: (input: {
    ingredientId: string;
    name?: string;
    mappingType: MappingType;
    commodityId?: string | null;
    commodityLabel?: string | null;
    commodityUnit?: string | null;
    confirmed: boolean;
  }) => boolean;
  archiveOrDeleteIngredient: (ingredientId: string) => 'archived' | 'deleted' | null;
  recordPriceQuote: (input: {
    ingredientId: string;
    quantity: number;
    purchaseUnit: Unit;
    totalPriceRp: number;
    isExplicitFree?: boolean;
    actualDate: string;
    supplier?: string | null;
    note?: string | null;
  }) => boolean;
  recordPurchase: (input: {
    ingredientId: string;
    quantity: number;
    unit: Unit;
    totalRp: number;
    isExplicitFree?: boolean;
    date: string;
    paymentMethod: PaymentMethod;
    supplier?: string | null;
    note?: string | null;
    idempotencyKey?: string;
  }) => Purchase | null;
  deletePurchase: (purchaseId: string) => boolean;

  // Product & recipe actions
  saveProductWithRecipe: (input: {
    productId?: string;
    name: string;
    sellingPriceRp: number;
    pricingMode: 'portion' | 'batch';
    batchYield: number;
    extraProductionCostRp: number;
    targetMarginPct?: number | null;
    assumedDailyVolume?: number | null;
    items: Array<{ ingredientId: string; quantity: number; unit: Unit }>;
  }) => Product | null;
  applyProductSellingPrice: (productId: string, newPriceRp: number) => boolean;
  archiveOrDeleteProduct: (productId: string) => 'archived' | 'deleted' | null;

  // Financial actions
  recordSale: (input: {
    productId: string;
    date: string;
    quantity: number;
    sellPriceRpOverride?: number;
    hppManualOverrideRp?: number | null;
    paymentMethod: PaymentMethod;
    note?: string | null;
    idempotencyKey?: string;
  }) => Sale | null;
  editSale: (input: {
    saleId: string;
    quantity: number;
    sellPriceRpSnapshot: number;
    hppRpSnapshot: number;
    note?: string | null;
    reason: string;
  }) => boolean;
  deleteSale: (saleId: string) => boolean;
  recordExpense: (input: {
    date: string;
    type: ExpenseType;
    category: string;
    amountRp: number;
    note?: string | null;
    idempotencyKey?: string;
  }) => Expense | null;
  deleteExpense: (expenseId: string) => boolean;
  recordCashAdjustment: (input: {
    date: string;
    direction: 'in' | 'out';
    amountRp: number;
    reason: 'capital' | 'draw' | 'other';
    note?: string | null;
    idempotencyKey?: string;
  }) => CashAdjustment | null;
  deleteCashAdjustment: (adjustmentId: string) => boolean;

  // Market & Risk actions
  syncMarketForActiveProfile: (forceRefresh?: boolean) => Promise<void>;
  simulateDemoShock: (commodityId: string, changePct: number) => Alert[];
  updateAlertStatus: (
    alertId: string,
    status: AlertStatus,
    resolutionAction?: AlertResolutionAction | null
  ) => boolean;

  // Scenario actions
  saveScenario: (scenario: Scenario) => boolean;
  deleteScenario: (scenarioId: string) => boolean;
}

const AppContext = createContext<AppContextValue | null>(null);

export function AppProvider({
  children,
  repository,
  cloudRepository,
}: {
  children: React.ReactNode;
  repository?: AppStateRepository;
  cloudRepository?: SupabaseBusinessRepository | null;
}) {
  const auth = useOptionalAuth();
  const repoRef = useRef<AppStateRepository>(repository ?? new LocalStorageAppRepository());
  const cloudRepoRef = useRef<SupabaseBusinessRepository | null>(
    cloudRepository !== undefined
      ? cloudRepository
      : supabase
        ? new SupabaseBusinessRepository(supabase)
        : null
  );
  const initialLoad = useMemo(() => repoRef.current.load(), []);

  const [state, setState] = useState<PersistedAppState>(initialLoad.state);
  const [cloudLoading, setCloudLoading] = useState(false);
  const [cloudSyncing, setCloudSyncing] = useState(false);
  const [cloudError, setCloudError] = useState<string | null>(null);
  const [cloudBusinessId, setCloudBusinessId] = useState<string | null>(null);
  const [cloudResolvedForUserId, setCloudResolvedForUserId] = useState<string | null>(null);
  const cloudBusinessIdRef = useRef<string | null>(null);
  cloudBusinessIdRef.current = cloudBusinessId;
  const [privacyConsents, setPrivacyConsents] = useState<Record<ConsentType, ConsentRecord> | null>(
    null
  );
  const [quarantinedNotice, setQuarantinedNotice] = useState<string | null>(
    initialLoad.quarantinedNotice
  );
  const [storageConflictNotice, setStorageConflictNotice] = useState<string | null>(null);
  const [toasts, setToasts] = useState<ToastMessage[]>([]);
  const [marketSync, setMarketSync] = useState<MarketSyncStatus>({
    syncing: false,
    lastSyncedAt: null,
    lastMeta: null,
    error: null,
    succeededCount: 0,
    failedCommodities: [],
    partialFailure: false,
  });
  const [aiSession, setAiSession] = useState<AiAnalysisSessionState>({
    loading: false,
    error: null,
    result: null,
    lastRequestPayload: null,
  });
  const [aiUserQuota, setAiUserQuota] = useState<UserDailyQuotaDto | null>(null);
  const [riskAiExplanationsByBusinessId, setRiskAiExplanationsByBusinessId] = useState<
    Record<string, Record<string, RiskAiExplanationEntry>>
  >({});
  const [aiHistoryPersistEnabled, setAiHistoryPersistEnabledState] = useState<boolean>(() => {
    try {
      return window.localStorage.getItem(AI_HISTORY_OPTIN_KEY) === 'true';
    } catch {
      return false;
    }
  });
  const [aiSessionsByBusinessId, setAiSessionsByBusinessId] = useState<
    Record<string, AiChatSession[]>
  >(() => {
    try {
      if (window.localStorage.getItem(AI_HISTORY_OPTIN_KEY) !== 'true') return {};
      const init: Record<string, AiChatSession[]> = {};
      for (const b of initialLoad.state.businesses) {
        const loaded = loadPersistedSessionsForBusiness(b.id);
        if (loaded.length > 0) init[b.id] = loaded;
      }
      return init;
    } catch {
      return {};
    }
  });
  const [activeAiSessionIdByBusiness, setActiveAiSessionIdByBusiness] = useState<
    Record<string, string | null>
  >(() => {
    try {
      if (window.localStorage.getItem(AI_HISTORY_OPTIN_KEY) !== 'true') return {};
      const init: Record<string, string | null> = {};
      for (const b of initialLoad.state.businesses) {
        const loaded = loadPersistedSessionsForBusiness(b.id);
        if (loaded.length > 0) init[b.id] = loaded[0]!.id;
      }
      return init;
    } catch {
      return {};
    }
  });
  const activeAiSessionIdRef = useRef(activeAiSessionIdByBusiness);
  activeAiSessionIdRef.current = activeAiSessionIdByBusiness;
  const [aiExternalConsent, setAiExternalConsentState] = useState<boolean>(() => {
    try {
      const saved = window.localStorage.getItem(AI_CONSENT_STORAGE_KEY);
      if (saved === 'true') return true;
      if (saved === 'false') return false;
    } catch {
      // Ignore restricted storage
    }
    return false;
  });

  // Track active business & cancel controllers so late async responses are NEVER applied to wrong profile (F01.4, F09.7, T37)
  const stateRef = useRef(state);
  stateRef.current = state;
  const profileEpochRef = useRef(0);
  const aiAbortRef = useRef<AbortController | null>(null);
  const aiInflightRef = useRef(false);
  const marketAbortRef = useRef<AbortController | null>(null);
  const marketSyncInflightRef = useRef(false);
  const lastAutoSyncByBizRef = useRef<Record<string, number>>({});
  const toastTimersRef = useRef<Set<number>>(new Set());

  const pushToast = useCallback((tone: ToastMessage['tone'], message: string) => {
    const id = `toast-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`;
    setToasts((prev) => {
      const latest = prev[prev.length - 1];
      if (latest && latest.tone === tone && latest.message === message) {
        return prev;
      }
      return [...prev.slice(-2), { id, tone, message }];
    });
    const timerId = window.setTimeout(() => {
      toastTimersRef.current.delete(timerId);
      setToasts((prev) => prev.filter((t) => t.id !== id));
    }, 5500);
    toastTimersRef.current.add(timerId);
  }, []);

  const setAiExternalConsent = useCallback(
    (granted: boolean) => {
      setAiExternalConsentState(granted);
      setApiAiConsentHeader(granted);
      if (!granted) {
        void clearAiBackendCache(stateRef.current.activeBusinessId ?? undefined);
      }
      if (auth?.user?.id && cloudRepoRef.current) {
        void cloudRepoRef.current
          .upsertPrivacyConsent(auth.user.id, 'ai_external_processing', granted)
          .then((record) => {
            setPrivacyConsents((prev) =>
              prev ? { ...prev, ai_external_processing: record } : prev
            );
            pushToast(
              granted ? 'success' : 'info',
              granted
                ? 'Persetujuan Asisten AI aktif dan tersimpan di akun Anda.'
                : 'Persetujuan Asisten AI dinonaktifkan.'
            );
          })
          .catch(() => {
            pushToast('error', 'Gagal menyimpan preferensi izin AI ke akun cloud.');
          });
      } else {
        try {
          window.localStorage.setItem(AI_CONSENT_STORAGE_KEY, granted ? 'true' : 'false');
        } catch {
          // Ignore storage error for consent preference
        }
        pushToast(
          granted ? 'success' : 'info',
          granted ? 'Persetujuan Asisten AI diaktifkan.' : 'Persetujuan Asisten AI dinonaktifkan.'
        );
      }
    },
    [auth?.user?.id, pushToast]
  );

  useEffect(() => {
    setApiAiConsentHeader(aiExternalConsent);
  }, [aiExternalConsent]);

  const aiHistoryPersistRef = useRef(aiHistoryPersistEnabled);
  aiHistoryPersistRef.current = aiHistoryPersistEnabled;

  const setAiHistoryPersistEnabled = useCallback(
    (enabled: boolean) => {
      setAiHistoryPersistEnabledState(enabled);
      aiHistoryPersistRef.current = enabled;
      if (auth?.user?.id && cloudRepoRef.current) {
        void cloudRepoRef.current
          .upsertPrivacyConsent(auth.user.id, 'ai_chat_history', enabled)
          .then((record) => {
            setPrivacyConsents((prev) => (prev ? { ...prev, ai_chat_history: record } : prev));
            pushToast(
              enabled ? 'success' : 'info',
              enabled
                ? 'Penyimpanan riwayat percakapan AI diaktifkan.'
                : 'Penyimpanan riwayat percakapan AI dinonaktifkan.'
            );
          })
          .catch(() => {
            pushToast('error', 'Gagal menyimpan preferensi riwayat percakapan ke akun cloud.');
          });
      } else {
        try {
          window.localStorage.setItem(AI_HISTORY_OPTIN_KEY, enabled ? 'true' : 'false');
          if (!enabled) {
            for (const b of stateRef.current.businesses) {
              if (b.id !== cloudBusinessIdRef.current) {
                clearPersistedChatForBusiness(b.id);
              }
            }
          } else {
            const bid = stateRef.current.activeBusinessId;
            if (bid && bid !== cloudBusinessIdRef.current) {
              setAiSessionsByBusinessId((prev) => {
                const current = prev[bid] ?? [];
                savePersistedSessionsForBusiness(bid, current);
                return prev;
              });
            }
          }
        } catch {
          // Ignore storage error
        }
        pushToast(
          enabled ? 'success' : 'info',
          enabled
            ? 'Penyimpanan riwayat percakapan AI diaktifkan.'
            : 'Penyimpanan riwayat percakapan AI dinonaktifkan.'
        );
      }
    },
    [auth?.user?.id, pushToast]
  );

  // Abort pending async controllers and clear toast timers on unmount to prevent memory leaks
  useEffect(() => {
    const timers = toastTimersRef.current;
    return () => {
      aiAbortRef.current?.abort();
      marketAbortRef.current?.abort();
      for (const timerId of timers) {
        window.clearTimeout(timerId);
      }
      timers.clear();
    };
  }, []);

  const dismissToast = useCallback((id: string) => {
    setToasts((prev) => prev.filter((t) => t.id !== id));
  }, []);

  // Listen for multi-tab LocalStorage edits (PRD 9.3)
  useEffect(() => {
    const handler = (e: StorageEvent) => {
      if (e.key === STORAGE_KEY) {
        setStorageConflictNotice(
          'Data diubah dari tab browser lain. Muat ulang halaman agar data tetap sinkron.'
        );
      }
    };
    window.addEventListener('storage', handler);
    return () => window.removeEventListener('storage', handler);
  }, []);

  // Atomic persistence helper: NEVER writes authenticated cloud business records into browser LocalStorage (Phase 3.6)
  const commitState = useCallback(
    (nextState: PersistedAppState): boolean => {
      try {
        const cId = cloudBusinessIdRef.current;
        const localOnlyState = cId ? stripBusinessFromState(nextState, cId) : nextState;
        repoRef.current.save(localOnlyState);
        stateRef.current = nextState;
        setState(nextState);
        return true;
      } catch (err) {
        const msg =
          err instanceof Error
            ? err.message
            : 'Gagal menyimpan data ke penyimpanan lokal browser.';
        pushToast('error', msg);
        return false;
      }
    },
    [pushToast]
  );

  const abortInflightForProfileSwitch = useCallback(() => {
    profileEpochRef.current += 1;
    aiAbortRef.current?.abort();
    aiAbortRef.current = null;
    aiInflightRef.current = false;
    marketAbortRef.current?.abort();
    marketAbortRef.current = null;
    marketSyncInflightRef.current = false;
    setAiSession({ loading: false, error: null, result: null, lastRequestPayload: null });
    setMarketSync((prev) => ({
      ...prev,
      syncing: false,
      error: null,
      failedCommodities: [],
      partialFailure: false,
    }));
  }, []);

  const refreshCloudData = useCallback(
    async (options?: { preferActivate?: boolean; silent?: boolean }) => {
      const uid = auth?.user?.id;
      const cloudRepo = cloudRepoRef.current;
      if (!uid || !cloudRepo) return;

      const epoch = profileEpochRef.current;
      const isSilentReload = Boolean(options?.silent);
      if (!isSilentReload) {
        setCloudLoading(true);
      }
      setCloudError(null);
      try {
        const bundle = await cloudRepo.loadAccountBundle(uid);
        if (epoch !== profileEpochRef.current) return;

        const prevCloudId = cloudBusinessIdRef.current;
        const nextCloudId = bundle.business?.id ?? null;
        cloudBusinessIdRef.current = nextCloudId;
        setCloudBusinessId(nextCloudId);
        setPrivacyConsents(bundle.consents);

        const aiConsent = bundle.consents.ai_external_processing.granted;
        const histConsent = bundle.consents.ai_chat_history.granted;
        setAiExternalConsentState(aiConsent);
        setApiAiConsentHeader(aiConsent);
        setAiHistoryPersistEnabledState(histConsent);
        aiHistoryPersistRef.current = histConsent;

        const merged = mergeCloudBundleIntoState(
          stateRef.current,
          bundle,
          prevCloudId,
          Boolean(options?.preferActivate)
        );
        stateRef.current = merged;
        setState(merged);

        if (bundle.business) {
          const bid = bundle.business.id;
          const mappedSessions: AiChatSession[] = bundle.conversations.map((c) => ({
            id: c.id,
            businessId: bid,
            title: c.title,
            createdAt: c.createdAt,
            updatedAt: c.updatedAt,
            entries: c.entries.map((m) => ({
              id: m.id,
              pairId: m.pairId,
              role: m.role,
              content: m.content,
              response: m.response,
              dataFingerprint: m.dataFingerprint,
              createdAt: m.createdAt,
            })),
          }));
          setAiSessionsByBusinessId((prev) => ({ ...prev, [bid]: mappedSessions }));
          setActiveAiSessionIdByBusiness((prev) => ({
            ...prev,
            [bid]: mappedSessions[0]?.id ?? null,
          }));
        }
      } catch (err) {
        if (epoch !== profileEpochRef.current) return;
        const msg =
          err instanceof Error
            ? err.message
            : 'Gagal memuat data usaha dari server. Periksa koneksi internet Anda.';
        setCloudError(msg);
        // NEVER silently fall back to Demo Putra when cloud loading fails!
        if (options?.preferActivate && !cloudBusinessIdRef.current) {
          const cleared: PersistedAppState = { ...stateRef.current, activeBusinessId: null };
          stateRef.current = cleared;
          setState(cleared);
        }
        pushToast('error', msg);
      } finally {
        if (epoch === profileEpochRef.current) {
          setCloudResolvedForUserId(uid);
          if (!isSilentReload) {
            setCloudLoading(false);
          }
        }
      }
    },
    [auth?.user, pushToast]
  );

  // Sync cloud account lifecycle on login / logout / account switch (strict isolation & zero state leakage)
  const prevAuthUserIdRef = useRef<string | null>(null);
  useEffect(() => {
    const currentUid = auth?.user?.id ?? null;
    const prevUid = prevAuthUserIdRef.current;
    if (currentUid === prevUid) return;
    prevAuthUserIdRef.current = currentUid;

    abortInflightForProfileSwitch();

    if (!currentUid) {
      // Logout: purge all cloud business data, AI sessions, risk explanations & backend AI cache
      const oldCloudId = cloudBusinessIdRef.current;
      void clearAiBackendCache(oldCloudId ?? undefined);
      cloudBusinessIdRef.current = null;
      setCloudBusinessId(null);
      setCloudResolvedForUserId(null);
      setCloudError(null);
      setPrivacyConsents(null);
      setAiUserQuota(null);
      setAiExternalConsentState(false);
      setApiAiConsentHeader(false);
      setAiHistoryPersistEnabledState(false);
      aiHistoryPersistRef.current = false;

      const cleanedBase = oldCloudId
        ? stripBusinessFromState(stateRef.current, oldCloudId)
        : stateRef.current;
      const loggedOutState: PersistedAppState = {
        ...cleanedBase,
        activeBusinessId: null,
      };
      stateRef.current = loggedOutState;
      setState(loggedOutState);
      try {
        repoRef.current.save(loggedOutState);
      } catch {
        // Ignore restricted storage on logout
      }

      if (oldCloudId) {
        setAiSessionsByBusinessId((prev) => {
          const copy = { ...prev };
          delete copy[oldCloudId];
          return copy;
        });
        setActiveAiSessionIdByBusiness((prev) => {
          const copy = { ...prev };
          delete copy[oldCloudId];
          return copy;
        });
        setRiskAiExplanationsByBusinessId((prev) => {
          const copy = { ...prev };
          delete copy[oldCloudId];
          return copy;
        });
      }
      return;
    }

    if (prevUid) {
      const oldCloudId = cloudBusinessIdRef.current;
      void clearAiBackendCache(oldCloudId ?? undefined);
      cloudBusinessIdRef.current = null;
      setCloudBusinessId(null);
      setCloudError(null);
      setPrivacyConsents(null);
      setAiUserQuota(null);
      const cleanedBase = oldCloudId
        ? stripBusinessFromState(stateRef.current, oldCloudId)
        : stateRef.current;
      const switchedState: PersistedAppState = {
        ...cleanedBase,
        activeBusinessId: null,
      };
      stateRef.current = switchedState;
      setState(switchedState);
      if (oldCloudId) {
        setAiSessionsByBusinessId((prev) => {
          const copy = { ...prev };
          delete copy[oldCloudId];
          return copy;
        });
        setActiveAiSessionIdByBusiness((prev) => {
          const copy = { ...prev };
          delete copy[oldCloudId];
          return copy;
        });
        setRiskAiExplanationsByBusinessId((prev) => {
          const copy = { ...prev };
          delete copy[oldCloudId];
          return copy;
        });
      }
    }

    if (!cloudRepoRef.current) {
      setCloudResolvedForUserId(currentUid);
      return;
    }

    setCloudResolvedForUserId(null);
    void refreshCloudData({ preferActivate: true });
  }, [auth?.user?.id, abortInflightForProfileSwitch, refreshCloudData]);

  const isCloudBusinessActive = useCallback(
    (businessId: string | null | undefined): boolean =>
      Boolean(
        auth?.user?.id &&
        cloudRepoRef.current &&
        cloudBusinessIdRef.current &&
        businessId &&
        businessId === cloudBusinessIdRef.current
      ),
    [auth?.user?.id]
  );

  // Syncs a cloud mutation to Supabase FIRST and ONLY confirms success after server acknowledgment
  const executeCloudSync = useCallback(
    (
      prevSnapshot: PersistedAppState,
      optimisticNext: PersistedAppState,
      syncFn: (repo: SupabaseBusinessRepository, userId: string) => Promise<void>,
      successMsg: string,
      options?: { reloadAfter?: boolean; toastTone?: ToastMessage['tone'] }
    ) => {
      const repo = cloudRepoRef.current;
      const uid = auth?.user?.id;
      if (!repo || !uid) return;

      setCloudSyncing(true);
      void syncFn(repo, uid)
        .then(async () => {
          if (options?.reloadAfter) {
            await refreshCloudData({ preferActivate: true, silent: true });
          } else {
            stateRef.current = optimisticNext;
            setState(optimisticNext);
          }
          pushToast(options?.toastTone ?? 'success', successMsg);
        })
        .catch((err) => {
          // Roll back cleanly — NEVER show false success toast when cloud write fails!
          stateRef.current = prevSnapshot;
          setState(prevSnapshot);
          pushToast(
            'error',
            err instanceof Error
              ? err.message
              : 'Koneksi terputus. Data belum berhasil disimpan ke server.'
          );
        })
        .finally(() => {
          setCloudSyncing(false);
        });
    },
    [auth?.user?.id, pushToast, refreshCloudData]
  );

  const createCloudBusiness = useCallback(
    async (input: {
      name: string;
      type: string;
      locationText?: string | null;
      referenceRegion?: ReferenceRegion | null;
      targetMarginPct?: number | null;
      targetMarginIsExample?: boolean;
      onError?: (message: string) => void;
    }): Promise<Business | null> => {
      const repo = cloudRepoRef.current;
      const user = auth?.user;
      if (!repo || !user) {
        const msg = 'Sesi masuk tidak ditemukan. Silakan masuk ulang dengan Google terlebih dahulu.';
        input.onError?.(msg);
        pushToast('error', msg);
        return null;
      }

      setCloudSyncing(true);
      try {
        await repo.ensureBusinessOnboarding({
          fullName: user.fullName,
          email: user.email,
          name: input.name,
          type: input.type,
          locationText: input.locationText,
          referenceRegion: input.referenceRegion,
          targetMarginPct: input.targetMarginPct,
          targetMarginIsExample: input.targetMarginIsExample,
        });
        await refreshCloudData({ preferActivate: true });
        const created = stateRef.current.businesses.find(
          (b) => b.id === cloudBusinessIdRef.current
        );
        if (!created) {
          const msg =
            'Profil usaha berhasil dikirim, tetapi gagal memuat ulang data dari server. Silakan coba muat ulang.';
          input.onError?.(msg);
          pushToast('error', msg);
          return null;
        }
        pushToast('success', `Usaha "${input.name.trim()}" berhasil disimpan di akun Anda.`);
        return created;
      } catch (err) {
        const msg =
          err instanceof Error ? err.message : 'Gagal membuat profil usaha di akun cloud.';
        input.onError?.(msg);
        pushToast('error', msg);
        return null;
      } finally {
        setCloudSyncing(false);
      }
    },
    [auth?.user, pushToast, refreshCloudData]
  );

  const importLegacyLocalToCloud = useCallback(
    async (
      candidate: LegacyLocalBusinessCandidate,
      removeLocalAfter: boolean
    ): Promise<{
      ok: boolean;
      alreadyImported?: boolean;
      summary?: Record<string, number>;
      message: string;
    }> => {
      const repo = cloudRepoRef.current;
      const user = auth?.user;
      if (!repo || !user) {
        return {
          ok: false,
          message: 'Masuk ke akun cloud terlebih dahulu sebelum mengimpor data lokal.',
        };
      }

      setCloudSyncing(true);
      try {
        let targetBizId = cloudBusinessIdRef.current;
        if (!targetBizId) {
          targetBizId = await repo.ensureBusinessOnboarding({
            fullName: user.fullName,
            email: user.email,
            name: candidate.business.name,
            type: candidate.business.type,
            locationText: candidate.business.locationText,
            referenceRegion: candidate.business.referenceRegion,
            targetMarginPct: candidate.business.targetMarginPct,
            targetMarginIsExample: candidate.business.targetMarginIsExample,
          });
        }

        const res = await repo.importLegacyBusinessAtomic({
          businessId: targetBizId,
          idempotencyKey: candidate.idempotencyKey,
          sourceFingerprint: candidate.sourceFingerprint,
          payload: candidate.payload,
        });

        // ONLY remove local legacy business AFTER server verified import succeeded!
        if (removeLocalAfter) {
          removeImportedLegacyBusiness(candidate.business.id);
        }

        await refreshCloudData({ preferActivate: true });
        const msg = res.alreadyImported
          ? 'Data lokal tersebut sudah pernah diimpor sebelumnya (tidak ada duplikasi dibuat).'
          : `Data usaha "${candidate.business.name}" berhasil dimigrasikan ke akun cloud Anda.`;
        pushToast('success', msg);
        return {
          ok: true,
          alreadyImported: res.alreadyImported,
          summary: res.summary,
          message: msg,
        };
      } catch (err) {
        const msg =
          err instanceof Error
            ? err.message
            : 'Impor data lokal gagal. Data lokal Anda tetap aman dan tidak dihapus.';
        pushToast('error', msg);
        return { ok: false, message: msg };
      } finally {
        setCloudSyncing(false);
      }
    },
    [auth?.user, pushToast, refreshCloudData]
  );

  const activeBusiness = useMemo(
    () => state.businesses.find((b) => b.id === state.activeBusinessId) ?? null,
    [state.businesses, state.activeBusinessId]
  );

  const activeBusinessId = activeBusiness?.id ?? null;

  const activeIngredients = useMemo(
    () => (activeBusinessId ? state.ingredients.filter((i) => i.businessId === activeBusinessId) : []),
    [state.ingredients, activeBusinessId]
  );
  const activePriceEntries = useMemo(
    () => (activeBusinessId ? state.priceEntries.filter((e) => e.businessId === activeBusinessId) : []),
    [state.priceEntries, activeBusinessId]
  );
  const activeProducts = useMemo(
    () => (activeBusinessId ? state.products.filter((p) => p.businessId === activeBusinessId) : []),
    [state.products, activeBusinessId]
  );
  const activeRecipeItems = useMemo(
    () => (activeBusinessId ? state.recipeItems.filter((r) => r.businessId === activeBusinessId) : []),
    [state.recipeItems, activeBusinessId]
  );
  const activeSales = useMemo(
    () => (activeBusinessId ? state.sales.filter((s) => s.businessId === activeBusinessId) : []),
    [state.sales, activeBusinessId]
  );
  const activePurchases = useMemo(
    () => (activeBusinessId ? state.purchases.filter((p) => p.businessId === activeBusinessId) : []),
    [state.purchases, activeBusinessId]
  );
  const activeExpenses = useMemo(
    () => (activeBusinessId ? state.expenses.filter((e) => e.businessId === activeBusinessId) : []),
    [state.expenses, activeBusinessId]
  );
  const activeCashAdjustments = useMemo(
    () =>
      activeBusinessId
        ? state.cashAdjustments.filter((a) => a.businessId === activeBusinessId)
        : [],
    [state.cashAdjustments, activeBusinessId]
  );
  const activeAlerts = useMemo(
    () => (activeBusinessId ? state.alerts.filter((a) => a.businessId === activeBusinessId) : []),
    [state.alerts, activeBusinessId]
  );
  const activeScenarios = useMemo(
    () => (activeBusinessId ? state.scenarios.filter((s) => s.businessId === activeBusinessId) : []),
    [state.scenarios, activeBusinessId]
  );

  const activeObservations = useMemo(() => {
    if (!activeBusiness) return [];
    const pool =
      activeBusiness.mode === 'demo' ? state.demoObservations : state.liveObservations;
    if (!activeBusiness.referenceRegion) return pool;
    return pool.filter((o) => o.regionKey === activeBusiness.referenceRegion?.key);
  }, [activeBusiness, state.demoObservations, state.liveObservations]);

  const unreadAlertsCount = useMemo(
    () => activeAlerts.filter((a) => a.status === 'unread').length,
    [activeAlerts]
  );

  // Deterministic business-state fingerprint for AI cache invalidation & stale-history banner (Sections 22 & 23)
  const activeDataFingerprint = useMemo(() => {
    if (!activeBusiness) return 'none';
    const latestPriceTs = activePriceEntries.reduce(
      (max, p) => (p.recordedAt > max ? p.recordedAt : max),
      ''
    );
    const latestSaleTs = activeSales.reduce(
      (max, s) => (s.createdAt > max ? s.createdAt : max),
      ''
    );
    const latestPurchaseTs = activePurchases.reduce(
      (max, p) => (p.createdAt > max ? p.createdAt : max),
      ''
    );
    const latestAlertTs = activeAlerts.reduce(
      (max, a) => (a.updatedAt > max ? a.updatedAt : max),
      ''
    );
    const rawFp = [
      activeBusiness.id,
      activeBusiness.updatedAt,
      activeIngredients.length,
      activePriceEntries.length,
      latestPriceTs,
      activeProducts.length,
      activeRecipeItems.length,
      activeSales.length,
      latestSaleTs,
      activePurchases.length,
      latestPurchaseTs,
      activeExpenses.length,
      activeCashAdjustments.length,
      activeAlerts.length,
      latestAlertTs,
      activeScenarios.length,
      activeObservations.length,
    ].join('|');
    // Compact deterministic 64-bit dual-FNV fingerprint (always <= 36 chars, well under backend schema limit)
    let h1 = 0x811c9dc5;
    let h2 = 0x01000193;
    for (let i = 0; i < rawFp.length; i++) {
      const c = rawFp.charCodeAt(i);
      h1 = Math.imul(h1 ^ c, 0x01000193);
      h2 = Math.imul(h2 ^ (c + i), 0x85ebca6b);
    }
    return `fp-${(h1 >>> 0).toString(16).padStart(8, '0')}${(h2 >>> 0).toString(16).padStart(8, '0')}-${activeSales.length}-${activeAlerts.length}`;
  }, [
    activeBusiness,
    activeIngredients.length,
    activePriceEntries,
    activeProducts.length,
    activeRecipeItems.length,
    activeSales,
    activePurchases,
    activeExpenses.length,
    activeCashAdjustments.length,
    activeAlerts,
    activeScenarios.length,
    activeObservations.length,
  ]);
  const activeDataFingerprintRef = useRef(activeDataFingerprint);
  activeDataFingerprintRef.current = activeDataFingerprint;

  const selectBusiness = useCallback(
    (businessId: string): boolean => {
      try {
        const prevActiveId = stateRef.current.activeBusinessId;
        abortInflightForProfileSwitch();
        const next = selectBusinessState(stateRef.current, businessId);
        const ok = commitState(next);
        if (ok && businessId !== prevActiveId) {
          const targetBiz = next.businesses.find((b) => b.id === businessId);
          if (targetBiz) {
            pushToast('info', `Beralih ke profil "${targetBiz.name}".`);
          }
        }
        return ok;
      } catch (err) {
        pushToast('error', err instanceof Error ? err.message : 'Gagal mengganti profil.');
        return false;
      }
    },
    [abortInflightForProfileSwitch, commitState, pushToast]
  );

  const selectDemoProfile = useCallback(
    (demoKey: DemoKey): boolean => {
      const targetId = demoKey === 'putra' ? PUTRA_BUSINESS_ID : RANI_BUSINESS_ID;
      return selectBusiness(targetId);
    },
    [selectBusiness]
  );

  const createLocalBusiness = useCallback(
    (input: {
      name: string;
      type: string;
      locationText?: string | null;
      referenceRegion?: ReferenceRegion | null;
      targetMarginPct?: number | null;
      targetMarginIsExample?: boolean;
    }): Business | null => {
      try {
        abortInflightForProfileSwitch();
        const { nextState, business } = createLocalBusinessState(stateRef.current, input);
        if (!commitState(nextState)) return null;
        pushToast('success', `Profil "${business.name}" berhasil dibuat.`);
        return business;
      } catch (err) {
        pushToast('error', err instanceof Error ? err.message : 'Gagal membuat profil usaha.');
        return null;
      }
    },
    [abortInflightForProfileSwitch, commitState, pushToast]
  );

  const updateActiveBusiness = useCallback(
    (
      patch: Partial<
        Pick<
          Business,
          | 'name'
          | 'type'
          | 'locationText'
          | 'referenceRegion'
          | 'targetMarginPct'
          | 'targetMarginIsExample'
          | 'priceAlertThresholdPct'
          | 'manualPriceStaleDays'
        >
      >
    ): boolean => {
      const bid = stateRef.current.activeBusinessId;
      if (!bid) return false;
      const prevSnapshot = stateRef.current;
      try {
        const next = updateBusinessProfileState(prevSnapshot, bid, patch);
        if (isCloudBusinessActive(bid)) {
          executeCloudSync(
            prevSnapshot,
            next,
            (repo, uid) => repo.updateBusinessAndSettings(uid, bid, patch),
            'Pengaturan berhasil disimpan.'
          );
          return true;
        }
        if (!commitState(next)) return false;
        pushToast('success', 'Pengaturan berhasil disimpan.');
        return true;
      } catch (err) {
        pushToast('error', err instanceof Error ? err.message : 'Gagal memperbarui profil.');
        return false;
      }
    },
    [commitState, executeCloudSync, isCloudBusinessActive, pushToast]
  );

  const resetDemoProfile = useCallback(
    (demoKey: DemoKey): boolean => {
      try {
        abortInflightForProfileSwitch();
        const targetId = demoKey === 'putra' ? PUTRA_BUSINESS_ID : RANI_BUSINESS_ID;
        setAiSessionsByBusinessId((prev) => ({ ...prev, [targetId]: [] }));
        setActiveAiSessionIdByBusiness((prev) => ({ ...prev, [targetId]: null }));
        setRiskAiExplanationsByBusinessId((prev) => ({ ...prev, [targetId]: {} }));
        clearPersistedChatForBusiness(targetId);
        const next = resetDemoProfileState(stateRef.current, demoKey, getJakartaToday());
        if (!commitState(next)) return false;
        pushToast(
          'success',
          `Profil demo ${demoKey === 'putra' ? 'Putra' : 'Bu Rani'} berhasil direset ke kondisi awal.`
        );
        return true;
      } catch (err) {
        pushToast('error', err instanceof Error ? err.message : 'Gagal mereset profil demo.');
        return false;
      }
    },
    [abortInflightForProfileSwitch, commitState, pushToast]
  );

  const addIngredient = useCallback(
    (input: {
      name: string;
      quantity: number;
      purchaseUnit: Unit;
      totalPriceRp: number;
      isExplicitFree?: boolean;
      actualDate: string;
      supplier?: string | null;
      note?: string | null;
      recordAsCashPurchase: boolean;
      paymentMethod?: PaymentMethod;
      mappingType: MappingType;
      commodityId?: string | null;
      commodityLabel?: string | null;
      commodityUnit?: string | null;
      mappingConfirmed?: boolean;
    }): Ingredient | null => {
      const bid = stateRef.current.activeBusinessId;
      if (!bid) return null;
      const prevSnapshot = stateRef.current;
      try {
        const { nextState, ingredient } = addIngredientWithInitialPriceState(prevSnapshot, {
          ...input,
          businessId: bid,
        });
        const msg = input.recordAsCashPurchase
          ? `Bahan "${ingredient.name}" & pembelian berhasil dicatat. Anda dapat menggunakannya dalam resep produk.`
          : `Bahan "${ingredient.name}" berhasil ditambahkan. Anda dapat menggunakannya dalam resep produk.`;
        if (isCloudBusinessActive(bid)) {
          const initialEntry = nextState.priceEntries.find(
            (pe) => pe.ingredientId === ingredient.id && pe.businessId === bid
          );
          const initialPur = nextState.purchases.find(
            (p) => p.ingredientId === ingredient.id && p.businessId === bid
          );
          executeCloudSync(
            prevSnapshot,
            nextState,
            (repo, uid) => repo.syncIngredientInsert(uid, ingredient, initialEntry, initialPur),
            msg,
            { reloadAfter: true }
          );
          return ingredient;
        }
        if (!commitState(nextState)) return null;
        pushToast('success', msg);
        return ingredient;
      } catch (err) {
        pushToast('error', err instanceof Error ? err.message : 'Gagal menambahkan bahan.');
        return null;
      }
    },
    [commitState, executeCloudSync, isCloudBusinessActive, pushToast]
  );

  const updateIngredientMapping = useCallback(
    (input: {
      ingredientId: string;
      name?: string;
      mappingType: MappingType;
      commodityId?: string | null;
      commodityLabel?: string | null;
      commodityUnit?: string | null;
      confirmed: boolean;
    }): boolean => {
      const bid = stateRef.current.activeBusinessId;
      if (!bid) return false;
      const prevSnapshot = stateRef.current;
      try {
        const next = updateIngredientMappingState(prevSnapshot, { ...input, businessId: bid });
        if (isCloudBusinessActive(bid)) {
          const updated = next.ingredients.find((i) => i.id === input.ingredientId);
          if (updated) {
            executeCloudSync(
              prevSnapshot,
              next,
              (repo, uid) => repo.syncIngredientMapping(uid, updated),
              'Pemetaan komoditas bahan berhasil diperbarui.'
            );
          }
          return true;
        }
        if (!commitState(next)) return false;
        pushToast('success', 'Pemetaan komoditas bahan berhasil diperbarui.');
        return true;
      } catch (err) {
        pushToast('error', err instanceof Error ? err.message : 'Gagal memperbarui pemetaan bahan.');
        return false;
      }
    },
    [commitState, executeCloudSync, isCloudBusinessActive, pushToast]
  );

  const archiveOrDeleteIngredient = useCallback(
    (ingredientId: string): 'archived' | 'deleted' | null => {
      const bid = stateRef.current.activeBusinessId;
      if (!bid) return null;
      const prevSnapshot = stateRef.current;
      try {
        const { nextState, action } = archiveOrDeleteIngredientState(
          prevSnapshot,
          bid,
          ingredientId
        );
        const msg =
          action === 'archived'
            ? 'Bahan diarsipkan (tetap dijaga karena sudah dipakai di resep/riwayat pembelian).'
            : 'Bahan berhasil dihapus permanen.';
        if (isCloudBusinessActive(bid)) {
          executeCloudSync(
            prevSnapshot,
            nextState,
            (repo, uid) =>
              repo.syncIngredientArchiveOrDelete(
                uid,
                ingredientId,
                new Date().toISOString(),
                action === 'deleted'
              ),
            msg,
            { toastTone: 'info' }
          );
          return action;
        }
        if (!commitState(nextState)) return null;
        pushToast('info', msg);
        return action;
      } catch (err) {
        pushToast('error', err instanceof Error ? err.message : 'Gagal menghapus/mengarsipkan bahan.');
        return null;
      }
    },
    [commitState, executeCloudSync, isCloudBusinessActive, pushToast]
  );

  const recordPriceQuote = useCallback(
    (input: {
      ingredientId: string;
      quantity: number;
      purchaseUnit: Unit;
      totalPriceRp: number;
      isExplicitFree?: boolean;
      actualDate: string;
      supplier?: string | null;
      note?: string | null;
    }): boolean => {
      const bid = stateRef.current.activeBusinessId;
      if (!bid) return false;
      const prevSnapshot = stateRef.current;
      try {
        const { nextState, actualAlert } = recordPriceQuoteState(prevSnapshot, {
          ...input,
          businessId: bid,
        });
        const msg = actualAlert
          ? 'Referensi harga pemasok diperbarui (tanpa kas keluar) dan dampak HPP tercatat di Radar.'
          : 'Referensi harga pemasok diperbarui (tidak memengaruhi arus kas).';
        if (isCloudBusinessActive(bid)) {
          const prevIds = new Set(prevSnapshot.priceEntries.map((p) => p.id));
          const created = nextState.priceEntries.find((p) => !prevIds.has(p.id));
          if (created) {
            executeCloudSync(
              prevSnapshot,
              nextState,
              async (repo, uid) => {
                await repo.syncPriceQuote(uid, created);
                if (actualAlert) await repo.syncUpsertAlerts(uid, [actualAlert]);
              },
              msg,
              { reloadAfter: true }
            );
          }
          return true;
        }
        if (!commitState(nextState)) return false;
        pushToast('success', msg);
        return true;
      } catch (err) {
        pushToast('error', err instanceof Error ? err.message : 'Gagal menyimpan referensi harga.');
        return false;
      }
    },
    [commitState, executeCloudSync, isCloudBusinessActive, pushToast]
  );

  const recordPurchase = useCallback(
    (input: {
      ingredientId: string;
      quantity: number;
      unit: Unit;
      totalRp: number;
      isExplicitFree?: boolean;
      date: string;
      paymentMethod: PaymentMethod;
      supplier?: string | null;
      note?: string | null;
      idempotencyKey?: string;
    }): Purchase | null => {
      const bid = stateRef.current.activeBusinessId;
      if (!bid) return null;
      const prevSnapshot = stateRef.current;
      try {
        const { nextState, purchase, actualAlert, deduplicated } = recordPurchaseState(
          prevSnapshot,
          { ...input, businessId: bid }
        );
        if (deduplicated) return purchase;
        const msg = actualAlert
          ? 'Pembelian berhasil dicatat. Harga bahan dan biaya produksi terkait telah diperbarui.'
          : 'Pembelian berhasil dicatat. Harga bahan dan catatan arus kas telah diperbarui.';
        if (isCloudBusinessActive(bid)) {
          executeCloudSync(
            prevSnapshot,
            nextState,
            async (repo, uid) => {
              await repo.syncPurchaseAtomic(purchase);
              if (actualAlert) await repo.syncUpsertAlerts(uid, [actualAlert]);
            },
            msg,
            { reloadAfter: true }
          );
          return purchase;
        }
        if (!commitState(nextState)) return null;
        pushToast('success', msg);
        return purchase;
      } catch (err) {
        pushToast('error', err instanceof Error ? err.message : 'Gagal mencatat pembelian.');
        return null;
      }
    },
    [commitState, executeCloudSync, isCloudBusinessActive, pushToast]
  );

  const deletePurchase = useCallback(
    (purchaseId: string): boolean => {
      const bid = stateRef.current.activeBusinessId;
      if (!bid) return false;
      const prevSnapshot = stateRef.current;
      try {
        const next = deletePurchaseState(prevSnapshot, bid, purchaseId);
        const msg = 'Pembelian dihapus dan harga terbaru bahan dihitung ulang dari riwayat tersisa.';
        if (isCloudBusinessActive(bid)) {
          executeCloudSync(
            prevSnapshot,
            next,
            (repo, uid) => repo.syncDeletePurchase(uid, purchaseId),
            msg,
            { toastTone: 'info' }
          );
          return true;
        }
        if (!commitState(next)) return false;
        pushToast('info', msg);
        return true;
      } catch (err) {
        pushToast('error', err instanceof Error ? err.message : 'Gagal menghapus pembelian.');
        return false;
      }
    },
    [commitState, executeCloudSync, isCloudBusinessActive, pushToast]
  );

  const saveProductWithRecipe = useCallback(
    (input: {
      productId?: string;
      name: string;
      sellingPriceRp: number;
      pricingMode: 'portion' | 'batch';
      batchYield: number;
      extraProductionCostRp: number;
      targetMarginPct?: number | null;
      assumedDailyVolume?: number | null;
      items: Array<{ ingredientId: string; quantity: number; unit: Unit }>;
    }): Product | null => {
      const bid = stateRef.current.activeBusinessId;
      if (!bid) return null;
      const prevSnapshot = stateRef.current;
      try {
        const { nextState, product } = saveProductWithRecipeState(prevSnapshot, {
          ...input,
          businessId: bid,
        });
        const msg = `Resep "${product.name}" berhasil disimpan. Biaya produksi per porsi telah dihitung.`;
        if (isCloudBusinessActive(bid)) {
          executeCloudSync(
            prevSnapshot,
            nextState,
            async (repo) => {
              await repo.syncProductWithRecipeAtomic(product, input.items, Boolean(input.productId));
            },
            msg,
            { reloadAfter: true }
          );
          return product;
        }
        if (!commitState(nextState)) return null;
        pushToast('success', msg);
        return product;
      } catch (err) {
        pushToast('error', err instanceof Error ? err.message : 'Gagal menyimpan produk & resep.');
        return null;
      }
    },
    [commitState, executeCloudSync, isCloudBusinessActive, pushToast]
  );

  const applyProductSellingPrice = useCallback(
    (productId: string, newPriceRp: number): boolean => {
      const bid = stateRef.current.activeBusinessId;
      if (!bid) return false;
      const prevSnapshot = stateRef.current;
      try {
        const next = applyProductSellingPriceState(prevSnapshot, bid, productId, newPriceRp);
        const msg =
          'Harga jual produk diperbarui untuk penjualan berikutnya (riwayat penjualan lama tetap utuh).';
        if (isCloudBusinessActive(bid)) {
          executeCloudSync(
            prevSnapshot,
            next,
            (repo, uid) => repo.syncProductPrice(uid, productId, newPriceRp),
            msg
          );
          return true;
        }
        if (!commitState(next)) return false;
        pushToast('success', msg);
        return true;
      } catch (err) {
        pushToast('error', err instanceof Error ? err.message : 'Gagal menerapkan harga jual.');
        return false;
      }
    },
    [commitState, executeCloudSync, isCloudBusinessActive, pushToast]
  );

  const archiveOrDeleteProduct = useCallback(
    (productId: string): 'archived' | 'deleted' | null => {
      const bid = stateRef.current.activeBusinessId;
      if (!bid) return null;
      const prevSnapshot = stateRef.current;
      try {
        const { nextState, action } = archiveOrDeleteProductState(prevSnapshot, bid, productId);
        const msg =
          action === 'archived'
            ? 'Produk diarsipkan agar riwayat snapshot penjualan tetap terjaga.'
            : 'Produk berhasil dihapus.';
        if (isCloudBusinessActive(bid)) {
          executeCloudSync(
            prevSnapshot,
            nextState,
            (repo, uid) => repo.syncProductArchiveOrDelete(uid, productId, action === 'deleted'),
            msg,
            { toastTone: 'info' }
          );
          return action;
        }
        if (!commitState(nextState)) return null;
        pushToast('info', msg);
        return action;
      } catch (err) {
        pushToast('error', err instanceof Error ? err.message : 'Gagal mengarsipkan/menghapus produk.');
        return null;
      }
    },
    [commitState, executeCloudSync, isCloudBusinessActive, pushToast]
  );

  const recordSale = useCallback(
    (input: {
      productId: string;
      date: string;
      quantity: number;
      sellPriceRpOverride?: number;
      hppManualOverrideRp?: number | null;
      paymentMethod: PaymentMethod;
      note?: string | null;
      idempotencyKey?: string;
    }): Sale | null => {
      const bid = stateRef.current.activeBusinessId;
      if (!bid) return null;
      const prevSnapshot = stateRef.current;
      try {
        const { nextState, sale, deduplicated } = recordSaleState(prevSnapshot, {
          ...input,
          businessId: bid,
        });
        if (deduplicated) return sale;
        const msg = `Penjualan ${sale.quantity}× ${sale.productNameSnapshot} berhasil dicatat. Ringkasan usaha telah diperbarui.`;
        if (isCloudBusinessActive(bid)) {
          executeCloudSync(
            prevSnapshot,
            nextState,
            async (repo) => {
              await repo.syncSaleAtomic(sale);
            },
            msg,
            { reloadAfter: true }
          );
          return sale;
        }
        if (!commitState(nextState)) return null;
        pushToast('success', msg);
        return sale;
      } catch (err) {
        pushToast('error', err instanceof Error ? err.message : 'Gagal mencatat penjualan.');
        return null;
      }
    },
    [commitState, executeCloudSync, isCloudBusinessActive, pushToast]
  );

  const editSale = useCallback(
    (input: {
      saleId: string;
      quantity: number;
      sellPriceRpSnapshot: number;
      hppRpSnapshot: number;
      note?: string | null;
      reason: string;
    }): boolean => {
      const bid = stateRef.current.activeBusinessId;
      if (!bid) return false;
      const prevSnapshot = stateRef.current;
      try {
        const next = editSaleState(prevSnapshot, { ...input, businessId: bid });
        if (isCloudBusinessActive(bid)) {
          const updated = next.sales.find((s) => s.id === input.saleId);
          if (updated) {
            executeCloudSync(
              prevSnapshot,
              next,
              (repo, uid) => repo.syncEditSale(uid, updated),
              'Koreksi catatan penjualan tersimpan dengan riwayat perubahan.'
            );
          }
          return true;
        }
        if (!commitState(next)) return false;
        pushToast('success', 'Koreksi catatan penjualan tersimpan dengan riwayat perubahan.');
        return true;
      } catch (err) {
        pushToast('error', err instanceof Error ? err.message : 'Gagal mengoreksi penjualan.');
        return false;
      }
    },
    [commitState, executeCloudSync, isCloudBusinessActive, pushToast]
  );

  const deleteSale = useCallback(
    (saleId: string): boolean => {
      const bid = stateRef.current.activeBusinessId;
      if (!bid) return false;
      const prevSnapshot = stateRef.current;
      try {
        const next = deleteSaleState(prevSnapshot, bid, saleId);
        if (isCloudBusinessActive(bid)) {
          executeCloudSync(
            prevSnapshot,
            next,
            (repo, uid) => repo.syncDeleteSale(uid, saleId),
            'Catatan penjualan dihapus.',
            { toastTone: 'info' }
          );
          return true;
        }
        if (!commitState(next)) return false;
        pushToast('info', 'Catatan penjualan dihapus.');
        return true;
      } catch (err) {
        pushToast('error', err instanceof Error ? err.message : 'Gagal menghapus penjualan.');
        return false;
      }
    },
    [commitState, executeCloudSync, isCloudBusinessActive, pushToast]
  );

  const recordExpense = useCallback(
    (input: {
      date: string;
      type: ExpenseType;
      category: string;
      amountRp: number;
      note?: string | null;
      idempotencyKey?: string;
    }): Expense | null => {
      const bid = stateRef.current.activeBusinessId;
      if (!bid) return null;
      const prevSnapshot = stateRef.current;
      try {
        const { nextState, expense, deduplicated } = recordExpenseState(prevSnapshot, {
          ...input,
          businessId: bid,
        });
        if (deduplicated) return expense;
        const msg = `Pengeluaran "${expense.category}" berhasil dicatat.`;
        if (isCloudBusinessActive(bid)) {
          executeCloudSync(
            prevSnapshot,
            nextState,
            (repo, uid) => repo.syncExpenseInsert(uid, expense),
            msg,
            { reloadAfter: true }
          );
          return expense;
        }
        if (!commitState(nextState)) return null;
        pushToast('success', msg);
        return expense;
      } catch (err) {
        pushToast('error', err instanceof Error ? err.message : 'Gagal mencatat pengeluaran.');
        return null;
      }
    },
    [commitState, executeCloudSync, isCloudBusinessActive, pushToast]
  );

  const deleteExpense = useCallback(
    (expenseId: string): boolean => {
      const bid = stateRef.current.activeBusinessId;
      if (!bid) return false;
      const prevSnapshot = stateRef.current;
      try {
        const next = deleteExpenseState(prevSnapshot, bid, expenseId);
        if (isCloudBusinessActive(bid)) {
          executeCloudSync(
            prevSnapshot,
            next,
            (repo, uid) => repo.syncDeleteExpense(uid, expenseId),
            'Catatan pengeluaran dihapus.',
            { toastTone: 'info' }
          );
          return true;
        }
        if (!commitState(next)) return false;
        pushToast('info', 'Catatan pengeluaran dihapus.');
        return true;
      } catch (err) {
        pushToast('error', err instanceof Error ? err.message : 'Gagal menghapus pengeluaran.');
        return false;
      }
    },
    [commitState, executeCloudSync, isCloudBusinessActive, pushToast]
  );

  const recordCashAdjustment = useCallback(
    (input: {
      date: string;
      direction: 'in' | 'out';
      amountRp: number;
      reason: 'capital' | 'draw' | 'other';
      note?: string | null;
      idempotencyKey?: string;
    }): CashAdjustment | null => {
      const bid = stateRef.current.activeBusinessId;
      if (!bid) return null;
      const prevSnapshot = stateRef.current;
      try {
        const { nextState, adjustment, deduplicated } = recordCashAdjustmentState(
          prevSnapshot,
          { ...input, businessId: bid }
        );
        if (deduplicated) return adjustment;
        const msg =
          input.reason === 'capital'
            ? 'Tambah Modal Usaha berhasil dicatat. Arus kas bertambah tanpa mengubah estimasi laba usaha.'
            : input.reason === 'draw'
              ? 'Ambil Uang untuk Keperluan Pribadi berhasil dicatat. Arus kas berkurang tanpa mengubah estimasi laba usaha.'
              : 'Penyesuaian arus kas berhasil dicatat (terpisah dari estimasi laba usaha).';
        if (isCloudBusinessActive(bid)) {
          executeCloudSync(
            prevSnapshot,
            nextState,
            (repo, uid) => repo.syncCashAdjustmentInsert(uid, adjustment),
            msg,
            { reloadAfter: true }
          );
          return adjustment;
        }
        if (!commitState(nextState)) return null;
        pushToast('success', msg);
        return adjustment;
      } catch (err) {
        pushToast('error', err instanceof Error ? err.message : 'Gagal mencatat arus kas tambahan.');
        return null;
      }
    },
    [commitState, executeCloudSync, isCloudBusinessActive, pushToast]
  );

  const deleteCashAdjustment = useCallback(
    (adjustmentId: string): boolean => {
      const bid = stateRef.current.activeBusinessId;
      if (!bid) return false;
      const prevSnapshot = stateRef.current;
      try {
        const next = deleteCashAdjustmentState(prevSnapshot, bid, adjustmentId);
        if (isCloudBusinessActive(bid)) {
          executeCloudSync(
            prevSnapshot,
            next,
            (repo, uid) => repo.syncDeleteCashAdjustment(uid, adjustmentId),
            'Catatan arus kas tambahan dihapus.',
            { toastTone: 'info' }
          );
          return true;
        }
        if (!commitState(next)) return false;
        pushToast('info', 'Catatan arus kas tambahan dihapus.');
        return true;
      } catch (err) {
        pushToast('error', err instanceof Error ? err.message : 'Gagal menghapus catatan arus kas.');
        return false;
      }
    },
    [commitState, executeCloudSync, isCloudBusinessActive, pushToast]
  );

  const syncMarketForActiveProfile = useCallback(
    async (forceRefresh = false, options?: { silent?: boolean }) => {
      // Section 7.1: Prevent overlapping duplicate sync requests
      if (marketSyncInflightRef.current && !forceRefresh) {
        return;
      }
      const currentState = stateRef.current;
      const business = currentState.businesses.find(
        (b) => b.id === currentState.activeBusinessId
      );
      if (!business) return;

      // Cancel stale market sync request (F04.6)
      marketAbortRef.current?.abort();
      const controller = new AbortController();
      marketAbortRef.current = controller;
      marketSyncInflightRef.current = true;
      const epoch = profileEpochRef.current;

      setMarketSync((prev) => ({
        ...prev,
        syncing: true,
        error: null,
        failedCommodities: [],
        partialFailure: false,
      }));

      try {
        let nextWorkingState = stateRef.current;
        let lastMeta: ApiMarketMeta | null = null;
        let catalogFailed = false;

        // 1. Refresh catalog metadata
        try {
          const catResp = await fetchMarketCatalog({
            refresh: forceRefresh,
            signal: controller.signal,
          });
          if (epoch !== profileEpochRef.current) return;
          lastMeta = catResp.meta;
          if (catResp.data.length > 0) {
            nextWorkingState = updateCatalogCacheState(nextWorkingState, catResp.data as Commodity[]);
          }
        } catch {
          catalogFailed = true;
        }

        // 2. Fetch history for mapped commodities in active business's reference region
        if (business.referenceRegion) {
          const mappedIngredients = nextWorkingState.ingredients.filter(
            (i) =>
              i.businessId === business.id &&
              !i.archivedAt &&
              i.confirmedAt &&
              i.commodityId
          );
          const mappedCommodityIds = Array.from(
            new Set(mappedIngredients.map((i) => i.commodityId!))
          );

          const fetchedObs: Observation[] = [];
          const failedCommodities: Array<{ commodityId: string; label: string; reason: string }> = [];
          let succeededCount = 0;

          for (const commodityId of mappedCommodityIds) {
            if (epoch !== profileEpochRef.current) return;
            const label =
              mappedIngredients.find((i) => i.commodityId === commodityId)?.commodityLabel ??
              commodityId;
            try {
              const histResp = await fetchMarketHistory({
                commodityId,
                regionKey: business.referenceRegion.key,
                days: 30,
                refresh: forceRefresh,
                signal: controller.signal,
              });
              lastMeta = histResp.meta;
              if (histResp.meta.status === 'unavailable' || histResp.data.length === 0) {
                failedCommodities.push({
                  commodityId,
                  label,
                  reason: histResp.meta.reason ?? 'Data belum tersedia untuk wilayah ini.',
                });
              } else {
                succeededCount += 1;
                fetchedObs.push(...histResp.data);
              }
            } catch (err) {
              failedCommodities.push({
                commodityId,
                label,
                reason:
                  err instanceof Error
                    ? err.message
                    : 'Gagal mengambil data komoditas dari server.',
              });
            }
          }

          if (epoch !== profileEpochRef.current) return;

          const { nextState, newAlerts } = syncLiveObservationsAndEvaluateRiskState(
            nextWorkingState,
            business.id,
            fetchedObs,
            getJakartaToday()
          );
          nextWorkingState = nextState;
          commitState(nextWorkingState);
          if (
            isCloudBusinessActive(business.id) &&
            newAlerts.length > 0 &&
            cloudRepoRef.current &&
            auth?.user?.id
          ) {
            void cloudRepoRef.current.syncUpsertAlerts(auth.user.id, newAlerts).catch(() => {});
          }
          lastAutoSyncByBizRef.current[business.id] = Date.now();

          const totalRequested = mappedCommodityIds.length;
          const allFailed = totalRequested > 0 && succeededCount === 0;
          const partialFailure = failedCommodities.length > 0 && succeededCount > 0;

          const errorMessage = allFailed
            ? `Gagal memperbarui data harga pasar untuk ${failedCommodities.map((f) => f.label).join(', ')}. Harga beli manual Anda tetap aman.`
            : partialFailure
              ? `Sebagian komoditas gagal diperbarui (${failedCommodities.map((f) => f.label).join(', ')}).`
              : lastMeta?.status === 'unavailable'
                ? lastMeta.reason ?? 'Sumber harga sedang tidak tersedia.'
                : catalogFailed && totalRequested === 0
                  ? 'Sumber harga pangan sedang tidak terjangkau. Pencatatan manual tetap bekerja.'
                  : null;

          setMarketSync({
            syncing: false,
            lastSyncedAt: new Date().toISOString(),
            lastMeta,
            error: errorMessage,
            succeededCount,
            failedCommodities,
            partialFailure,
          });

          if (!options?.silent) {
            if (allFailed) {
              pushToast('warning', errorMessage ?? 'Gagal memperbarui seluruh data harga pasar.');
            } else if (partialFailure) {
              pushToast(
                'warning',
                `${succeededCount} komoditas diperbarui, namun ${failedCommodities.length} komoditas gagal (${failedCommodities.map((f) => f.label).join(', ')}).`
              );
            } else if (newAlerts.length > 0) {
              pushToast(
                'warning',
                `${newAlerts.length} risiko perubahan harga pasar baru terdeteksi pada Profit Risk Radar.`
              );
            } else if (lastMeta?.status === 'stale') {
              pushToast(
                'warning',
                'Sinkronisasi memakai data terakhir tersedia (status belum terbaru). Tidak ada peringatan baru.'
              );
            } else if (totalRequested === 0 && catalogFailed) {
              pushToast('warning', 'Gagal menghubungi server harga pangan. Data lokal tetap aman.');
            } else {
              pushToast('success', 'Pembaruan acuan harga pangan selesai.');
            }
          }
        } else {
          commitState(nextWorkingState);
          lastAutoSyncByBizRef.current[business.id] = Date.now();
          setMarketSync({
            syncing: false,
            lastSyncedAt: new Date().toISOString(),
            lastMeta,
            error: catalogFailed ? 'Katalog harga pangan gagal diperbarui.' : null,
            succeededCount: catalogFailed ? 0 : 1,
            failedCommodities: [],
            partialFailure: false,
          });
          if (!options?.silent) {
            pushToast(
              catalogFailed ? 'warning' : 'info',
              catalogFailed
                ? 'Katalog harga pangan belum dapat dimuat. Pencatatan manual tetap berfungsi.'
                : 'Katalog diperbarui. Pilih wilayah referensi untuk memantau harga otomatis.'
            );
          }
        }
      } catch (err) {
        if (controller.signal.aborted || epoch !== profileEpochRef.current) return;
        const msg =
          err instanceof Error
            ? err.message
            : 'Gagal menyinkronkan data harga pangan. Kalkulasi HPP manual tetap berjalan normal.';
        setMarketSync((prev) => ({ ...prev, syncing: false, error: msg }));
        if (!options?.silent) {
          pushToast('warning', msg);
        }
      } finally {
        marketSyncInflightRef.current = false;
      }
    },
    [auth?.user?.id, commitState, isCloudBusinessActive, pushToast]
  );

  // Section 7.1: Efficient automatic market sync on open + 15-min periodic refresh ONLY while tab is visible.
  // Never claims 24/7 background monitoring; pauses when hidden and skips demo profiles.
  useEffect(() => {
    if (!activeBusiness || activeBusiness.mode !== 'local' || !activeBusiness.referenceRegion) {
      return;
    }
    const hasMonitored = activeIngredients.some(
      (i) => !i.archivedAt && i.confirmedAt && i.commodityId
    );
    if (!hasMonitored) return;

    const maybeAutoSync = () => {
      if (typeof document !== 'undefined' && document.visibilityState !== 'visible') {
        return;
      }
      const lastTs = lastAutoSyncByBizRef.current[activeBusiness.id] ?? 0;
      if (Date.now() - lastTs >= MARKET_AUTO_SYNC_INTERVAL_MS) {
        void syncMarketForActiveProfile(false, { silent: true });
      }
    };

    maybeAutoSync();
    const intervalId = window.setInterval(maybeAutoSync, MARKET_AUTO_SYNC_INTERVAL_MS);
    const onVisChange = () => {
      if (document.visibilityState === 'visible') {
        maybeAutoSync();
      }
    };
    document.addEventListener('visibilitychange', onVisChange);
    return () => {
      window.clearInterval(intervalId);
      document.removeEventListener('visibilitychange', onVisChange);
    };
  }, [activeBusiness, activeIngredients, syncMarketForActiveProfile]);

  const simulateDemoShock = useCallback(
    (commodityId: string, changePct: number): Alert[] => {
      const bid = stateRef.current.activeBusinessId;
      if (!bid) return [];
      try {
        const { nextState, newAlerts } = simulateDemoMarketShockState(stateRef.current, {
          businessId: bid,
          commodityId,
          changePct,
          todayJakarta: getJakartaToday(),
        });
        if (!commitState(nextState)) return [];
        if (newAlerts.length > 0) {
          pushToast(
            'warning',
            `Simulasi Demo: kenaikan referensi +${changePct}% menghasilkan ${newAlerts.length} sinyal risiko baru di Profit Risk Radar (harga beli aktual Anda tidak berubah).`
          );
        } else {
          pushToast(
            'info',
            `Simulasi Demo +${changePct}% tercatat (alert dengan kunci yang sama sudah ada — dedup aktif).`
          );
        }
        return newAlerts;
      } catch (err) {
        pushToast('error', err instanceof Error ? err.message : 'Gagal menjalankan simulasi demo.');
        return [];
      }
    },
    [commitState, pushToast]
  );

  const updateAlertStatus = useCallback(
    (
      alertId: string,
      status: AlertStatus,
      resolutionAction?: AlertResolutionAction | null
    ): boolean => {
      const bid = stateRef.current.activeBusinessId;
      if (!bid) return false;
      const prevSnapshot = stateRef.current;
      try {
        const next = updateAlertStatusState(
          prevSnapshot,
          bid,
          alertId,
          status,
          resolutionAction
        );
        const msg =
          resolutionAction === 'supplier_unchanged'
            ? 'Konfirmasi tersimpan: harga beli Anda belum berubah. HPP aktual tetap utuh.'
            : resolutionAction === 'unknown_yet'
              ? 'Risiko tetap disimpan pada daftar aktif hingga Anda mengecek harga terbaru pemasok.'
              : status === 'resolved' && resolutionAction !== 'supplier_updated'
                ? 'Status risiko ditandai selesai.'
                : '';
        if (isCloudBusinessActive(bid)) {
          executeCloudSync(
            prevSnapshot,
            next,
            (repo, uid) => repo.syncAlertStatus(uid, alertId, status, resolutionAction),
            msg || 'Status risiko diperbarui.',
            { toastTone: resolutionAction === 'unknown_yet' ? 'info' : 'success' }
          );
          return true;
        }
        const ok = commitState(next);
        if (ok && msg) {
          pushToast(resolutionAction === 'unknown_yet' ? 'info' : 'success', msg);
        }
        return ok;
      } catch (err) {
        pushToast('error', err instanceof Error ? err.message : 'Gagal memperbarui status risiko.');
        return false;
      }
    },
    [commitState, executeCloudSync, isCloudBusinessActive, pushToast]
  );

  const saveScenario = useCallback(
    (scenario: Scenario): boolean => {
      const prevSnapshot = stateRef.current;
      try {
        const next = saveScenarioState(prevSnapshot, scenario);
        const msg = `Skenario "${scenario.title}" tersimpan (tidak mengubah transaksi maupun harga aktual).`;
        if (isCloudBusinessActive(scenario.businessId)) {
          executeCloudSync(
            prevSnapshot,
            next,
            (repo, uid) => repo.syncScenarioInsert(uid, scenario),
            msg,
            { reloadAfter: true }
          );
          return true;
        }
        if (!commitState(next)) return false;
        pushToast('success', msg);
        return true;
      } catch (err) {
        pushToast('error', err instanceof Error ? err.message : 'Gagal menyimpan skenario.');
        return false;
      }
    },
    [commitState, executeCloudSync, isCloudBusinessActive, pushToast]
  );

  const deleteScenario = useCallback(
    (scenarioId: string): boolean => {
      const bid = stateRef.current.activeBusinessId;
      if (!bid) return false;
      const prevSnapshot = stateRef.current;
      try {
        const next = deleteScenarioState(prevSnapshot, bid, scenarioId);
        if (isCloudBusinessActive(bid)) {
          executeCloudSync(
            prevSnapshot,
            next,
            (repo, uid) => repo.syncDeleteScenario(uid, scenarioId),
            'Skenario tersimpan dihapus.',
            { toastTone: 'info' }
          );
          return true;
        }
        if (!commitState(next)) return false;
        pushToast('info', 'Skenario tersimpan dihapus.');
        return true;
      } catch (err) {
        pushToast('error', err instanceof Error ? err.message : 'Gagal menghapus skenario.');
        return false;
      }
    },
    [commitState, executeCloudSync, isCloudBusinessActive, pushToast]
  );

  const activeAiChatSessions = useMemo(
    () => (activeBusinessId ? (aiSessionsByBusinessId[activeBusinessId] ?? []) : []),
    [aiSessionsByBusinessId, activeBusinessId]
  );

  const activeRiskAiExplanations = useMemo(
    () => (activeBusinessId ? (riskAiExplanationsByBusinessId[activeBusinessId] ?? {}) : {}),
    [riskAiExplanationsByBusinessId, activeBusinessId]
  );

  const saveRiskAiExplanation = useCallback((alertId: string, entry: RiskAiExplanationEntry) => {
    const bid = stateRef.current.activeBusinessId;
    if (!bid) return;
    setRiskAiExplanationsByBusinessId((prev) => ({
      ...prev,
      [bid]: {
        ...(prev[bid] ?? {}),
        [alertId]: entry,
      },
    }));
  }, []);

  const activeAiChatSessionId = useMemo(() => {
    if (!activeBusinessId) return null;
    if (Object.prototype.hasOwnProperty.call(activeAiSessionIdByBusiness, activeBusinessId)) {
      return activeAiSessionIdByBusiness[activeBusinessId] ?? null;
    }
    return activeAiChatSessions[0]?.id ?? null;
  }, [activeBusinessId, activeAiSessionIdByBusiness, activeAiChatSessions]);

  const activeAiChatHistory = useMemo(() => {
    if (!activeAiChatSessionId) return [];
    const found = activeAiChatSessions.find((s) => s.id === activeAiChatSessionId);
    return found?.entries ?? [];
  }, [activeAiChatSessions, activeAiChatSessionId]);

  const appendPairToBusinessSession = useCallback(
    (targetBizId: string, userEntry: AiChatEntry, assistantEntry: AiChatEntry) => {
      const nowIso = assistantEntry.createdAt || userEntry.createdAt;
      const existingActiveId = activeAiSessionIdRef.current[targetBizId] ?? null;
      const resolvedId =
        existingActiveId ?? `sess-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`;

      setAiSessionsByBusinessId((prev) => {
        const existingSessions = prev[targetBizId] ?? [];
        const targetSession = existingActiveId
          ? existingSessions.find((s) => s.id === existingActiveId)
          : undefined;

        let nextSessions: AiChatSession[];
        if (targetSession) {
          const updated: AiChatSession = {
            ...targetSession,
            entries: [...targetSession.entries, userEntry, assistantEntry].slice(
              -MAX_CHAT_ENTRIES_PER_SESSION
            ),
            updatedAt: nowIso,
          };
          nextSessions = [
            updated,
            ...existingSessions.filter((s) => s.id !== targetSession.id),
          ].slice(0, MAX_CHAT_SESSIONS_PER_PROFILE);
        } else {
          const freshSession: AiChatSession = {
            id: resolvedId,
            businessId: targetBizId,
            title: deriveChatSessionTitle(userEntry.content),
            entries: [userEntry, assistantEntry],
            createdAt: userEntry.createdAt,
            updatedAt: nowIso,
          };
          nextSessions = [freshSession, ...existingSessions].slice(
            0,
            MAX_CHAT_SESSIONS_PER_PROFILE
          );
        }

        if (aiHistoryPersistRef.current && targetBizId !== cloudBusinessIdRef.current) {
          savePersistedSessionsForBusiness(targetBizId, nextSessions);
        }
        return { ...prev, [targetBizId]: nextSessions };
      });

      setActiveAiSessionIdByBusiness((prev) => {
        if (prev[targetBizId] === resolvedId) return prev;
        return { ...prev, [targetBizId]: resolvedId };
      });

      // Cloud AI chat persistence (opt-in only, Phase 3.9)
      if (
        aiHistoryPersistRef.current &&
        targetBizId === cloudBusinessIdRef.current &&
        auth?.user?.id &&
        cloudRepoRef.current
      ) {
        const existingCloudConvId =
          existingActiveId && !existingActiveId.startsWith('sess-') ? existingActiveId : null;
        void cloudRepoRef.current
          .saveAiChatPair({
            userId: auth.user.id,
            businessId: targetBizId,
            conversationId: existingCloudConvId,
            title: deriveChatSessionTitle(userEntry.content),
            pairId: userEntry.pairId ?? `pair-${Date.now()}`,
            userContent: userEntry.content,
            assistantContent: assistantEntry.content,
            assistantResponse: assistantEntry.response,
            dataFingerprint: userEntry.dataFingerprint ?? '',
          })
          .then((savedConvId) => {
            if (savedConvId !== resolvedId) {
              setAiSessionsByBusinessId((prev) => ({
                ...prev,
                [targetBizId]: (prev[targetBizId] ?? []).map((s) =>
                  s.id === resolvedId ? { ...s, id: savedConvId } : s
                ),
              }));
              setActiveAiSessionIdByBusiness((prev) => ({
                ...prev,
                [targetBizId]:
                  prev[targetBizId] === resolvedId ? savedConvId : (prev[targetBizId] ?? null),
              }));
            }
          })
          .catch(() => {
            pushToast('warning', 'Riwayat percakapan gagal disinkronkan ke cloud.');
          });
      }
    },
    [auth?.user?.id, pushToast]
  );

  const clearAiSession = useCallback(() => {
    aiAbortRef.current?.abort();
    aiAbortRef.current = null;
    aiInflightRef.current = false;
    setAiSession({ loading: false, error: null, result: null, lastRequestPayload: null });
  }, []);

  const cancelAiAnalysis = useCallback(() => {
    if (!aiInflightRef.current) return;
    aiAbortRef.current?.abort();
    aiAbortRef.current = null;
    aiInflightRef.current = false;
    setAiSession((prev) => ({
      ...prev,
      loading: false,
      error: 'Permintaan analisis AI dibatalkan oleh pengguna.',
    }));
    pushToast('info', 'Permintaan Asisten AI dibatalkan.');
  }, [pushToast]);

  const startNewAiChatSession = useCallback(() => {
    const bid = stateRef.current.activeBusinessId;
    if (!bid) return;
    setActiveAiSessionIdByBusiness((prev) => ({ ...prev, [bid]: null }));
    clearAiSession();
  }, [clearAiSession]);

  const selectAiChatSession = useCallback(
    (sessionId: string) => {
      const bid = stateRef.current.activeBusinessId;
      if (!bid) return;
      setActiveAiSessionIdByBusiness((prev) => ({ ...prev, [bid]: sessionId }));
      clearAiSession();

      // Lazy-load paginated messages for older cloud conversations on demand (Phase 3.9 & 3.12)
      if (bid === cloudBusinessIdRef.current && cloudRepoRef.current && !sessionId.startsWith('sess-')) {
        void cloudRepoRef.current
          .loadConversationMessages(sessionId, 30)
          .then((msgs) => {
            if (msgs.length === 0) return;
            setAiSessionsByBusinessId((prev) => ({
              ...prev,
              [bid]: (prev[bid] ?? []).map((s) =>
                s.id === sessionId
                  ? {
                    ...s,
                    entries: msgs.map((m) => ({
                      id: m.id,
                      pairId: m.pairId,
                      role: m.role,
                      content: m.content,
                      response: m.response,
                      dataFingerprint: m.dataFingerprint,
                      createdAt: m.createdAt,
                    })),
                  }
                  : s
              ),
            }));
          })
          .catch(() => {
            pushToast('warning', 'Gagal memuat sebagian riwayat percakapan lama dari server.');
          });
      }
    },
    [clearAiSession, pushToast]
  );

  const deleteAiChatSession = useCallback(
    (sessionId: string) => {
      const bid = stateRef.current.activeBusinessId;
      if (!bid) return;
      let nextActiveId: string | null = activeAiSessionIdRef.current[bid] ?? null;
      setAiSessionsByBusinessId((prev) => {
        const existing = prev[bid] ?? [];
        const nextSessions = existing.filter((s) => s.id !== sessionId);
        if (nextActiveId === sessionId) {
          nextActiveId = nextSessions[0]?.id ?? null;
        }
        if (aiHistoryPersistRef.current && bid !== cloudBusinessIdRef.current) {
          savePersistedSessionsForBusiness(bid, nextSessions);
        }
        return { ...prev, [bid]: nextSessions };
      });
      setActiveAiSessionIdByBusiness((prev) => ({
        ...prev,
        [bid]: prev[bid] === sessionId ? nextActiveId : prev[bid] ?? null,
      }));
      if (bid === cloudBusinessIdRef.current && auth?.user?.id && cloudRepoRef.current && !sessionId.startsWith('sess-')) {
        void cloudRepoRef.current.deleteAiConversation(auth.user.id, sessionId).catch(() => { });
      }
      pushToast('info', 'Riwayat percakapan berhasil dihapus.');
    },
    [auth?.user?.id, pushToast]
  );

  const clearActiveAiChat = useCallback(() => {
    const bid = stateRef.current.activeBusinessId;
    if (!bid) return;
    setAiSessionsByBusinessId((prev) => ({ ...prev, [bid]: [] }));
    setActiveAiSessionIdByBusiness((prev) => ({ ...prev, [bid]: null }));
    if (bid === cloudBusinessIdRef.current && auth?.user?.id && cloudRepoRef.current) {
      void cloudRepoRef.current.clearAllAiConversations(auth.user.id, bid).catch(() => { });
    } else {
      clearPersistedChatForBusiness(bid);
    }
    clearAiSession();
    pushToast('info', 'Seluruh riwayat percakapan AI berhasil dihapus.');
  }, [auth?.user?.id, clearAiSession, pushToast]);

  const deleteAiChatPair = useCallback(
    (pairIdOrEntryId: string) => {
      const bid = stateRef.current.activeBusinessId;
      if (!bid) return;
      const targetSessionId = activeAiSessionIdRef.current[bid];
      let resolvedCloudPairId: string | null = null;
      setAiSessionsByBusinessId((prev) => {
        const existingSessions = prev[bid] ?? [];
        const updatedSessions = existingSessions
          .map((sess) => {
            if (targetSessionId && sess.id !== targetSessionId) return sess;
            const matched = sess.entries.find(
              (e) => e.pairId === pairIdOrEntryId || e.id === pairIdOrEntryId
            );
            const resolvedPairId = matched?.pairId ?? pairIdOrEntryId;
            resolvedCloudPairId = resolvedPairId;
            const nextEntries = sess.entries.filter(
              (entry) =>
                entry.pairId !== resolvedPairId &&
                entry.pairId !== pairIdOrEntryId &&
                entry.id !== pairIdOrEntryId
            );
            return { ...sess, entries: nextEntries };
          })
          .filter((sess) => sess.entries.length > 0);
        if (aiHistoryPersistRef.current && bid !== cloudBusinessIdRef.current) {
          savePersistedSessionsForBusiness(bid, updatedSessions);
        }
        return { ...prev, [bid]: updatedSessions };
      });
      if (
        bid === cloudBusinessIdRef.current &&
        targetSessionId &&
        resolvedCloudPairId &&
        auth?.user?.id &&
        cloudRepoRef.current &&
        !targetSessionId.startsWith('sess-')
      ) {
        void cloudRepoRef.current
          .deleteAiMessagePair(auth.user.id, targetSessionId, resolvedCloudPairId)
          .catch(() => { });
      }
      pushToast('info', 'Percakapan berhasil dihapus.');
    },
    [auth?.user?.id, pushToast]
  );

  const appendLocalAiChatPair = useCallback(
    (input: {
      question: string;
      response: AiAnalyzeResponseDto;
      requestPayload?: AiAnalyzeRequestPayload;
    }) => {
      const bid = stateRef.current.activeBusinessId;
      if (!bid) return;
      const nowIso = new Date().toISOString();
      const pairId = `pair-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`;
      const fp = activeDataFingerprintRef.current;
      const userEntry: AiChatEntry = {
        id: `chat-u-${pairId}`,
        pairId,
        role: 'user',
        content: input.question,
        dataFingerprint: fp,
        createdAt: nowIso,
      };
      const assistantEntry: AiChatEntry = {
        id: `chat-a-${pairId}`,
        pairId,
        role: 'assistant',
        content: input.response.summary,
        response: input.response,
        requestPayload: input.requestPayload,
        dataFingerprint: fp,
        createdAt: input.response.generatedAt || nowIso,
      };
      appendPairToBusinessSession(bid, userEntry, assistantEntry);
      setAiSession({
        loading: false,
        error: null,
        result: input.response,
        lastRequestPayload: input.requestPayload ?? null,
      });
      pushToast('info', 'Dijawab langsung dari data usaha Anda (tidak memotong kuota AI).');
    },
    [appendPairToBusinessSession, pushToast]
  );

  const runAiAnalysis = useCallback(
    async (
      payload: AiAnalyzeRequestPayload,
      options?: { recordInChat?: boolean; suppressResultToast?: boolean }
    ): Promise<AiAnalyzeResponseDto | null> => {
      // Prevent duplicate concurrent requests via double-click (Section 12 & 21)
      if (aiInflightRef.current) {
        return null;
      }

      const targetBizId = stateRef.current.activeBusinessId;
      aiAbortRef.current?.abort();
      const controller = new AbortController();
      aiAbortRef.current = controller;
      aiInflightRef.current = true;
      const epoch = profileEpochRef.current;

      setAiSession({ loading: true, error: null, result: null, lastRequestPayload: payload });

      try {
        const result = await requestAiAnalysis(payload, controller.signal);
        // F09.7 & T37: Ignore late response if profile changed!
        if (epoch !== profileEpochRef.current || controller.signal.aborted) {
          return null;
        }
        aiInflightRef.current = false;
        if (result.userQuota) {
          setAiUserQuota(result.userQuota);
        }
        setAiSession({
          loading: false,
          error: null,
          result,
          lastRequestPayload: payload,
          retryAfterSec: result.mode === 'rule_fallback' ? result.retryAfterSec : undefined,
          cooldownStartedAt:
            result.mode === 'rule_fallback' && result.retryAfterSec ? Date.now() : undefined,
        });

        if (options?.recordInChat && targetBizId) {
          const nowIso = new Date().toISOString();
          const pairId = `pair-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`;
          const fp = activeDataFingerprintRef.current;
          const userEntry: AiChatEntry = {
            id: `chat-u-${pairId}`,
            pairId,
            role: 'user',
            content: payload.question || 'Analisis kondisi usaha aktif',
            dataFingerprint: fp,
            createdAt: nowIso,
          };
          const assistantEntry: AiChatEntry = {
            id: `chat-a-${pairId}`,
            pairId,
            role: 'assistant',
            content: result.summary,
            response: result,
            requestPayload: payload,
            dataFingerprint: fp,
            createdAt: result.generatedAt || nowIso,
          };
          appendPairToBusinessSession(targetBizId, userEntry, assistantEntry);
        }

        if (!options?.suppressResultToast) {
          if (result.mode === 'ai_live') {
            if (result.cacheHit) {
              pushToast('info', 'Jawaban Asisten AI siap dari cache cepat (tidak memotong kuota).');
            } else {
              pushToast('success', 'Jawaban Asisten AI selesai.');
            }
          } else if (
            result.fallbackReason === 'demo_session_quota_exhausted' ||
            result.fallbackReason === 'user_daily_quota_exhausted'
          ) {
            pushToast(
              'warning',
              'Kuota AI hari ini telah habis — menampilkan Analisis Otomatis Sederhana.'
            );
          } else if (result.retryAfterSec && result.retryAfterSec > 0) {
            pushToast(
              'warning',
              `Asisten AI sedang sibuk sementara (coba lagi dalam ${result.retryAfterSec} dtk) — menampilkan Analisis Otomatis Sederhana.`
            );
          } else {
            pushToast(
              'warning',
              'Asisten AI belum dapat merespons — menampilkan Analisis Otomatis Sederhana.'
            );
          }
        }

        return result;
      } catch (err) {
        if (epoch !== profileEpochRef.current || controller.signal.aborted) {
          return null;
        }
        aiInflightRef.current = false;
        const msg =
          err instanceof Error
            ? err.message
            : 'Asisten AI sedang tidak tersedia. Anda masih dapat menggunakan analisis otomatis MarginGuard.';
        const retryAfterSec =
          err instanceof ApiClientError && err.retryAfterSec ? err.retryAfterSec : undefined;
        setAiSession({
          loading: false,
          error: msg,
          result: null,
          lastRequestPayload: payload,
          retryAfterSec,
          cooldownStartedAt: retryAfterSec ? Date.now() : undefined,
        });
        pushToast('error', msg);
        return null;
      }
    },
    [appendPairToBusinessSession, pushToast]
  );

  const dismissQuarantineNotice = useCallback(() => {
    repoRef.current.clearQuarantine();
    setQuarantinedNotice(null);
  }, []);

  const dismissStorageConflict = useCallback(() => {
    setStorageConflictNotice(null);
  }, []);

  const value = useMemo<AppContextValue>(
    () => ({
      state,
      activeBusiness,
      activeIngredients,
      activePriceEntries,
      activeProducts,
      activeRecipeItems,
      activeSales,
      activePurchases,
      activeExpenses,
      activeCashAdjustments,
      activeAlerts,
      activeScenarios,
      activeObservations,
      unreadAlertsCount,
      quarantinedNotice,
      dismissQuarantineNotice,
      storageConflictNotice,
      dismissStorageConflict,
      toasts,
      pushToast,
      dismissToast,
      marketSync,
      aiSession,
      aiUserQuota,
      setAiUserQuota,
      activeAiChatHistory,
      activeAiChatSessions,
      activeAiChatSessionId,
      activeRiskAiExplanations,
      saveRiskAiExplanation,
      aiExternalConsent,
      setAiExternalConsent,
      aiHistoryPersistEnabled,
      setAiHistoryPersistEnabled,
      activeDataFingerprint,
      cloudLoading,
      cloudSyncing,
      cloudError,
      cloudBusinessId,
      cloudResolvedForUserId,
      privacyConsents,
      refreshCloudData,
      createCloudBusiness,
      importLegacyLocalToCloud,
      clearAiSession,
      cancelAiAnalysis,
      clearActiveAiChat,
      startNewAiChatSession,
      selectAiChatSession,
      deleteAiChatSession,
      deleteAiChatPair,
      appendLocalAiChatPair,
      runAiAnalysis,
      selectBusiness,
      selectDemoProfile,
      createLocalBusiness,
      updateActiveBusiness,
      resetDemoProfile,
      addIngredient,
      updateIngredientMapping,
      archiveOrDeleteIngredient,
      recordPriceQuote,
      recordPurchase,
      deletePurchase,
      saveProductWithRecipe,
      applyProductSellingPrice,
      archiveOrDeleteProduct,
      recordSale,
      editSale,
      deleteSale,
      recordExpense,
      deleteExpense,
      recordCashAdjustment,
      deleteCashAdjustment,
      syncMarketForActiveProfile,
      simulateDemoShock,
      updateAlertStatus,
      saveScenario,
      deleteScenario,
    }),
    [
      state,
      activeBusiness,
      activeIngredients,
      activePriceEntries,
      activeProducts,
      activeRecipeItems,
      activeSales,
      activePurchases,
      activeExpenses,
      activeCashAdjustments,
      activeAlerts,
      activeScenarios,
      activeObservations,
      unreadAlertsCount,
      quarantinedNotice,
      dismissQuarantineNotice,
      storageConflictNotice,
      dismissStorageConflict,
      toasts,
      pushToast,
      dismissToast,
      marketSync,
      aiSession,
      aiUserQuota,
      activeAiChatHistory,
      activeAiChatSessions,
      activeAiChatSessionId,
      activeRiskAiExplanations,
      saveRiskAiExplanation,
      aiExternalConsent,
      setAiExternalConsent,
      aiHistoryPersistEnabled,
      setAiHistoryPersistEnabled,
      activeDataFingerprint,
      cloudLoading,
      cloudSyncing,
      cloudError,
      cloudBusinessId,
      cloudResolvedForUserId,
      privacyConsents,
      refreshCloudData,
      createCloudBusiness,
      importLegacyLocalToCloud,
      clearAiSession,
      cancelAiAnalysis,
      clearActiveAiChat,
      startNewAiChatSession,
      selectAiChatSession,
      deleteAiChatSession,
      deleteAiChatPair,
      appendLocalAiChatPair,
      runAiAnalysis,
      selectBusiness,
      selectDemoProfile,
      createLocalBusiness,
      updateActiveBusiness,
      resetDemoProfile,
      addIngredient,
      updateIngredientMapping,
      archiveOrDeleteIngredient,
      recordPriceQuote,
      recordPurchase,
      deletePurchase,
      saveProductWithRecipe,
      applyProductSellingPrice,
      archiveOrDeleteProduct,
      recordSale,
      editSale,
      deleteSale,
      recordExpense,
      deleteExpense,
      recordCashAdjustment,
      deleteCashAdjustment,
      syncMarketForActiveProfile,
      simulateDemoShock,
      updateAlertStatus,
      saveScenario,
      deleteScenario,
    ]
  );

  return <AppContext.Provider value={value}>{children}</AppContext.Provider>;
}

// eslint-disable-next-line react-refresh/only-export-components
export function useApp(): AppContextValue {
  const ctx = useContext(AppContext);
  if (!ctx) {
    throw new Error('useApp harus digunakan di dalam AppProvider.');
  }
  return ctx;
}
