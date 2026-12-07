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
  fetchMarketCatalog,
  fetchMarketHistory,
  requestAiAnalysis,
  type AiAnalyzeRequestPayload,
  type AiAnalyzeResponseDto,
  type ApiMarketMeta,
  type UserDailyQuotaDto,
} from '../services/apiClient';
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
    options?: { recordInChat?: boolean }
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
}: {
  children: React.ReactNode;
  repository?: AppStateRepository;
}) {
  const repoRef = useRef<AppStateRepository>(repository ?? new LocalStorageAppRepository());
  const initialLoad = useMemo(() => repoRef.current.load(), []);

  const [state, setState] = useState<PersistedAppState>(initialLoad.state);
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

  const setAiExternalConsent = useCallback((granted: boolean) => {
    setAiExternalConsentState(granted);
    try {
      window.localStorage.setItem(AI_CONSENT_STORAGE_KEY, granted ? 'true' : 'false');
    } catch {
      // Ignore storage error for consent preference
    }
  }, []);

  const aiHistoryPersistRef = useRef(aiHistoryPersistEnabled);
  aiHistoryPersistRef.current = aiHistoryPersistEnabled;

  const setAiHistoryPersistEnabled = useCallback((enabled: boolean) => {
    setAiHistoryPersistEnabledState(enabled);
    aiHistoryPersistRef.current = enabled;
    try {
      window.localStorage.setItem(AI_HISTORY_OPTIN_KEY, enabled ? 'true' : 'false');
      if (!enabled) {
        // Section 22: Disabling persisted history removes stored history keys cleanly
        for (const b of stateRef.current.businesses) {
          clearPersistedChatForBusiness(b.id);
        }
      } else {
        const bid = stateRef.current.activeBusinessId;
        if (bid) {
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
  }, []);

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
    setToasts((prev) => [...prev.slice(-3), { id, tone, message }]);
    const timerId = window.setTimeout(() => {
      toastTimersRef.current.delete(timerId);
      setToasts((prev) => prev.filter((t) => t.id !== id));
    }, 5500);
    toastTimersRef.current.add(timerId);
  }, []);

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

  // Atomic persistence helper: validate -> save -> update React state -> return true (BR25, F01.6, T41)
  const commitState = useCallback(
    (nextState: PersistedAppState): boolean => {
      try {
        repoRef.current.save(nextState);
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
        abortInflightForProfileSwitch();
        const next = selectBusinessState(stateRef.current, businessId);
        return commitState(next);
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
      try {
        const next = updateBusinessProfileState(stateRef.current, bid, patch);
        if (!commitState(next)) return false;
        pushToast('success', 'Pengaturan berhasil disimpan.');
        return true;
      } catch (err) {
        pushToast('error', err instanceof Error ? err.message : 'Gagal memperbarui profil.');
        return false;
      }
    },
    [commitState, pushToast]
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
      try {
        const { nextState, ingredient } = addIngredientWithInitialPriceState(stateRef.current, {
          ...input,
          businessId: bid,
        });
        if (!commitState(nextState)) return null;
        pushToast(
          'success',
          input.recordAsCashPurchase
            ? `Bahan "${ingredient.name}" & pembelian berhasil dicatat. Anda dapat menggunakannya dalam resep produk.`
            : `Bahan "${ingredient.name}" berhasil ditambahkan. Anda dapat menggunakannya dalam resep produk.`
        );
        return ingredient;
      } catch (err) {
        pushToast('error', err instanceof Error ? err.message : 'Gagal menambahkan bahan.');
        return null;
      }
    },
    [commitState, pushToast]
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
      try {
        const next = updateIngredientMappingState(stateRef.current, { ...input, businessId: bid });
        if (!commitState(next)) return false;
        pushToast('success', 'Pemetaan komoditas bahan berhasil diperbarui.');
        return true;
      } catch (err) {
        pushToast('error', err instanceof Error ? err.message : 'Gagal memperbarui pemetaan bahan.');
        return false;
      }
    },
    [commitState, pushToast]
  );

  const archiveOrDeleteIngredient = useCallback(
    (ingredientId: string): 'archived' | 'deleted' | null => {
      const bid = stateRef.current.activeBusinessId;
      if (!bid) return null;
      try {
        const { nextState, action } = archiveOrDeleteIngredientState(
          stateRef.current,
          bid,
          ingredientId
        );
        if (!commitState(nextState)) return null;
        pushToast(
          'info',
          action === 'archived'
            ? 'Bahan diarsipkan (tetap dijaga karena sudah dipakai di resep/riwayat pembelian).'
            : 'Bahan berhasil dihapus permanen.'
        );
        return action;
      } catch (err) {
        pushToast('error', err instanceof Error ? err.message : 'Gagal menghapus/mengarsipkan bahan.');
        return null;
      }
    },
    [commitState, pushToast]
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
      try {
        const { nextState, actualAlert } = recordPriceQuoteState(stateRef.current, {
          ...input,
          businessId: bid,
        });
        if (!commitState(nextState)) return false;
        pushToast(
          'success',
          actualAlert
            ? 'Referensi harga pemasok diperbarui (tanpa kas keluar) dan dampak HPP tercatat di Radar.'
            : 'Referensi harga pemasok diperbarui (tidak memengaruhi arus kas).'
        );
        return true;
      } catch (err) {
        pushToast('error', err instanceof Error ? err.message : 'Gagal menyimpan referensi harga.');
        return false;
      }
    },
    [commitState, pushToast]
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
      try {
        const { nextState, purchase, actualAlert, deduplicated } = recordPurchaseState(
          stateRef.current,
          { ...input, businessId: bid }
        );
        if (deduplicated) return purchase;
        if (!commitState(nextState)) return null;
        pushToast(
          'success',
          actualAlert
            ? 'Pembelian berhasil dicatat. Harga bahan dan biaya produksi terkait telah diperbarui.'
            : 'Pembelian berhasil dicatat. Harga bahan dan catatan arus kas telah diperbarui.'
        );
        return purchase;
      } catch (err) {
        pushToast('error', err instanceof Error ? err.message : 'Gagal mencatat pembelian.');
        return null;
      }
    },
    [commitState, pushToast]
  );

  const deletePurchase = useCallback(
    (purchaseId: string): boolean => {
      const bid = stateRef.current.activeBusinessId;
      if (!bid) return false;
      try {
        const next = deletePurchaseState(stateRef.current, bid, purchaseId);
        if (!commitState(next)) return false;
        pushToast('info', 'Pembelian dihapus dan harga terbaru bahan dihitung ulang dari riwayat tersisa.');
        return true;
      } catch (err) {
        pushToast('error', err instanceof Error ? err.message : 'Gagal menghapus pembelian.');
        return false;
      }
    },
    [commitState, pushToast]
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
      try {
        const { nextState, product } = saveProductWithRecipeState(stateRef.current, {
          ...input,
          businessId: bid,
        });
        if (!commitState(nextState)) return null;
        pushToast(
          'success',
          `Resep "${product.name}" berhasil disimpan. Biaya produksi per porsi telah dihitung.`
        );
        return product;
      } catch (err) {
        pushToast('error', err instanceof Error ? err.message : 'Gagal menyimpan produk & resep.');
        return null;
      }
    },
    [commitState, pushToast]
  );

  const applyProductSellingPrice = useCallback(
    (productId: string, newPriceRp: number): boolean => {
      const bid = stateRef.current.activeBusinessId;
      if (!bid) return false;
      try {
        const next = applyProductSellingPriceState(stateRef.current, bid, productId, newPriceRp);
        if (!commitState(next)) return false;
        pushToast(
          'success',
          'Harga jual produk diperbarui untuk penjualan berikutnya (riwayat penjualan lama tetap utuh).'
        );
        return true;
      } catch (err) {
        pushToast('error', err instanceof Error ? err.message : 'Gagal menerapkan harga jual.');
        return false;
      }
    },
    [commitState, pushToast]
  );

  const archiveOrDeleteProduct = useCallback(
    (productId: string): 'archived' | 'deleted' | null => {
      const bid = stateRef.current.activeBusinessId;
      if (!bid) return null;
      try {
        const { nextState, action } = archiveOrDeleteProductState(stateRef.current, bid, productId);
        if (!commitState(nextState)) return null;
        pushToast(
          'info',
          action === 'archived'
            ? 'Produk diarsipkan agar riwayat snapshot penjualan tetap terjaga.'
            : 'Produk berhasil dihapus.'
        );
        return action;
      } catch (err) {
        pushToast('error', err instanceof Error ? err.message : 'Gagal mengarsipkan/menghapus produk.');
        return null;
      }
    },
    [commitState, pushToast]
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
      try {
        const { nextState, sale, deduplicated } = recordSaleState(stateRef.current, {
          ...input,
          businessId: bid,
        });
        if (deduplicated) return sale;
        if (!commitState(nextState)) return null;
        pushToast(
          'success',
          `Penjualan ${sale.quantity}× ${sale.productNameSnapshot} berhasil dicatat. Ringkasan usaha telah diperbarui.`
        );
        return sale;
      } catch (err) {
        pushToast('error', err instanceof Error ? err.message : 'Gagal mencatat penjualan.');
        return null;
      }
    },
    [commitState, pushToast]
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
      try {
        const next = editSaleState(stateRef.current, { ...input, businessId: bid });
        if (!commitState(next)) return false;
        pushToast('success', 'Koreksi catatan penjualan tersimpan dengan riwayat perubahan.');
        return true;
      } catch (err) {
        pushToast('error', err instanceof Error ? err.message : 'Gagal mengoreksi penjualan.');
        return false;
      }
    },
    [commitState, pushToast]
  );

  const deleteSale = useCallback(
    (saleId: string): boolean => {
      const bid = stateRef.current.activeBusinessId;
      if (!bid) return false;
      try {
        const next = deleteSaleState(stateRef.current, bid, saleId);
        if (!commitState(next)) return false;
        pushToast('info', 'Catatan penjualan dihapus.');
        return true;
      } catch (err) {
        pushToast('error', err instanceof Error ? err.message : 'Gagal menghapus penjualan.');
        return false;
      }
    },
    [commitState, pushToast]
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
      try {
        const { nextState, expense, deduplicated } = recordExpenseState(stateRef.current, {
          ...input,
          businessId: bid,
        });
        if (deduplicated) return expense;
        if (!commitState(nextState)) return null;
        pushToast('success', `Pengeluaran "${expense.category}" berhasil dicatat.`);
        return expense;
      } catch (err) {
        pushToast('error', err instanceof Error ? err.message : 'Gagal mencatat pengeluaran.');
        return null;
      }
    },
    [commitState, pushToast]
  );

  const deleteExpense = useCallback(
    (expenseId: string): boolean => {
      const bid = stateRef.current.activeBusinessId;
      if (!bid) return false;
      try {
        const next = deleteExpenseState(stateRef.current, bid, expenseId);
        if (!commitState(next)) return false;
        pushToast('info', 'Catatan pengeluaran dihapus.');
        return true;
      } catch (err) {
        pushToast('error', err instanceof Error ? err.message : 'Gagal menghapus pengeluaran.');
        return false;
      }
    },
    [commitState, pushToast]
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
      try {
        const { nextState, adjustment, deduplicated } = recordCashAdjustmentState(
          stateRef.current,
          { ...input, businessId: bid }
        );
        if (deduplicated) return adjustment;
        if (!commitState(nextState)) return null;
        pushToast(
          'success',
          input.reason === 'capital'
            ? 'Tambah Modal Usaha berhasil dicatat. Arus kas bertambah tanpa mengubah estimasi laba usaha.'
            : input.reason === 'draw'
              ? 'Ambil Uang untuk Keperluan Pribadi berhasil dicatat. Arus kas berkurang tanpa mengubah estimasi laba usaha.'
              : 'Penyesuaian arus kas berhasil dicatat (terpisah dari estimasi laba usaha).'
        );
        return adjustment;
      } catch (err) {
        pushToast('error', err instanceof Error ? err.message : 'Gagal mencatat arus kas tambahan.');
        return null;
      }
    },
    [commitState, pushToast]
  );

  const deleteCashAdjustment = useCallback(
    (adjustmentId: string): boolean => {
      const bid = stateRef.current.activeBusinessId;
      if (!bid) return false;
      try {
        const next = deleteCashAdjustmentState(stateRef.current, bid, adjustmentId);
        if (!commitState(next)) return false;
        pushToast('info', 'Catatan arus kas tambahan dihapus.');
        return true;
      } catch (err) {
        pushToast('error', err instanceof Error ? err.message : 'Gagal menghapus catatan arus kas.');
        return false;
      }
    },
    [commitState, pushToast]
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
    [commitState, pushToast]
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
      try {
        const next = updateAlertStatusState(
          stateRef.current,
          bid,
          alertId,
          status,
          resolutionAction
        );
        const ok = commitState(next);
        if (ok) {
          if (resolutionAction === 'supplier_unchanged') {
            pushToast(
              'success',
              'Konfirmasi tersimpan: harga beli Anda belum berubah. HPP aktual tetap utuh.'
            );
          } else if (resolutionAction === 'unknown_yet') {
            pushToast(
              'info',
              'Risiko tetap disimpan pada daftar aktif hingga Anda mengecek harga terbaru pemasok.'
            );
          } else if (status === 'resolved' && resolutionAction !== 'supplier_updated') {
            pushToast('success', 'Status risiko ditandai selesai.');
          }
        }
        return ok;
      } catch (err) {
        pushToast('error', err instanceof Error ? err.message : 'Gagal memperbarui status risiko.');
        return false;
      }
    },
    [commitState, pushToast]
  );

  const saveScenario = useCallback(
    (scenario: Scenario): boolean => {
      try {
        const next = saveScenarioState(stateRef.current, scenario);
        if (!commitState(next)) return false;
        pushToast(
          'success',
          `Skenario "${scenario.title}" tersimpan (tidak mengubah transaksi maupun harga aktual).`
        );
        return true;
      } catch (err) {
        pushToast('error', err instanceof Error ? err.message : 'Gagal menyimpan skenario.');
        return false;
      }
    },
    [commitState, pushToast]
  );

  const deleteScenario = useCallback(
    (scenarioId: string): boolean => {
      const bid = stateRef.current.activeBusinessId;
      if (!bid) return false;
      try {
        const next = deleteScenarioState(stateRef.current, bid, scenarioId);
        if (!commitState(next)) return false;
        pushToast('info', 'Skenario tersimpan dihapus.');
        return true;
      } catch (err) {
        pushToast('error', err instanceof Error ? err.message : 'Gagal menghapus skenario.');
        return false;
      }
    },
    [commitState, pushToast]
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

        if (aiHistoryPersistRef.current) {
          savePersistedSessionsForBusiness(targetBizId, nextSessions);
        }
        return { ...prev, [targetBizId]: nextSessions };
      });

      setActiveAiSessionIdByBusiness((prev) => {
        if (prev[targetBizId] === resolvedId) return prev;
        return { ...prev, [targetBizId]: resolvedId };
      });
    },
    []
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
  }, []);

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
    },
    [clearAiSession]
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
        if (aiHistoryPersistRef.current) {
          savePersistedSessionsForBusiness(bid, nextSessions);
        }
        return { ...prev, [bid]: nextSessions };
      });
      setActiveAiSessionIdByBusiness((prev) => ({
        ...prev,
        [bid]: prev[bid] === sessionId ? nextActiveId : prev[bid] ?? null,
      }));
      pushToast('info', 'Riwayat percakapan berhasil dihapus.');
    },
    [pushToast]
  );

  const clearActiveAiChat = useCallback(() => {
    const bid = stateRef.current.activeBusinessId;
    if (!bid) return;
    setAiSessionsByBusinessId((prev) => ({ ...prev, [bid]: [] }));
    setActiveAiSessionIdByBusiness((prev) => ({ ...prev, [bid]: null }));
    clearPersistedChatForBusiness(bid);
    clearAiSession();
    pushToast('info', 'Seluruh riwayat percakapan AI berhasil dihapus.');
  }, [clearAiSession, pushToast]);

  const deleteAiChatPair = useCallback(
    (pairIdOrEntryId: string) => {
      const bid = stateRef.current.activeBusinessId;
      if (!bid) return;
      const targetSessionId = activeAiSessionIdRef.current[bid];
      setAiSessionsByBusinessId((prev) => {
        const existingSessions = prev[bid] ?? [];
        const updatedSessions = existingSessions
          .map((sess) => {
            if (targetSessionId && sess.id !== targetSessionId) return sess;
            const matched = sess.entries.find(
              (e) => e.pairId === pairIdOrEntryId || e.id === pairIdOrEntryId
            );
            const resolvedPairId = matched?.pairId ?? pairIdOrEntryId;
            const nextEntries = sess.entries.filter(
              (entry) =>
                entry.pairId !== resolvedPairId &&
                entry.pairId !== pairIdOrEntryId &&
                entry.id !== pairIdOrEntryId
            );
            return { ...sess, entries: nextEntries };
          })
          .filter((sess) => sess.entries.length > 0);
        if (aiHistoryPersistRef.current) {
          savePersistedSessionsForBusiness(bid, updatedSessions);
        }
        return { ...prev, [bid]: updatedSessions };
      });
      pushToast('info', 'Percakapan berhasil dihapus.');
    },
    [pushToast]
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
    },
    [appendPairToBusinessSession]
  );

  const runAiAnalysis = useCallback(
    async (
      payload: AiAnalyzeRequestPayload,
      options?: { recordInChat?: boolean }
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
        setAiSession({
          loading: false,
          error: msg,
          result: null,
          lastRequestPayload: payload,
        });
        return null;
      }
    },
    [appendPairToBusinessSession]
  );

  const value: AppContextValue = {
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
    dismissQuarantineNotice: () => {
      repoRef.current.clearQuarantine();
      setQuarantinedNotice(null);
    },
    storageConflictNotice,
    dismissStorageConflict: () => setStorageConflictNotice(null),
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
  };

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
