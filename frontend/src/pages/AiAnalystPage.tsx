import React, { useEffect, useMemo, useState } from 'react';
import { Bot, ChevronDown, ChevronUp, Clock, Send, ShieldCheck, Trash2 } from 'lucide-react';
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
  type UserDailyQuotaDto,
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
    activeAiChatHistory,
    aiExternalConsent,
    setAiExternalConsent,
    aiHistoryPersistEnabled,
    setAiHistoryPersistEnabled,
    activeDataFingerprint,
    cancelAiAnalysis,
    clearActiveAiChat,
    deleteAiChatPair,
    appendLocalAiChatPair,
    runAiAnalysis,
  } = useApp();

  const today = getJakartaToday();
  const range = useMemo(() => resolvePeriodRange('30d', today), [today]);
  const [question, setQuestion] = useState('');
  const [questionErr, setQuestionErr] = useState<string | null>(null);
  const [aiHealth, setAiHealth] = useState<AiHealthStatus | null>(null);
  const [liveUserQuota, setLiveUserQuota] = useState<UserDailyQuotaDto | null>(null);
  const [showMoreQuestions, setShowMoreQuestions] = useState(false);
  const [confirmClearOpen, setConfirmClearOpen] = useState(false);
  const [deleteSinglePairId, setDeleteSinglePairId] = useState<string | null>(null);

  useEffect(() => {
    const controller = new AbortController();
    fetchAiHealth(controller.signal, { bypassCache: true })
      .then((res) => {
        setAiHealth(res);
        if (res.userQuota) setLiveUserQuota(res.userQuota);
      })
      .catch(() => setAiHealth(null));
    return () => controller.abort();
  }, [aiSession.result?.generatedAt]);

  useEffect(() => {
    if (aiSession.result?.userQuota) {
      setLiveUserQuota(aiSession.result.userQuota);
    }
  }, [aiSession.result?.userQuota]);

  const effectiveQuota = liveUserQuota ?? aiHealth?.userQuota ?? null;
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

  if (!activeBusiness) return null;

  const canInvokeAi = activeBusiness.mode === 'demo' || aiExternalConsent;

  const ask = (
    kind: 'risk_explanation' | 'health_analysis' | 'scenario_comparison' | 'general_qa',
    qText: string
  ) => {
    if (aiSession.loading) return;
    setQuestionErr(null);
    const trimmed = qText.trim();
    if (!trimmed) {
      setQuestionErr('Masukkan pertanyaan terlebih dahulu.');
      return;
    }
    if (trimmed.length > 800) {
      setQuestionErr('Pertanyaan maksimal 800 karakter.');
      return;
    }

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

    if (isQuotaExhausted) {
      setQuestionErr(
        'Kuota AI hari ini telah habis. Anda tetap dapat menggunakan seluruh fitur utama MarginGuard.'
      );
      return;
    }

    if (!canInvokeAi) {
      setQuestionErr(
        'Centang persetujuan pengiriman ringkasan data ke layanan AI terlebih dahulu, atau gunakan fitur analisis otomatis non-AI.'
      );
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
    if (aiHealth.status === 'available') {
      return <StatusBadge tone="success">Aktif</StatusBadge>;
    }
    if (aiHealth.status === 'configured_unverified') {
      return <StatusBadge tone="info">Aktif</StatusBadge>;
    }
    if (aiHealth.status === 'fallback_active' || aiHealth.status === 'provider_unavailable') {
      return <StatusBadge tone="warning">Analisis Otomatis Aktif</StatusBadge>;
    }
    return <StatusBadge tone="warning">Mode Analisis Otomatis</StatusBadge>;
  })();

  return (
    <div className="mg-page-enter space-y-5">
      <PageHeader
        title="Asisten AI MarginGuard"
        subtitle="Tanyakan tentang harga bahan, biaya produksi (HPP), keuntungan, arus kas, risiko, atau strategi usaha Anda. Jawaban disusun dari data usaha aktif tanpa mengubah transaksi."
        actions={
          <div className="flex flex-wrap items-center gap-2">
            {healthBadge}
            {activeAiChatHistory.length > 0 && (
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

      {/* Daily AI Quota Indicator Card (Section 15) */}
      <Card data-testid="ai-quota-card" className="space-y-3">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <div className="flex items-center gap-2">
            <span className="text-sm font-semibold text-[var(--foreground)]">
              Asisten AI MarginGuard
            </span>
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
                  ? 'Kuota AI hari ini telah habis. Anda tetap dapat menggunakan seluruh fitur utama MarginGuard.'
                  : `Sisa ${effectiveQuota.remaining} pesan hari ini. Kuota diperbarui pukul ${effectiveQuota.resetAtLabel}.`}
              </p>
              <span className="text-[11px] text-[var(--foreground-subtle)]">
                Berlaku per perangkat • Fallback &amp; jawaban cepat lokal tidak memotong kuota
              </span>
            </div>
          </div>
        ) : (
          <p className="text-xs text-[var(--foreground-muted)]">
            Memuat informasi kuota AI harian... Kuota diperbarui pukul 00.00 WIB.
          </p>
        )}
      </Card>

      {/* Grounded Active-Profile Context Summary Strip */}
      <Card>
        <div className="flex flex-wrap items-center justify-between gap-2">
          <p className="text-[11px] font-semibold tracking-wider text-[var(--foreground-muted)] uppercase">
            Konteks Data Usaha Aktif — {activeBusiness.name} ({range.label})
          </p>
          <span className="text-[11px] text-[var(--foreground-subtle)]">
            Sumber tunggal jawaban AI
          </span>
        </div>
        <div className="mt-3 grid gap-2.5 text-xs tabular-nums sm:grid-cols-3 lg:grid-cols-5">
          <div className="rounded-[14px] border border-[var(--border-subtle)] bg-[var(--surface-muted)] px-3.5 py-3">
            <span className="block text-[11px] text-[var(--foreground-muted)]">Total Penjualan</span>
            <strong className="mg-kpi-num mt-1 block text-[16px] font-medium text-[var(--foreground)]">
              {summary.hasData ? formatRp(summary.revenueRp) : 'Belum ada data'}
            </strong>
          </div>
          <div className="rounded-[14px] border border-[var(--border-subtle)] bg-[var(--surface-muted)] px-3.5 py-3">
            <span className="block text-[11px] text-[var(--foreground-muted)]">
              Estimasi Laba Usaha
            </span>
            <strong className="mg-kpi-num mt-1 block text-[16px] font-medium text-[var(--foreground)]">
              {summary.hasData ? formatRp(summary.estimatedOperatingProfitRp) : 'Belum ada data'}
            </strong>
          </div>
          <div className="rounded-[14px] border border-[var(--border-subtle)] bg-[var(--surface-muted)] px-3.5 py-3">
            <span className="block text-[11px] text-[var(--foreground-muted)]">
              Arus Kas Bersih
            </span>
            <strong className="mg-kpi-num mt-1 block text-[16px] font-medium text-[var(--foreground)]">
              {summary.hasData ? formatRp(summary.netCashflowRp) : 'Belum ada data'}
            </strong>
          </div>
          <div className="rounded-[14px] border border-[var(--border-subtle)] bg-[var(--surface-muted)] px-3.5 py-3">
            <span className="block text-[11px] text-[var(--foreground-muted)]">
              Persentase Keuntungan
            </span>
            <strong className="mg-kpi-num mt-1 block text-[16px] font-medium text-[var(--foreground)]">
              {formatPct(summary.weightedGrossMarginPct)}
            </strong>
          </div>
          <div className="rounded-[14px] border border-[var(--border-subtle)] bg-[var(--surface-muted)] px-3.5 py-3">
            <span className="block text-[11px] text-[var(--foreground-muted)]">Risiko Aktif</span>
            <strong className="mg-kpi-num mt-1 block text-[16px] font-medium text-[var(--foreground)]">
              {activeAlerts.filter((a) => a.status !== 'resolved').length} sinyal
            </strong>
          </div>
        </div>
      </Card>

      {/* Privacy Notice & Optional History Persistence Toggle */}
      <InlineAlert tone="info" title="Privasi & Pengaturan Riwayat Percakapan">
        <div className="space-y-2.5">
          <p>
            Saat Anda mengirim pertanyaan, MarginGuard hanya mengirimkan ringkasan angka usaha yang
            relevan pada profil aktif (tanpa data pelanggan, tanpa profil lain, tanpa seluruh
            penyimpanan perangkat) ke layanan AI eksternal untuk menyusun penjelasan.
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
                oleh MarginGuard AI.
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
              <strong>Simpan riwayat percakapan di perangkat ini</strong> (dipisahkan per profil
              usaha). Jika tidak dicentang, percakapan hanya tampil selama sesi ini dan tidak
              disimpan permanen.
            </span>
          </label>
        </div>
      </InlineAlert>

      {/* Categorized Suggested Questions + Composer */}
      <Card className="space-y-4">
        <div className="space-y-2.5">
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

          <div className="flex flex-wrap gap-2" data-testid="ai-suggested-questions">
            {suggestedBundle.featured.map((sq, idx) => (
              <Button
                key={sq.label}
                size="sm"
                variant="secondary"
                className="h-auto whitespace-normal text-left"
                disabled={aiSession.loading || !canInvokeAi}
                onClick={() => ask(sq.kind, sq.label)}
                data-testid={
                  idx === 0 ? 'ai-quick-health' : idx === 1 ? 'ai-quick-risk' : undefined
                }
              >
                <Bot className="h-3.5 w-3.5 text-[var(--primary-text)]" aria-hidden="true" />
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
                        disabled={aiSession.loading || !canInvokeAi}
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

        <form onSubmit={handleSubmit} className="space-y-2" noValidate>
          <div className="flex flex-col gap-2 sm:flex-row">
            <input
              aria-label="Tulis pertanyaan tentang usaha Anda"
              type="text"
              maxLength={800}
              value={question}
              onChange={(e) => {
                setQuestion(e.target.value);
                if (questionErr) setQuestionErr(null);
              }}
              placeholder="Tanyakan tentang usaha Anda..."
              className="mg-input flex-1 !rounded-full px-4 py-2.5"
              data-testid="ai-question-input"
            />
            <Button
              type="submit"
              disabled={aiSession.loading || !canInvokeAi}
              data-testid="ai-submit-btn"
            >
              <Send className="h-4 w-4" aria-hidden="true" />
              {aiSession.loading ? 'Memproses...' : 'Kirim Pertanyaan'}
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
      </Card>

      {/* Active loading / error state */}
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

      {/* Conversation Thread */}
      <section aria-label="Riwayat percakapan MarginGuard AI" className="space-y-4">
        {conversationPairs.length === 0 && !aiSession.loading && !aiSession.error ? (
          <EmptyState
            title="Belum ada percakapan pada profil ini"
            description="Pilih pertanyaan rekomendasi di atas atau ketik pertanyaan Anda sendiri mengenai harga bahan, HPP, margin, arus kas, atau keputusan usaha."
          />
        ) : (
          <div className="space-y-4" data-testid="ai-chat-thread">
            {conversationPairs.map((pair) => {
              const isStale = Boolean(
                pair.assistantEntry?.dataFingerprint &&
                  pair.assistantEntry.dataFingerprint !== activeDataFingerprint
              );

              return (
                <div
                  key={pair.id}
                  className="space-y-3 rounded-[18px] border border-[var(--border)] bg-[var(--surface-muted)] p-4"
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
                      <p className="mt-0.5 break-words leading-relaxed">{pair.userEntry.content}</p>
                    </div>
                  )}

                  {isStale && (
                    <InlineAlert tone="warning" title="Data usaha telah berubah">
                      Jawaban di bawah ini dibuat sebelum perubahan data terbaru pada profil Anda,
                      sehingga angkanya mungkin tidak lagi mencerminkan kondisi usaha saat ini.
                    </InlineAlert>
                  )}

                  {pair.assistantEntry?.response && (
                    <AiAnalysisResultView
                      result={pair.assistantEntry.response}
                      requestPayload={pair.assistantEntry.requestPayload ?? null}
                      loading={false}
                      error={null}
                      onSelectSuggestedQuestion={(sq) => ask('general_qa', sq)}
                    />
                  )}
                </div>
              );
            })}
          </div>
        )}
      </section>

      {/* Delete Single Conversation Confirmation Modal */}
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
            Seluruh riwayat percakapan MarginGuard AI untuk profil{' '}
            <strong className="text-[var(--foreground)]">{activeBusiness.name}</strong> akan dihapus
            permanen dari perangkat ini dan cache terkait akan dibersihkan. Data usaha dan transaksi
            Anda tetap aman.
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
    </div>
  );
}
