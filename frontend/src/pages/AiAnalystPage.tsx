import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { useLocation, useNavigate } from 'react-router-dom';
import {
  ArrowDown,
  Bot,
  ChevronDown,
  ChevronUp,
  Clock,
  History,
  MessageSquarePlus,
  Send,
  ShieldCheck,
  Trash2,
} from 'lucide-react';
import { useApp } from '../app/AppProvider';
import { calculateFinancialSummary, resolvePeriodRange } from '../domain/finance';
import { calculateProductHpp } from '../domain/hpp';
import { getJakartaToday } from '../domain/pricing';
import {
  buildBusinessAiContext,
  buildCategorizedSuggestedQuestions,
  evaluateLocalChatShortcut,
} from '../domain/aiContextBuilder';
import {
  clearAiBackendCache,
  fetchAiHealth,
  type AiHealthStatus,
} from '../services/apiClient';
import { formatPct, formatRp } from '../lib/format';
import {
  Button,
  Card,
  EmptyState,
  InlineAlert,
  Modal,
  PageHeader,
  StatusBadge,
} from '../components/ui';
import { AiAnalysisResultView } from '../components/AiExplainDrawer';
import { AiTermsModal, PrivacyPolicyModal } from '../components/LegalModals';
import { GoogleLogo } from '../components/GoogleAuthButton';
import { useOptionalAuth } from '../auth/AuthProvider';

function formatChatTime(iso: string): string {
  try {
    return new Date(iso).toLocaleString('id-ID', {
      day: '2-digit',
      month: 'short',
      year: 'numeric',
      hour: '2-digit',
      minute: '2-digit',
    });
  } catch {
    return iso;
  }
}

