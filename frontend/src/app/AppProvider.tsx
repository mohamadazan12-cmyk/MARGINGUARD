import React, { createContext, useCallback, useContext, useEffect, useMemo, useRef, useState } from 'react';
import type {
  Alert,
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
}

export interface AiChatEntry {
  id: string;
  role: 'user' | 'assistant';
  question?: string;
  content: string;
  response?: AiAnalyzeResponseDto;
  requestPayload?: AiAnalyzeRequestPayload;
  createdAt: string;
}

export interface AiAnalysisSessionState {
  loading: boolean;
  error: string | null;
  result: AiAnalyzeResponseDto | null;
  lastRequestPayload: AiAnalyzeRequestPayload | null;
}

const AI_CONSENT_STORAGE_KEY = 'marginguard:v2:ai_external_consent';
const MAX_CHAT_ENTRIES_PER_PROFILE = 8; // 4 user+assistant exchanges max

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
  activeAiChatHistory: AiChatEntry[];
  aiExternalConsent: boolean;
  setAiExternalConsent: (granted: boolean) => void;
  clearAiSession: () => void;
  cancelAiAnalysis: () => void;
  clearActiveAiChat: () => void;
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
  updateAlertStatus: (alertId: string, status: AlertStatus) => boolean;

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
  });
  const [aiSession, setAiSession] = useState<AiAnalysisSessionState>({
    loading: false,
    error: null,
    result: null,
    lastRequestPayload: null,
  });
  const [aiChatsByBusinessId, setAiChatsByBusinessId] = useState<Record<string, AiChatEntry[]>>({});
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

  // Track active business & cancel controllers so late async responses are NEVER applied to wrong profile (F01.4, F09.7, T37)
  const stateRef = useRef(state);
  stateRef.current = state;
  const profileEpochRef = useRef(0);
  const aiAbortRef = useRef<AbortController | null>(null);
  const aiInflightRef = useRef(false);
  const marketAbortRef = useRef<AbortController | null>(null);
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
    setAiSession({ loading: false, error: null, result: null, lastRequestPayload: null });
    setMarketSync((prev) => ({ ...prev, syncing: false, error: null }));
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
        pushToast('success', 'Pengaturan profil usaha tersimpan.');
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
        setAiChatsByBusinessId((prev) => ({ ...prev, [targetId]: [] }));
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
            ? `Bahan "${ingredient.name}" & transaksi pembelian berhasil dicatat.`
            : `Bahan "${ingredient.name}" & referensi harga awal tersimpan (tanpa kas keluar).`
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
            ? 'Pembelian aktual tercatat; HPP produksi berikutnya diperbarui dan muncul di Radar.'
            : 'Pembelian bahan aktual berhasil dicatat.'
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
        pushToast('success', `Resep & produk "${product.name}" berhasil disimpan.`);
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
        pushToast('success', `Penjualan ${sale.quantity}× ${sale.productNameSnapshot} berhasil dicatat.`);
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
        pushToast('success', 'Arus kas tambahan tercatat (terpisah dari laba operasional).');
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
    async (forceRefresh = false) => {
      const currentState = stateRef.current;
      const business = currentState.businesses.find(
        (b) => b.id === currentState.activeBusinessId
      );
      if (!business) return;

      // Cancel stale market sync request (F04.6)
      marketAbortRef.current?.abort();
      const controller = new AbortController();
      marketAbortRef.current = controller;
      const epoch = profileEpochRef.current;

      setMarketSync((prev) => ({ ...prev, syncing: true, error: null }));

      try {
        let nextWorkingState = stateRef.current;
        let lastMeta: ApiMarketMeta | null = null;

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
          // Catalog refresh failure does not block history sync or manual HPP (F04.8)
        }

        // 2. Fetch history for mapped commodities in active business's reference region
        if (business.referenceRegion) {
          const mappedCommodityIds = Array.from(
            new Set(
              nextWorkingState.ingredients
                .filter(
                  (i) =>
                    i.businessId === business.id &&
                    !i.archivedAt &&
                    i.confirmedAt &&
                    i.commodityId
                )
                .map((i) => i.commodityId!)
            )
          );

          const fetchedObs: Observation[] = [];
          for (const commodityId of mappedCommodityIds) {
            if (epoch !== profileEpochRef.current) return;
            try {
              const histResp = await fetchMarketHistory({
                commodityId,
                regionKey: business.referenceRegion.key,
                days: 30,
                refresh: forceRefresh,
                signal: controller.signal,
              });
              lastMeta = histResp.meta;
              fetchedObs.push(...histResp.data);
            } catch {
              // Individual commodity failure handled independently (F04.8)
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
          setMarketSync({
            syncing: false,
            lastSyncedAt: new Date().toISOString(),
            lastMeta,
            error:
              lastMeta?.status === 'unavailable'
                ? lastMeta.reason ?? 'Sumber harga sedang tidak tersedia.'
                : null,
          });

          if (newAlerts.length > 0) {
            pushToast(
              'warning',
              `${newAlerts.length} sinyal risiko harga pasar baru terdeteksi pada Profit Risk Radar.`
            );
          } else if (lastMeta?.status === 'stale') {
            pushToast('warning', 'Sinkronisasi memakai cache terakhir (status stale). Tidak ada alert live baru.');
          } else {
            pushToast('success', 'Sinkronisasi referensi harga pangan selesai.');
          }
        } else {
          commitState(nextWorkingState);
          setMarketSync({
            syncing: false,
            lastSyncedAt: new Date().toISOString(),
            lastMeta,
            error: null,
          });
          pushToast('info', 'Katalog diperbarui. Pilih wilayah referensi untuk sinkronisasi harga.');
        }
      } catch (err) {
        if (controller.signal.aborted || epoch !== profileEpochRef.current) return;
        const msg =
          err instanceof Error
            ? err.message
            : 'Gagal menyinkronkan data harga pangan. Kalkulasi HPP manual tetap berjalan normal.';
        setMarketSync((prev) => ({ ...prev, syncing: false, error: msg }));
        pushToast('warning', msg);
      }
    },
    [commitState, pushToast]
  );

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
    (alertId: string, status: AlertStatus): boolean => {
      const bid = stateRef.current.activeBusinessId;
      if (!bid) return false;
      try {
        const next = updateAlertStatusState(stateRef.current, bid, alertId, status);
        return commitState(next);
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

  const activeAiChatHistory = useMemo(
    () => (activeBusinessId ? (aiChatsByBusinessId[activeBusinessId] ?? []) : []),
    [aiChatsByBusinessId, activeBusinessId]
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

  const clearActiveAiChat = useCallback(() => {
    const bid = stateRef.current.activeBusinessId;
    if (!bid) return;
    setAiChatsByBusinessId((prev) => ({ ...prev, [bid]: [] }));
    clearAiSession();
  }, [clearAiSession]);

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
        setAiSession({
          loading: false,
          error: null,
          result,
          lastRequestPayload: payload,
        });

        if (options?.recordInChat && targetBizId) {
          const nowIso = new Date().toISOString();
          const userEntry: AiChatEntry = {
            id: `chat-u-${Date.now()}-${Math.random().toString(36).slice(2, 5)}`,
            role: 'user',
            content: payload.question || 'Analisis kondisi usaha aktif',
            createdAt: nowIso,
          };
          const assistantEntry: AiChatEntry = {
            id: `chat-a-${Date.now()}-${Math.random().toString(36).slice(2, 5)}`,
            role: 'assistant',
            content: result.summary,
            response: result,
            requestPayload: payload,
            createdAt: result.generatedAt || nowIso,
          };
          setAiChatsByBusinessId((prev) => {
            const existing = prev[targetBizId] ?? [];
            const nextList = [...existing, userEntry, assistantEntry].slice(
              -MAX_CHAT_ENTRIES_PER_PROFILE
            );
            return { ...prev, [targetBizId]: nextList };
          });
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
            : 'Analisis AI tidak dapat dihubungi. Seluruh perhitungan angka aplikasi tetap berfungsi.';
        setAiSession({
          loading: false,
          error: msg,
          result: null,
          lastRequestPayload: payload,
        });
        return null;
      }
    },
    []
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
    activeAiChatHistory,
    aiExternalConsent,
    setAiExternalConsent,
    clearAiSession,
    cancelAiAnalysis,
    clearActiveAiChat,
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
