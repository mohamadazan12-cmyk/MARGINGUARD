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
  const [showMoreQuestions, setShowMoreQuestions] = useState(false);
  const [confirmClearOpen, setConfirmClearOpen] = useState(false);
  const [deleteSinglePairId, setDeleteSinglePairId] = useState<string | null>(null);

  // Fetch cached AI health once on mount (does NOT consume external AI quota)
  useEffect(() => {
    const controller = new AbortController();
    fetchAiHealth(controller.signal)
      .then((res) => setAiHealth(res))
      .catch(() => setAiHealth(null));
    return () => controller.abort();
  }, [aiSession.result?.generatedAt]);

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

  // Group history entries into user+assistant pairs for clean per-conversation deletion & timestamps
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

  // Privacy consent requirement: demo synthetic profiles proceed with notice;
  // local (non-demo) profiles require explicit user opt-in before sending metrics to external AI.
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

    // Section 20: Handle out-of-scope, ambiguous, and manual/non-API price queries locally (0 Gemini quota)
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

  // Section 25: Never display raw model name, provider URL, or technical code in regular user UI
  const healthBadge = (() => {
    if (!aiHealth) return <StatusBadge tone="neutral">Memeriksa status MarginGuard AI...</StatusBadge>;
    if (aiHealth.status === 'available') {
      return <StatusBadge tone="success">MarginGuard AI Aktif</StatusBadge>;
    }
    if (aiHealth.status === 'configured_unverified') {
      return <StatusBadge tone="info">MarginGuard AI Siap Digunakan</StatusBadge>;
    }
    if (aiHealth.status === 'fallback_active' || aiHealth.status === 'provider_unavailable') {
      return <StatusBadge tone="warning">Analisis Otomatis Sederhana Aktif</StatusBadge>;
    }
    return <StatusBadge tone="warning">Mode Analisis Otomatis Sederhana</StatusBadge>;
  })();

  return (
    <div className="space-y-5">
      <PageHeader
        title="MarginGuard AI — Asisten Bisnis"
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
                <Trash2 className="h-3.5 w-3.5 text-rose-600" aria-hidden="true" />
                Hapus Semua Riwayat
              </Button>
            )}
          </div>
        }
      />

      {/* Privacy Notice & Optional History Persistence Toggle (Sections 22 & 25) */}
      <InlineAlert tone="info" title="Privasi & Pengaturan Riwayat Percakapan">
        <div className="space-y-2.5">
          <p>
            Saat Anda mengirim pertanyaan, MarginGuard hanya mengirimkan ringkasan angka usaha yang relevan pada profil aktif (tanpa data pelanggan, tanpa profil lain, tanpa seluruh penyimpanan perangkat) ke layanan AI eksternal untuk menyusun penjelasan.
          </p>

          {activeBusiness.mode === 'local' ? (
            <label className="flex items-start gap-2 font-medium text-blue-950">
              <input
                type="checkbox"
                checked={aiExternalConsent}
                onChange={(e) => setAiExternalConsent(e.target.checked)}
                data-testid="ai-privacy-consent-checkbox"
              />
              <span>
                Saya menyetujui pengiriman ringkasan angka usaha profil lokal ini untuk dianalisis oleh MarginGuard AI.
              </span>
            </label>
          ) : (
            <p className="flex items-center gap-1.5 text-xs font-medium text-blue-950">
              <ShieldCheck className="h-3.5 w-3.5" aria-hidden="true" />
              Profil ini menggunakan data demo sintetis (bukan data usaha nyata).
            </p>
          )}

          <label className="flex items-start gap-2 border-t border-blue-200/70 pt-2 text-xs text-blue-950">
            <input
              type="checkbox"
              checked={aiHistoryPersistEnabled}
              onChange={(e) => setAiHistoryPersistEnabled(e.target.checked)}
              data-testid="ai-history-persist-toggle"
            />
            <span>
              <strong>Simpan riwayat percakapan di perangkat ini</strong> (dipisahkan per profil usaha). Jika tidak dicentang, percakapan hanya tampil selama sesi ini dan tidak disimpan permanen.
            </span>
          </label>
        </div>
      </InlineAlert>

      {/* Grounded Active-Profile Metric Preview */}
      <Card>
        <p className="text-xs font-semibold uppercase tracking-wide text-slate-500">
          Ringkasan Data Usaha Aktif — {activeBusiness.name} ({range.label})
        </p>
        <div className="mt-2.5 flex flex-wrap gap-2 text-xs tabular-nums">
          <span className="rounded-lg bg-slate-100 px-2.5 py-1.5 font-medium text-slate-800">
            Omzet: {summary.hasData ? formatRp(summary.revenueRp) : 'Belum ada data'}
          </span>
          <span className="rounded-lg bg-slate-100 px-2.5 py-1.5 font-medium text-slate-800">
            Estimasi Laba Ops:{' '}
            {summary.hasData ? formatRp(summary.estimatedOperatingProfitRp) : 'Belum ada data'}
          </span>
          <span className="rounded-lg bg-slate-100 px-2.5 py-1.5 font-medium text-slate-800">
            Arus Kas Bersih: {summary.hasData ? formatRp(summary.netCashflowRp) : 'Belum ada data'}
          </span>
          <span className="rounded-lg bg-slate-100 px-2.5 py-1.5 font-medium text-slate-800">
            Margin Kotor: {formatPct(summary.weightedGrossMarginPct)}
          </span>
          <span className="rounded-lg bg-slate-100 px-2.5 py-1.5 font-medium text-slate-800">
            Risiko Aktif: {activeAlerts.filter((a) => a.status !== 'resolved').length}
          </span>
        </div>
      </Card>

      {/* Categorized Deterministic Suggested Questions + Free-Text Chat Input (Sections 20 & 21) */}
      <Card className="space-y-4">
        <div className="space-y-2.5">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <p className="text-xs font-semibold text-slate-600">
              Pertanyaan Rekomendasi (sesuai kondisi profil aktif):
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
                disabled={aiSession.loading || !canInvokeAi}
                onClick={() => ask(sq.kind, sq.label)}
                data-testid={idx === 0 ? 'ai-quick-health' : idx === 1 ? 'ai-quick-risk' : undefined}
              >
                <Bot className="h-3.5 w-3.5" aria-hidden="true" />
                {sq.label}
              </Button>
            ))}
          </div>

          {showMoreQuestions && (
            <div
              className="grid gap-3 rounded-xl border border-slate-200 bg-slate-50 p-3.5 sm:grid-cols-2"
              data-testid="ai-categorized-questions"
            >
              {suggestedBundle.categories.map((cat) => (
                <div key={cat.id} className="space-y-1.5">
                  <p className="text-xs font-bold uppercase tracking-wide text-slate-700">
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
                        className="cursor-pointer rounded-lg border border-slate-200 bg-white px-2.5 py-1.5 text-left text-xs font-medium text-slate-700 hover:border-emerald-300 hover:bg-emerald-50 hover:text-emerald-900 disabled:cursor-not-allowed disabled:opacity-50"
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
              placeholder="Ketik pertanyaan Anda sendiri, misal: Harga sawi berapa? atau Produk mana paling untung?"
              className="flex-1 rounded-lg border border-slate-300 px-3 py-2.5 text-sm"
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
            <p role="alert" className="text-xs font-medium text-red-700" data-testid="ai-input-error">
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

      {/* Profile-Isolated Conversation Thread with Timestamps, Stale Data Warning, Per-Item Delete (Section 22) */}
      <section aria-label="Riwayat percakapan MarginGuard AI" className="space-y-4">
        {conversationPairs.length === 0 && !aiSession.loading && !aiSession.error ? (
          <EmptyState
            title="Belum ada percakapan pada profil ini"
            description="Pilih pertanyaan rekomendasi di atas atau ketik pertanyaan Anda sendiri mengenai harga bahan, HPP, margin, arus kas, atau keputusan usaha."
          />
        ) : (
          <div className="space-y-5" data-testid="ai-chat-thread">
            {conversationPairs.map((pair) => {
              const isStale = Boolean(
                pair.assistantEntry?.dataFingerprint &&
                  pair.assistantEntry.dataFingerprint !== activeDataFingerprint
              );

              return (
                <div
                  key={pair.id}
                  className="space-y-2.5 rounded-2xl border border-slate-200/80 bg-slate-50/60 p-3.5"
                >
                  <div className="flex flex-wrap items-center justify-between gap-2 text-[11px] text-slate-500">
                    <span className="inline-flex items-center gap-1">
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
                      <Trash2 className="h-3 w-3 text-rose-600" aria-hidden="true" />
                      Hapus
                    </Button>
                  </div>

                  {pair.userEntry && (
                    <div className="ml-auto max-w-2xl rounded-xl border border-emerald-200 bg-emerald-50 px-4 py-3 text-sm text-emerald-950">
                      <p className="text-[11px] font-semibold uppercase text-emerald-800">Anda</p>
                      <p className="mt-0.5 break-words">{pair.userEntry.content}</p>
                    </div>
                  )}

                  {isStale && (
                    <InlineAlert tone="warning" title="Data usaha telah berubah">
                      Jawaban di bawah ini dibuat sebelum perubahan data terbaru pada profil Anda, sehingga angkanya mungkin tidak lagi mencerminkan kondisi usaha saat ini.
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

      {/* Delete Single Conversation Confirmation Modal (Sections 13 & 22) */}
      <Modal
        open={Boolean(deleteSinglePairId)}
        title="Hapus Percakapan Ini?"
        onClose={() => setDeleteSinglePairId(null)}
      >
        <div className="space-y-4">
          <p className="text-sm text-slate-700">
            Percakapan yang dipilih akan dihapus dari riwayat profil <strong>{activeBusiness.name}</strong>. Data usaha dan transaksi Anda tidak akan berubah.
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

      {/* Clear All Conversation Confirmation Modal (Sections 13 & 22) */}
      <Modal
        open={confirmClearOpen}
        title="Hapus Semua Riwayat Percakapan?"
        onClose={() => setConfirmClearOpen(false)}
      >
        <div className="space-y-4">
          <p className="text-sm text-slate-700">
            Seluruh riwayat percakapan MarginGuard AI untuk profil <strong>{activeBusiness.name}</strong> akan dihapus permanen dari perangkat ini dan cache terkait akan dibersihkan. Data usaha dan transaksi Anda tetap aman.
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