export function AiAnalystPage() {
  const {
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
    aiSession,
    aiUserQuota,
    setAiUserQuota,
    activeAiChatHistory,
    activeAiChatSessions,
    activeAiChatSessionId,
    aiExternalConsent,
    setAiExternalConsent,
    aiHistoryPersistEnabled,
    setAiHistoryPersistEnabled,
    activeDataFingerprint,
    cancelAiAnalysis,
    clearActiveAiChat,
    startNewAiChatSession,
    selectAiChatSession,
    deleteAiChatSession,
    deleteAiChatPair,
    appendLocalAiChatPair,
    runAiAnalysis,
    pushToast,
  } = useApp();

  const today = getJakartaToday();
  const auth = useOptionalAuth();
  const location = useLocation();
  const navigate = useNavigate();
  const consumedAutoAskKeyRef = useRef<string | null>(null);
  const range = useMemo(() => resolvePeriodRange('30d', today), [today]);
  const [question, setQuestion] = useState('');
  const [questionErr, setQuestionErr] = useState<string | null>(null);
  const [aiHealth, setAiHealth] = useState<AiHealthStatus | null>(null);
  const [showMoreQuestions, setShowMoreQuestions] = useState(false);
  const [mobileContextOpen, setMobileContextOpen] = useState(false);
  const [historyOpen, setHistoryOpen] = useState(false);
  const [confirmClearOpen, setConfirmClearOpen] = useState(false);
  const [deleteSinglePairId, setDeleteSinglePairId] = useState<string | null>(null);
  const [deleteSessionTargetId, setDeleteSessionTargetId] = useState<string | null>(null);
  const [privacyOpen, setPrivacyOpen] = useState(false);
  const [aiTermsOpen, setAiTermsOpen] = useState(false);
  const [cooldownUntilMs, setCooldownUntilMs] = useState<number | null>(null);
  const [cooldownRemainingSec, setCooldownRemainingSec] = useState<number>(0);

  // REV-20: Container-only smart auto-scroll state
  const chatViewportRef = useRef<HTMLDivElement | null>(null);
  const latestAnswerRef = useRef<HTMLDivElement | null>(null);
  const isUserScrolledUpRef = useRef(false);
  const [showScrollLatestBtn, setShowScrollLatestBtn] = useState(false);

  const activeBizId = activeBusiness?.id ?? null;
  const activeBizMode = activeBusiness?.mode;

  const authLoading = Boolean(auth?.loading);
  const authAccessToken = auth?.accessToken ?? null;

  useEffect(() => {
    if (authLoading) return;
    const controller = new AbortController();
    fetchAiHealth(controller.signal, { bypassCache: true, mode: activeBizMode })
      .then((res) => {
        setAiHealth(res);
        if (res.userQuota) setAiUserQuota(res.userQuota);
      })
      .catch(() => setAiHealth(null));
    return () => controller.abort();
  }, [activeBizId, activeBizMode, authLoading, authAccessToken, aiSession.result?.generatedAt, setAiUserQuota]);

  useEffect(() => {
    setCooldownUntilMs(null);
    setCooldownRemainingSec(0);
  }, [activeBizId]);

  useEffect(() => {
    const sec = aiSession.retryAfterSec;
    const startedAt = aiSession.cooldownStartedAt;
    if (!sec || sec <= 0 || !startedAt) return;
    // Cap inline countdown to short temporary waits (<= 180s) so daily quota exhaustion stays on the quota banner
    const boundedSec = Math.min(180, Math.ceil(sec));
    const targetMs = startedAt + boundedSec * 1000;
    const remaining = Math.ceil((targetMs - Date.now()) / 1000);
    if (remaining <= 0) return;
    setCooldownUntilMs(targetMs);
    setCooldownRemainingSec(remaining);
  }, [aiSession.retryAfterSec, aiSession.cooldownStartedAt]);

  useEffect(() => {
    if (!cooldownUntilMs) return;
    const tick = () => {
      const left = Math.ceil((cooldownUntilMs - Date.now()) / 1000);
      if (left <= 0) {
        setCooldownUntilMs(null);
        setCooldownRemainingSec(0);
      } else {
        setCooldownRemainingSec(left);
      }
    };
    tick();
    const id = window.setInterval(tick, 1000);
    return () => window.clearInterval(id);
  }, [cooldownUntilMs]);

  const isInCooldown = cooldownRemainingSec > 0;
  const effectiveQuota = aiUserQuota ?? aiHealth?.userQuota ?? null;
  const isQuotaExhausted = Boolean(effectiveQuota && effectiveQuota.remaining <= 0);
  const quotaUsedPct = effectiveQuota
    ? Math.max(0, Math.min(100, Math.round((effectiveQuota.used / effectiveQuota.limit) * 100)))
    : 0;

  const businessId = activeBusiness?.id ?? '';

  const summary = useMemo(
    () =>
      calculateFinancialSummary({
        businessId,
        sales: activeSales,
        purchases: activePurchases,
        expenses: activeExpenses,
        cashAdjustments: activeCashAdjustments,
        startDate: range.startDate,
        endDate: range.endDate,
      }),
    [
      businessId,
      activeSales,
      activePurchases,
      activeExpenses,
      activeCashAdjustments,
      range.startDate,
      range.endDate,
    ]
  );

  const productCalcs = useMemo(() => {
    return activeProducts
      .filter((p) => !p.archivedAt)
      .map((p) => calculateProductHpp(p, activeRecipeItems, activeIngredients, activePriceEntries));
  }, [activeProducts, activeRecipeItems, activeIngredients, activePriceEntries]);

  const suggestedBundle = useMemo(() => {
    if (!activeBusiness) return { featured: [], categories: [] };
    return buildCategorizedSuggestedQuestions({
      business: activeBusiness,
      summary,
      productCalcs,
      ingredients: activeIngredients,
      alerts: activeAlerts,
      scenarios: activeScenarios,
    });
  }, [activeBusiness, summary, productCalcs, activeIngredients, activeAlerts, activeScenarios]);

  const conversationPairs = useMemo(() => {
    const pairs: Array<{
      id: string;
      userEntry: (typeof activeAiChatHistory)[number] | null;
      assistantEntry: (typeof activeAiChatHistory)[number] | null;
      createdAt: string;
    }> = [];
    for (let i = 0; i < activeAiChatHistory.length; i++) {
      const current = activeAiChatHistory[i]!;
      if (current.role === 'user') {
        const next = activeAiChatHistory[i + 1];
        if (next && next.role === 'assistant') {
          pairs.push({
            id: current.pairId ?? current.id,
            userEntry: current,
            assistantEntry: next,
            createdAt: current.createdAt,
          });
          i++;
        } else {
          pairs.push({
            id: current.pairId ?? current.id,
            userEntry: current,
            assistantEntry: null,
            createdAt: current.createdAt,
          });
        }
      } else {
        pairs.push({
          id: current.pairId ?? current.id,
          userEntry: null,
          assistantEntry: current,
          createdAt: current.createdAt,
        });
      }
    }
    return pairs;
  }, [activeAiChatHistory]);

  const scrollChatToBottom = useCallback((behavior: ScrollBehavior = 'smooth') => {
    const el = chatViewportRef.current;
    if (!el) return;
    isUserScrolledUpRef.current = false;
    setShowScrollLatestBtn(false);
    if (typeof el.scrollTo === 'function') {
      el.scrollTo({ top: el.scrollHeight, behavior });
    } else {
      el.scrollTop = el.scrollHeight;
    }
  }, []);

  const scrollChatToLatestAnswer = useCallback(
    (behavior: ScrollBehavior = 'smooth') => {
      const container = chatViewportRef.current;
      const target = latestAnswerRef.current;
      if (!container) return;
      if (!target) {
        scrollChatToBottom(behavior);
        return;
      }
      isUserScrolledUpRef.current = false;
      setShowScrollLatestBtn(false);
      const targetTop = Math.max(
        0,
        target.getBoundingClientRect().top -
          container.getBoundingClientRect().top +
          container.scrollTop -
          12
      );
      if (typeof container.scrollTo === 'function') {
        container.scrollTo({ top: targetTop, behavior });
      } else {
        container.scrollTop = targetTop;
      }
    },
    [scrollChatToBottom]
  );

  const handleChatViewportScroll = useCallback(() => {
    const el = chatViewportRef.current;
    if (!el) return;
    const target = latestAnswerRef.current;
    let scrolledUp: boolean;
    if (target && !aiSession.loading && !aiSession.error) {
      const targetTopInContainer =
        target.getBoundingClientRect().top - el.getBoundingClientRect().top + el.scrollTop;
      scrolledUp = targetTopInContainer > el.scrollTop + el.clientHeight - 40;
    } else {
      const distanceFromBottom = el.scrollHeight - el.scrollTop - el.clientHeight;
      scrolledUp = distanceFromBottom > 96;
    }
    isUserScrolledUpRef.current = scrolledUp;
    setShowScrollLatestBtn(scrolledUp);
  }, [aiSession.loading, aiSession.error]);

  const latestPairId = conversationPairs[conversationPairs.length - 1]?.id ?? null;
  const latestAssistantId =
    conversationPairs[conversationPairs.length - 1]?.assistantEntry?.id ?? null;

  // Auto-scroll ONLY inside chat container:
  // - While loading or error -> scroll to bottom so status/error is immediately visible
  // - Once AI answer arrives -> scroll directly to the TOP (first paragraph) of the latest AI answer
  useEffect(() => {
    if (conversationPairs.length === 0 && !aiSession.loading && !aiSession.error) {
      setShowScrollLatestBtn(false);
      isUserScrolledUpRef.current = false;
      return;
    }
    if (!isUserScrolledUpRef.current) {
      const rafId = window.requestAnimationFrame(() => {
        if (aiSession.loading || aiSession.error) {
          scrollChatToBottom('smooth');
        } else {
          scrollChatToLatestAnswer('smooth');
        }
      });
      return () => window.cancelAnimationFrame(rafId);
    }
    return undefined;
  }, [
    conversationPairs.length,
    latestPairId,
    latestAssistantId,
    aiSession.loading,
    aiSession.error,
    scrollChatToBottom,
    scrollChatToLatestAnswer,
  ]);

  // Reset scroll state cleanly when switching profile or opening another chat session
  useEffect(() => {
    isUserScrolledUpRef.current = false;
    setShowScrollLatestBtn(false);
    const rafId = window.requestAnimationFrame(() => {
      scrollChatToLatestAnswer('auto');
    });
    return () => window.cancelAnimationFrame(rafId);
  }, [businessId, activeAiChatSessionId, scrollChatToLatestAnswer]);

  // Handle direct handoff from Dashboard ("Analisis Kesehatan Usaha dengan AI") -> run inside Asisten AI
  useEffect(() => {
    const navState = location.state as {
      autoAsk?: {
        kind: 'risk_explanation' | 'health_analysis' | 'scenario_comparison' | 'general_qa';
        question: string;
      };
    } | null;
    if (!navState?.autoAsk || !activeBusiness) return;
    if (consumedAutoAskKeyRef.current === location.key) return;
    consumedAutoAskKeyRef.current = location.key;

    const { kind, question: handoffQuestion } = navState.autoAsk;
    navigate(location.pathname, { replace: true, state: null });

    const allowed = activeBusiness.mode === 'demo' || aiExternalConsent;
    if (!allowed) {
      setQuestion(handoffQuestion);
      setQuestionErr(
        'Centang persetujuan pengiriman ringkasan data ke layanan AI terlebih dahulu, lalu tekan Kirim Pertanyaan.'
      );
      return;
    }
    if (isQuotaExhausted || aiSession.loading) {
      setQuestion(handoffQuestion);
      return;
    }

    const context = buildBusinessAiContext({
      kind,
      question: handoffQuestion,
      business: activeBusiness,
      dataFingerprint: activeDataFingerprint,
      period: { label: range.label, startDate: range.startDate, endDate: range.endDate },
      summary,
      productCalcs,
      ingredients: activeIngredients,
      priceEntries: activePriceEntries,
      alerts: activeAlerts,
      observations: activeObservations,
      savedScenarios: activeScenarios,
    });

    const conversationHistory = activeAiChatHistory.slice(-4).map((m) => ({
      role: m.role,
      content: m.content.slice(0, 320),
    }));

    void runAiAnalysis(
      {
        kind,
        question: handoffQuestion,
        conversationHistory,
        context,
      },
      { recordInChat: true }
    );
  }, [
    location.key,
    location.pathname,
    location.state,
    navigate,
    activeBusiness,
    aiExternalConsent,
    isQuotaExhausted,
    aiSession.loading,
    activeDataFingerprint,
    range.label,
    range.startDate,
    range.endDate,
    summary,
    productCalcs,
    activeIngredients,
    activePriceEntries,
    activeAlerts,
    activeObservations,
    activeScenarios,
    activeAiChatHistory,
    runAiAnalysis,
  ]);

  if (!activeBusiness) return null;

  const activeSessionObj = activeAiChatSessions.find((s) => s.id === activeAiChatSessionId) ?? null;
  const hasAnyHistory = activeAiChatHistory.length > 0 || activeAiChatSessions.length > 0;
  const canInvokeAi = activeBusiness.mode === 'demo' || aiExternalConsent;

  const ask = (
    kind: 'risk_explanation' | 'health_analysis' | 'scenario_comparison' | 'general_qa',
    qText: string
  ) => {
    if (aiSession.loading) return;
    setQuestionErr(null);
    const trimmed = qText.trim();
    if (!trimmed) {
      const msg = 'Masukkan pertanyaan terlebih dahulu.';
      setQuestionErr(msg);
      pushToast('warning', msg);
      return;
    }
    if (trimmed.length > 800) {
      const msg = 'Pertanyaan maksimal 800 karakter.';
      setQuestionErr(msg);
      pushToast('warning', msg);
      return;
    }

    // Sending a message always brings the chat viewport back to the latest message
    isUserScrolledUpRef.current = false;
    setShowScrollLatestBtn(false);

    if (kind === 'general_qa') {
      const localResponse = evaluateLocalChatShortcut({
        question: trimmed,
        business: activeBusiness,
        ingredients: activeIngredients,
        priceEntries: activePriceEntries,
      });
      if (localResponse) {
        appendLocalAiChatPair({ question: trimmed, response: localResponse });
        setQuestion('');
        return;
      }
    }

    if (isInCooldown) {
      const msg = `Layanan AI sedang jeda sementara. Anda baru dapat menggunakan Asisten AI lagi dalam ${cooldownRemainingSec} detik.`;
      setQuestionErr(msg);
      pushToast('warning', msg);
      return;
    }

    if (isQuotaExhausted) {
      const msg =
        activeBusiness.mode === 'demo'
          ? 'Kuota AI Mode Demo hari ini telah habis. Anda tetap dapat menggunakan fitur analisis dan simulasi MarginGuard.'
          : 'Kuota AI hari ini telah habis. Anda tetap dapat menggunakan seluruh fitur utama MarginGuard.';
      setQuestionErr(msg);
      pushToast('warning', msg);
      return;
    }

    if (!canInvokeAi) {
      const msg =
        'Centang persetujuan pengiriman ringkasan data ke layanan AI terlebih dahulu, atau gunakan fitur analisis otomatis non-AI.';
      setQuestionErr(msg);
      pushToast('warning', msg);
      return;
    }

    const context = buildBusinessAiContext({
      kind,
      question: trimmed,
      business: activeBusiness,
      dataFingerprint: activeDataFingerprint,
      period: { label: range.label, startDate: range.startDate, endDate: range.endDate },
      summary,
      productCalcs,
      ingredients: activeIngredients,
      priceEntries: activePriceEntries,
      alerts: activeAlerts,
      observations: activeObservations,
      savedScenarios: activeScenarios,
    });

    const conversationHistory = activeAiChatHistory.slice(-4).map((m) => ({
      role: m.role,
      content: m.content.slice(0, 320),
    }));

    void runAiAnalysis(
      {
        kind,
        question: trimmed,
        conversationHistory,
        context,
      },
      { recordInChat: true }
    );
    setQuestion('');
  };

  const handleSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    ask('general_qa', question);
  };

  const healthBadge = (() => {
    if (isQuotaExhausted) return <StatusBadge tone="warning">Kuota Hari Ini Habis</StatusBadge>;
    if (!aiHealth) return <StatusBadge tone="neutral">Memeriksa status...</StatusBadge>;
    if (aiHealth.status === 'available' || aiHealth.status === 'configured_unverified') {
      return <StatusBadge tone="success">Aktif</StatusBadge>;
    }
    return <StatusBadge tone="warning">Analisis Otomatis Aktif</StatusBadge>;
  })();

  return (
    <div className="mg-page-enter space-y-5">
      <PageHeader
        title="Asisten AI MarginGuard"
        subtitle="Tanyakan tentang harga bahan, biaya produksi (HPP), keuntungan, arus kas, risiko, atau strategi usaha Anda. Jawaban disusun dari data usaha aktif tanpa mengubah transaksi."
        actions={
          <div className="flex flex-wrap items-center gap-2">
            {healthBadge}
            <Button
              size="sm"
              variant="secondary"
              onClick={() => setHistoryOpen(true)}
              data-testid="ai-history-drawer-btn"
            >
              <History className="h-3.5 w-3.5" aria-hidden="true" />
              Riwayat Chat
              {activeAiChatSessions.length > 0 && (
                <span className="ml-0.5 rounded-full bg-[var(--primary-soft)] px-1.5 py-0.2 text-[10.5px] font-semibold text-[var(--primary-text)] tabular-nums">
                  {activeAiChatSessions.length}
                </span>
              )}
            </Button>
            {hasAnyHistory && (
              <Button
                size="sm"
                variant="ghost"
                onClick={() => setConfirmClearOpen(true)}
                data-testid="ai-clear-chat-btn"
              >
                <Trash2 className="h-3.5 w-3.5 text-[var(--danger-text)]" aria-hidden="true" />
                Hapus Semua Riwayat
              </Button>
            )}
          </div>
        }
      />

      {/* Daily AI Quota Indicator Card (REV-18 & Phase 3.1 — Mode Demo & Usaha Saya) */}
      <Card data-testid="ai-quota-card" className="space-y-3">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <div className="flex flex-wrap items-center gap-2">
            <span className="text-sm font-semibold text-[var(--foreground)]">
              Asisten AI MarginGuard
            </span>
            {activeBusiness.mode === 'demo' && <StatusBadge tone="demo">Mode Demo</StatusBadge>}
            {healthBadge}
          </div>
          {effectiveQuota && (
            <span
              data-testid="ai-quota-counter"
              className="text-xs font-semibold text-[var(--foreground)] tabular-nums"
            >
              Kuota AI harian: {effectiveQuota.used}/{effectiveQuota.limit} pesan
            </span>
          )}
        </div>

        {effectiveQuota ? (
          <div className="space-y-1.5">
            <div className="h-2.5 w-full overflow-hidden rounded-full bg-[var(--surface-muted)]">
              <div
                data-testid="ai-quota-progress"
                role="progressbar"
                aria-label="Penggunaan kuota AI harian"
                aria-valuemin={0}
                aria-valuemax={effectiveQuota.limit}
                aria-valuenow={effectiveQuota.used}
                className="h-full rounded-full transition-[width] duration-200"
                style={{
                  width: `${quotaUsedPct}%`,
                  backgroundColor: isQuotaExhausted
                    ? 'var(--danger)'
                    : quotaUsedPct >= 80
                      ? 'var(--warning)'
                      : 'var(--primary)',
                }}
              />
            </div>
            <div className="flex flex-wrap items-center justify-between gap-2 text-xs">
              <p
                data-testid="ai-quota-status-text"
                className={
                  isQuotaExhausted
                    ? 'font-medium text-[var(--danger-text)]'
                    : 'text-[var(--foreground-secondary)]'
                }
              >
                {isQuotaExhausted
                  ? activeBusiness.mode === 'demo'
                    ? 'Kuota AI Mode Demo hari ini telah habis. Anda tetap dapat menggunakan fitur analisis dan simulasi MarginGuard.'
                    : 'Kuota AI hari ini telah habis. Anda tetap dapat menggunakan seluruh fitur utama MarginGuard.'
                  : effectiveQuota.scope === 'demo_session'
                    ? `Sisa penggunaan AI hari ini: ${effectiveQuota.remaining} dari ${effectiveQuota.limit}. Kuota diperbarui pukul ${effectiveQuota.resetAtLabel}.`
                    : `Sisa ${effectiveQuota.remaining} pesan hari ini. Kuota diperbarui pukul ${effectiveQuota.resetAtLabel}.`}
              </p>
              <span className="text-[11px] text-[var(--foreground-subtle)]">
                Analisis otomatis &amp; jawaban cepat lokal tidak mengurangi kuota harian
              </span>
            </div>
            {activeBusiness.mode === 'demo' && !auth?.isAuthenticated && (
              <div className="flex flex-wrap items-center justify-between gap-2 rounded-[12px] border border-[var(--border)] bg-[var(--surface-muted)] px-3 py-2 text-[11px] text-[var(--foreground-secondary)]">
                <span>
                  {aiHealth?.dataPolicy === 'production'
                    ? 'Ingin mengelola usaha Anda sendiri secara terpisah di cloud dengan kuota harian akun sendiri (20 pesan/hari)? Masuk melalui Google.'
                    : 'Ingin mengelola usaha Anda sendiri secara terpisah di cloud? Masuk melalui Google (kebijakan privasi AI server tetap berlaku pada data usaha asli).'}
                </span>
                <Button
                  size="sm"
                  variant="secondary"
                  onClick={() => navigate('/masuk')}
                  data-testid="ai-demo-google-login-btn"
                  className="bg-[var(--surface)]"
                >
                  <GoogleLogo className="h-3.5 w-3.5" />
                  Masuk dengan Google
                </Button>
              </div>
            )}
            {activeBusiness.mode === 'local' && aiHealth?.dataPolicy === 'demo_only' && (
              <p
                data-testid="ai-local-demo-only-note"
                className="rounded-[12px] border border-[var(--border)] bg-[var(--surface-muted)] px-3 py-2 text-[11px] text-[var(--foreground-secondary)]"
              >
                <strong>Kebijakan privasi aktif:</strong> Selama memakai layanan AI uji coba gratis,
                pertanyaan pada akun Usaha Saya diproses otomatis secara lokal tanpa mengirim data
                usaha asli ke AI eksternal, sehingga kuota harian akun ({effectiveQuota.used}/
                {effectiveQuota.limit}) tidak terpotong.
              </p>
            )}
            {effectiveQuota.scope === 'per_device' && activeBusiness.mode !== 'demo' && (
              <p className="text-[11px] text-[var(--foreground-subtle)]">
                Saat ini berjalan pada sesi sementara (tanpa login). Kuota per akun akan aktif
                setelah Anda masuk akun.
              </p>
            )}
          </div>
        ) : (
          <p className="text-xs text-[var(--foreground-muted)]">
            Memuat informasi kuota AI harian... Kuota diperbarui pukul 00.00 WIB.
          </p>
        )}
      </Card>

      {/* Grounded Active-Profile Context Summary Strip (Collapsible on Mobile for Chat-First UX) */}
      <Card>
        <div className="flex items-center justify-between gap-2">
          <div className="min-w-0">
            <p className="truncate text-[11px] font-semibold tracking-wider text-[var(--foreground-muted)] uppercase">
              Konteks Data Usaha Aktif — {activeBusiness.name} ({range.label})
            </p>
            <span className="hidden text-[11px] text-[var(--foreground-subtle)] sm:inline">
              Sumber tunggal jawaban AI
            </span>
          </div>
          <button
            type="button"
            onClick={() => setMobileContextOpen((v) => !v)}
            aria-expanded={mobileContextOpen}
            className="inline-flex min-h-[34px] shrink-0 cursor-pointer items-center gap-1 rounded-full border border-[var(--border)] bg-[var(--surface-muted)] px-3 py-1 text-[11px] font-semibold text-[var(--foreground-secondary)] sm:hidden"
          >
            {mobileContextOpen ? (
              <>
                <ChevronUp className="h-3.5 w-3.5" aria-hidden="true" />
                Tutup
              </>
            ) : (
              <>
                <ChevronDown className="h-3.5 w-3.5" aria-hidden="true" />
                Ringkasan Data
              </>
            )}
          </button>
        </div>
        <div
          className={`mt-3 grid grid-cols-2 gap-2 text-xs tabular-nums sm:grid sm:grid-cols-3 sm:gap-2.5 lg:grid-cols-5 ${
            mobileContextOpen ? 'grid' : 'hidden sm:grid'
          }`}
        >
          <div className="rounded-[14px] border border-[var(--border-subtle)] bg-[var(--surface-muted)] px-3 py-2.5 sm:px-3.5 sm:py-3">
            <span className="block text-[11px] text-[var(--foreground-muted)]">Total Penjualan</span>
            <strong className="mg-kpi-num mt-1 block break-words text-[14.5px] font-medium text-[var(--foreground)] sm:text-[16px]">
              {summary.hasData ? formatRp(summary.revenueRp) : 'Belum ada data'}
            </strong>
          </div>
          <div className="rounded-[14px] border border-[var(--border-subtle)] bg-[var(--surface-muted)] px-3 py-2.5 sm:px-3.5 sm:py-3">
            <span className="block text-[11px] text-[var(--foreground-muted)]">
              Estimasi Laba Usaha
            </span>
            <strong className="mg-kpi-num mt-1 block break-words text-[14.5px] font-medium text-[var(--foreground)] sm:text-[16px]">
              {summary.hasData ? formatRp(summary.estimatedOperatingProfitRp) : 'Belum ada data'}
            </strong>
          </div>
          <div className="rounded-[14px] border border-[var(--border-subtle)] bg-[var(--surface-muted)] px-3 py-2.5 sm:px-3.5 sm:py-3">
            <span className="block text-[11px] text-[var(--foreground-muted)]">
              Arus Kas Bersih
            </span>
            <strong className="mg-kpi-num mt-1 block break-words text-[14.5px] font-medium text-[var(--foreground)] sm:text-[16px]">
              {summary.hasData ? formatRp(summary.netCashflowRp) : 'Belum ada data'}
            </strong>
          </div>
          <div className="rounded-[14px] border border-[var(--border-subtle)] bg-[var(--surface-muted)] px-3 py-2.5 sm:px-3.5 sm:py-3">
            <span className="block text-[11px] text-[var(--foreground-muted)]">
              Persentase Keuntungan
            </span>
            <strong className="mg-kpi-num mt-1 block break-words text-[14.5px] font-medium text-[var(--foreground)] sm:text-[16px]">
              {formatPct(summary.weightedGrossMarginPct)}
            </strong>
          </div>
          <div className="col-span-2 rounded-[14px] border border-[var(--border-subtle)] bg-[var(--surface-muted)] px-3 py-2.5 sm:col-span-1 sm:px-3.5 sm:py-3">
            <span className="block text-[11px] text-[var(--foreground-muted)]">Risiko Aktif</span>
            <strong className="mg-kpi-num mt-1 block text-[14.5px] font-medium text-[var(--foreground)] sm:text-[16px]">
              {activeAlerts.filter((a) => a.status !== 'resolved').length} sinyal
            </strong>
          </div>
        </div>
      </Card>

      {/* Privacy Notice & Optional History Persistence Toggle (REV-17) */}
      <InlineAlert tone="info" title="Privasi & Pengaturan Riwayat Percakapan">
        <div className="space-y-2.5">
          <p>
            Saat Anda mengirim pertanyaan, MarginGuard hanya mengirimkan ringkasan angka usaha yang
            relevan pada profil aktif (tanpa nama usaha, tanpa nama pemasok, tanpa data pelanggan,
            dan tanpa profil lain) ke layanan AI eksternal.{' '}
            {aiHealth?.dataPolicy === 'production'
              ? 'Pada akun Usaha Saya, pengiriman hanya aktif setelah Anda mencentang persetujuan di bawah ini.'
              : 'Selama kebijakan pembatasan server aktif, pengiriman profil usaha ke AI eksternal dibatasi untuk menjaga privasi.'}{' '}
            <button
              type="button"
              onClick={() => setPrivacyOpen(true)}
              className="cursor-pointer font-semibold underline underline-offset-2"
            >
              Kebijakan Privasi
            </button>{' '}
            •{' '}
            <button
              type="button"
              onClick={() => setAiTermsOpen(true)}
              className="cursor-pointer font-semibold underline underline-offset-2"
            >
              Ketentuan Penggunaan AI
            </button>
          </p>

          {activeBusiness.mode === 'local' ? (
            <label className="flex cursor-pointer items-start gap-2 font-medium">
              <input
                type="checkbox"
                checked={aiExternalConsent}
                onChange={(e) => setAiExternalConsent(e.target.checked)}
                data-testid="ai-privacy-consent-checkbox"
              />
              <span>
                Saya menyetujui pengiriman ringkasan angka usaha profil lokal ini untuk dianalisis
                oleh Asisten AI MarginGuard.
              </span>
            </label>
          ) : (
            <p className="flex items-center gap-1.5 text-xs font-medium">
              <ShieldCheck className="h-3.5 w-3.5 shrink-0" aria-hidden="true" />
              Profil ini menggunakan data demo sintetis (bukan data usaha nyata).
            </p>
          )}

          <label className="flex cursor-pointer items-start gap-2 border-t border-current/15 pt-2 text-xs">
            <input
              type="checkbox"
              checked={aiHistoryPersistEnabled}
              onChange={(e) => setAiHistoryPersistEnabled(e.target.checked)}
              data-testid="ai-history-persist-toggle"
            />
            <span>
              <strong>Simpan riwayat percakapan di akun ini</strong> (dipisahkan per
              profil usaha). Jika tidak dicentang, percakapan hanya tampil selama sesi ini dan tidak
              disimpan permanen.
            </span>
          </label>
        </div>
      </InlineAlert>

      {/* Modern Chat Container: Scrollable Thread + Smart Auto-Scroll + Docked Composer (REV-20) */}
      <Card className="space-y-4">
        {/* Session Header Bar */}
        <div className="flex flex-wrap items-center justify-between gap-2 border-b border-[var(--border-subtle)] pb-3">
          <div className="min-w-0">
            <p className="truncate text-sm font-semibold text-[var(--foreground)]">
              {activeSessionObj ? activeSessionObj.title : 'Percakapan Baru'}
            </p>
            <p className="text-[11px] text-[var(--foreground-muted)]">
              Pesan lama tampil di atas, pesan terbaru di bawah.
            </p>
          </div>
          <div className="flex flex-wrap items-center gap-1.5">
            {activeAiChatHistory.length > 0 && (
              <Button
                size="sm"
                variant="secondary"
                onClick={() => {
                  startNewAiChatSession();
                  pushToast('info', 'Percakapan baru dimulai.');
                }}
                data-testid="ai-new-chat-inline-btn"
              >
                <MessageSquarePlus className="h-3.5 w-3.5" aria-hidden="true" />
                Percakapan Baru
              </Button>
            )}
          </div>
        </div>

        {/* Dedicated Scrollable Conversation Viewport */}
        <div className="relative">
          <section
            ref={chatViewportRef}
            onScroll={handleChatViewportScroll}
            aria-label="Percakapan Asisten AI MarginGuard"
            data-testid="ai-chat-viewport"
            className="mg-scrollbar-none max-h-[56dvh] min-h-[210px] space-y-3.5 overflow-y-auto overscroll-contain rounded-[16px] border border-[var(--border-subtle)] bg-[var(--surface-muted)]/40 p-3 sm:max-h-[540px] sm:min-h-[240px] sm:space-y-4 sm:p-4"
          >
            {conversationPairs.length === 0 && !aiSession.loading && !aiSession.error ? (
              <EmptyState
                title={
                  activeAiChatSessions.length === 0
                    ? 'Belum ada percakapan pada profil ini'
                    : 'Percakapan baru siap dimulai'
                }
                description="Pilih pertanyaan rekomendasi di bawah atau tulis pertanyaan Anda sendiri mengenai harga bahan, HPP, margin, arus kas, atau keputusan usaha."
              />
            ) : (
              <div className="space-y-4" data-testid="ai-chat-thread">
                {conversationPairs.map((pair, pairIdx) => {
                  const isLatestPair = pairIdx === conversationPairs.length - 1;
                  const isStale = Boolean(
                    pair.assistantEntry?.dataFingerprint &&
                      pair.assistantEntry.dataFingerprint !== activeDataFingerprint
                  );

                  return (
                    <div
                      key={pair.id}
                      className="space-y-3 rounded-[18px] border border-[var(--border)] bg-[var(--surface-muted)] p-3.5 sm:p-4"
                    >
                      <div className="flex flex-wrap items-center justify-between gap-2 text-[11px] text-[var(--foreground-muted)]">
                        <span className="inline-flex items-center gap-1.5">
                          <Clock className="h-3 w-3" aria-hidden="true" />
                          {formatChatTime(pair.createdAt)}
                        </span>
                        <Button
                          size="sm"
                          variant="ghost"
                          aria-label="Hapus percakapan ini"
                          data-testid={`delete-chat-pair-${pair.id}`}
                          onClick={() => setDeleteSinglePairId(pair.id)}
                        >
                          <Trash2
                            className="h-3.5 w-3.5 text-[var(--danger-text)]"
                            aria-hidden="true"
                          />
                          Hapus
                        </Button>
                      </div>

                      {pair.userEntry && (
                        <div className="ml-auto max-w-2xl rounded-[14px] border border-[var(--primary-soft-border)] bg-[var(--primary-soft)] px-4 py-3 text-sm text-[var(--foreground)]">
                          <p className="text-[11px] font-semibold tracking-wide text-[var(--primary-text)] uppercase">
                            Pertanyaan Anda
                          </p>
                          <p className="mt-0.5 break-words leading-relaxed">
                            {pair.userEntry.content}
                          </p>
                        </div>
                      )}

                      {isStale && (
                        <InlineAlert tone="warning" title="Data usaha telah berubah">
                          Jawaban di bawah ini dibuat sebelum perubahan data terbaru pada profil
                          Anda, sehingga angkanya mungkin tidak lagi mencerminkan kondisi usaha saat
                          ini.
                        </InlineAlert>
                      )}

                      {pair.assistantEntry?.response && (
                        <div
                          ref={isLatestPair ? latestAnswerRef : undefined}
                          data-testid={isLatestPair ? 'ai-latest-answer' : undefined}
                        >
                          <AiAnalysisResultView
                            result={pair.assistantEntry.response}
                            requestPayload={pair.assistantEntry.requestPayload ?? null}
                            loading={false}
                            error={null}
                            collapsibleDetails
                            onSelectSuggestedQuestion={(sq) => ask('general_qa', sq)}
                          />
                        </div>
                      )}
                    </div>
                  );
                })}
              </div>
            )}

            {/* Pending question + live loading/error indicator at bottom of natural conversation flow */}
            {aiSession.loading && aiSession.lastRequestPayload?.question && (
              <div className="ml-auto max-w-2xl rounded-[14px] border border-[var(--primary-soft-border)] bg-[var(--primary-soft)] px-4 py-3 text-sm text-[var(--foreground)]">
                <p className="text-[11px] font-semibold tracking-wide text-[var(--primary-text)] uppercase">
                  Pertanyaan Anda
                </p>
                <p className="mt-0.5 break-words leading-relaxed">
                  {aiSession.lastRequestPayload.question}
                </p>
              </div>
            )}

            {(aiSession.loading || aiSession.error) && (
              <AiAnalysisResultView
                result={null}
                requestPayload={aiSession.lastRequestPayload}
                loading={aiSession.loading}
                error={aiSession.error}
                onCancel={cancelAiAnalysis}
                onRetry={
                  aiSession.lastRequestPayload
                    ? () => void runAiAnalysis(aiSession.lastRequestPayload!, { recordInChat: true })
                    : undefined
                }
              />
            )}
          </section>

          {/* Smart "Lihat Pesan Terbaru" button when user scrolled up to read older messages */}
          {showScrollLatestBtn && (
            <div className="pointer-events-none absolute inset-x-0 bottom-3 z-10 flex justify-center">
              <button
                type="button"
                onClick={() =>
                  aiSession.loading || aiSession.error
                    ? scrollChatToBottom('smooth')
                    : scrollChatToLatestAnswer('smooth')
                }
                data-testid="ai-scroll-latest-btn"
                className="pointer-events-auto inline-flex cursor-pointer items-center gap-1.5 rounded-full border border-[var(--primary-soft-border)] bg-[var(--surface)] px-3.5 py-1.5 text-xs font-semibold text-[var(--primary-text)] shadow-[var(--shadow-md)] transition-transform hover:-translate-y-0.5"
              >
                <ArrowDown className="h-3.5 w-3.5" aria-hidden="true" />
                Lihat Pesan Terbaru
              </button>
            </div>
          )}
        </div>

        {/* Categorized Suggested Questions + Always-Accessible Composer */}
        <div className="space-y-3 border-t border-[var(--border-subtle)] pt-3.5">
          <div className="space-y-2">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <p className="text-xs font-semibold text-[var(--foreground-secondary)]">
                Pertanyaan Rekomendasi (sesuai kondisi profil aktif)
              </p>
              <Button
                size="sm"
                variant="ghost"
                onClick={() => setShowMoreQuestions((v) => !v)}
                data-testid="ai-more-questions-btn"
              >
                {showMoreQuestions ? (
                  <>
                    <ChevronUp className="h-3.5 w-3.5" aria-hidden="true" />
                    Tutup Kategori Pertanyaan
                  </>
                ) : (
                  <>
                    <ChevronDown className="h-3.5 w-3.5" aria-hidden="true" />
                    Lihat Pertanyaan Lain
                  </>
                )}
              </Button>
            </div>

            <div
              className="mg-scrollbar-none flex flex-nowrap gap-2 overflow-x-auto pb-0.5 sm:flex-wrap"
              data-testid="ai-suggested-questions"
            >
              {suggestedBundle.featured.map((sq, idx) => (
                <Button
                  key={sq.label}
                  size="sm"
                  variant="secondary"
                  className="h-auto shrink-0 whitespace-nowrap text-left sm:whitespace-normal"
                  disabled={aiSession.loading || !canInvokeAi || isInCooldown}
                  onClick={() => ask(sq.kind, sq.label)}
                  data-testid={
                    idx === 0 ? 'ai-quick-health' : idx === 1 ? 'ai-quick-risk' : undefined
                  }
                >
                  <Bot className="h-3.5 w-3.5 shrink-0 text-[var(--primary-text)]" aria-hidden="true" />
                  {sq.label}
                </Button>
              ))}
            </div>

            {showMoreQuestions && (
              <div
                className="grid gap-3.5 rounded-[16px] border border-[var(--border)] bg-[var(--surface-muted)] p-4 sm:grid-cols-2"
                data-testid="ai-categorized-questions"
              >
                {suggestedBundle.categories.map((cat) => (
                  <div key={cat.id} className="space-y-1.5">
                    <p className="text-[11px] font-semibold tracking-wider text-[var(--foreground-muted)] uppercase">
                      {cat.title}
                    </p>
                    <div className="flex flex-col gap-1.5">
                      {cat.questions.map((qItem) => (
                        <button
                          key={qItem.label}
                          type="button"
                          disabled={aiSession.loading || !canInvokeAi || isInCooldown}
                          onClick={() => {
                            setShowMoreQuestions(false);
                            ask(qItem.kind, qItem.label);
                          }}
                          className="cursor-pointer rounded-[12px] border border-[var(--border)] bg-[var(--surface)] px-3.5 py-2 text-left text-xs font-medium text-[var(--foreground-secondary)] transition-colors hover:border-[var(--primary-soft-border)] hover:bg-[var(--primary-soft)] hover:text-[var(--primary-text)] disabled:cursor-not-allowed disabled:opacity-50"
                        >
                          {qItem.label}
                        </button>
                      ))}
                    </div>
                  </div>
                ))}
              </div>
            )}
          </div>

          {isInCooldown && (
            <div
              role="status"
              aria-live="polite"
              data-testid="ai-cooldown-banner"
              className="flex items-center gap-2 rounded-[14px] border border-[var(--warning-border)] bg-[var(--warning-bg)] px-3.5 py-2.5 text-xs font-medium text-[var(--warning-text)] tabular-nums"
            >
              <Clock className="h-4 w-4 shrink-0" aria-hidden="true" />
              <span>
                Asisten AI sedang sibuk atau belum dapat merespons sementara. Anda baru dapat
                menggunakan Asisten AI lagi dalam{' '}
                <strong>{cooldownRemainingSec} detik</strong>.
              </span>
            </div>
          )}

          <form onSubmit={handleSubmit} className="space-y-2" noValidate>
            <div className="flex items-center gap-2">
              <input
                aria-label="Tulis pertanyaan tentang usaha Anda"
                type="text"
                maxLength={800}
                value={question}
                onChange={(e) => {
                  setQuestion(e.target.value);
                  if (questionErr) setQuestionErr(null);
                }}
                placeholder="Tanya soal margin, bahan, atau laba..."
                className="mg-input min-w-0 flex-1 !rounded-full px-4 py-2.5"
                data-testid="ai-question-input"
              />
              <Button
                type="submit"
                disabled={aiSession.loading || !canInvokeAi || isInCooldown}
                data-testid="ai-submit-btn"
                className="shrink-0"
              >
                <Send className="h-4 w-4" aria-hidden="true" />
                {aiSession.loading ? (
                  'Memproses...'
                ) : isInCooldown ? (
                  `Tunggu ${cooldownRemainingSec} dtk`
                ) : (
                  <>
                    <span className="hidden sm:inline">Kirim Pertanyaan</span>
                    <span className="sm:hidden">Kirim</span>
                  </>
                )}
              </Button>
            </div>
            {questionErr && (
              <p
                role="alert"
                className="text-xs font-medium text-[var(--danger-text)]"
                data-testid="ai-input-error"
              >
                {questionErr}
              </p>
            )}
          </form>
        </div>
      </Card>

      {/* Riwayat Chat Modal / Drawer (REV-20) */}
      <Modal
        open={historyOpen}
        title="Riwayat Chat Asisten AI"
        onClose={() => setHistoryOpen(false)}
        maxWidthClass="max-w-lg"
      >
        <div className="space-y-4" data-testid="ai-history-modal">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <p className="text-xs text-[var(--foreground-muted)]">
              Riwayat dipisahkan khusus untuk profil{' '}
              <strong className="text-[var(--foreground)]">{activeBusiness.name}</strong>.
              {aiHistoryPersistEnabled
                ? ' Tersimpan lokal di browser ini.'
                : ' Penyimpanan permanen nonaktif (hanya berlaku selama sesi ini).'}
            </p>
            <Button
              size="sm"
              onClick={() => {
                startNewAiChatSession();
                setHistoryOpen(false);
                pushToast('info', 'Percakapan baru dimulai.');
              }}
              data-testid="ai-new-chat-btn"
            >
              <MessageSquarePlus className="h-3.5 w-3.5" aria-hidden="true" />
              Percakapan Baru
            </Button>
          </div>

          {activeAiChatSessions.length === 0 ? (
            <EmptyState
              title="Belum ada riwayat percakapan"
              description="Kirim pertanyaan pertama Anda di Asisten AI untuk memulai percakapan."
            />
          ) : (
            <ul className="space-y-2" data-testid="ai-history-session-list">
              {activeAiChatSessions.map((sess) => {
                const isCurrent = sess.id === activeAiChatSessionId;
                const turnCount = sess.entries.filter((e) => e.role === 'user').length;
                return (
                  <li
                    key={sess.id}
                    className={[
                      'flex flex-wrap items-center justify-between gap-2 rounded-[14px] border p-3 text-xs transition-colors',
                      isCurrent
                        ? 'border-[var(--primary-soft-border)] bg-[var(--primary-soft)]'
                        : 'border-[var(--border)] bg-[var(--surface-muted)]',
                    ].join(' ')}
                  >
                    <button
                      type="button"
                      onClick={() => {
                        selectAiChatSession(sess.id);
                        setHistoryOpen(false);
                        pushToast('info', `Membuka percakapan "${sess.title}".`);
                      }}
                      data-testid={`open-chat-session-${sess.id}`}
                      className="min-w-0 flex-1 cursor-pointer text-left"
                    >
                      <div className="flex flex-wrap items-center gap-1.5">
                        <span className="truncate font-semibold text-[var(--foreground)]">
                          {sess.title}
                        </span>
                        {isCurrent && <StatusBadge tone="accent">Aktif</StatusBadge>}
                      </div>
                      <p className="mt-0.5 text-[11px] text-[var(--foreground-muted)]">
                        {turnCount} pertanyaan • Diperbarui {formatChatTime(sess.updatedAt)}
                      </p>
                    </button>
                    <Button
                      size="sm"
                      variant="ghost"
                      aria-label={`Hapus sesi ${sess.title}`}
                      data-testid={`delete-chat-session-${sess.id}`}
                      onClick={() => setDeleteSessionTargetId(sess.id)}
                    >
                      <Trash2 className="h-3.5 w-3.5 text-[var(--danger-text)]" aria-hidden="true" />
                    </Button>
                  </li>
                );
              })}
            </ul>
          )}

          {activeAiChatSessions.length > 0 && (
            <div className="flex justify-end border-t border-[var(--border-subtle)] pt-3">
              <Button
                size="sm"
                variant="danger"
                onClick={() => {
                  setHistoryOpen(false);
                  setConfirmClearOpen(true);
                }}
                data-testid="ai-history-clear-all-btn"
              >
                <Trash2 className="h-3.5 w-3.5" aria-hidden="true" />
                Hapus Semua Riwayat
              </Button>
            </div>
          )}
        </div>
      </Modal>

      {/* Delete Single Session Confirmation Modal */}
      <Modal
        open={Boolean(deleteSessionTargetId)}
        title="Hapus Sesi Percakapan Ini?"
        onClose={() => setDeleteSessionTargetId(null)}
      >
        <div className="space-y-4">
          <p className="text-sm leading-relaxed text-[var(--foreground-secondary)]">
            Sesi percakapan yang dipilih akan dihapus dari riwayat profil{' '}
            <strong className="text-[var(--foreground)]">{activeBusiness.name}</strong>. Data usaha
            dan kuota AI harian Anda tidak berubah.
          </p>
          <div className="flex justify-end gap-2">
            <Button variant="secondary" onClick={() => setDeleteSessionTargetId(null)}>
              Batal
            </Button>
            <Button
              variant="danger"
              data-testid="confirm-delete-session-btn"
              onClick={() => {
                if (deleteSessionTargetId) {
                  deleteAiChatSession(deleteSessionTargetId);
                }
                setDeleteSessionTargetId(null);
              }}
            >
              Ya, Hapus Sesi
            </Button>
          </div>
        </div>
      </Modal>

      {/* Delete Single Conversation Pair Confirmation Modal */}
      <Modal
        open={Boolean(deleteSinglePairId)}
        title="Hapus Percakapan Ini?"
        onClose={() => setDeleteSinglePairId(null)}
      >
        <div className="space-y-4">
          <p className="text-sm leading-relaxed text-[var(--foreground-secondary)]">
            Percakapan yang dipilih akan dihapus dari riwayat profil{' '}
            <strong className="text-[var(--foreground)]">{activeBusiness.name}</strong>. Data usaha
            dan transaksi Anda tidak akan berubah.
          </p>
          <div className="flex justify-end gap-2">
            <Button variant="secondary" onClick={() => setDeleteSinglePairId(null)}>
              Batal
            </Button>
            <Button
              variant="danger"
              data-testid="confirm-delete-single-chat-btn"
              onClick={() => {
                if (deleteSinglePairId) {
                  deleteAiChatPair(deleteSinglePairId);
                }
                setDeleteSinglePairId(null);
              }}
            >
              Ya, Hapus
            </Button>
          </div>
        </div>
      </Modal>

      {/* Clear All Conversation Confirmation Modal */}
      <Modal
        open={confirmClearOpen}
        title="Hapus Semua Riwayat Percakapan?"
        onClose={() => setConfirmClearOpen(false)}
      >
        <div className="space-y-4">
          <p className="text-sm leading-relaxed text-[var(--foreground-secondary)]">
            Seluruh riwayat percakapan Asisten AI untuk profil{' '}
            <strong className="text-[var(--foreground)]">{activeBusiness.name}</strong> akan dihapus
            permanen dari akun ini. Data usaha, transaksi, dan kuota harian Anda tetap
            aman.
          </p>
          <div className="flex justify-end gap-2">
            <Button variant="secondary" onClick={() => setConfirmClearOpen(false)}>
              Batal
            </Button>
            <Button
              variant="danger"
              data-testid="confirm-clear-chat-btn"
              onClick={() => {
                clearActiveAiChat();
                void clearAiBackendCache(activeBusiness.id);
                setConfirmClearOpen(false);
              }}
            >
              Ya, Hapus Semua
            </Button>
          </div>
        </div>
      </Modal>

      <PrivacyPolicyModal open={privacyOpen} onClose={() => setPrivacyOpen(false)} />
      <AiTermsModal open={aiTermsOpen} onClose={() => setAiTermsOpen(false)} />
    </div>
  );
}
