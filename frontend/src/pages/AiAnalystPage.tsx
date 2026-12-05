import React, { useEffect, useMemo, useState } from 'react';
import { Bot, Send, ShieldCheck, Trash2 } from 'lucide-react';
import { useApp } from '../app/AppProvider';
import { calculateFinancialSummary, resolvePeriodRange } from '../domain/finance';
import { calculateProductHpp } from '../domain/hpp';
import { getJakartaToday } from '../domain/pricing';
import {
  buildBusinessAiContext,
  buildDeterministicSuggestedQuestions,
} from '../domain/aiContextBuilder';
import { fetchAiHealth, type AiHealthStatus } from '../services/apiClient';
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
    cancelAiAnalysis,
    clearActiveAiChat,
    runAiAnalysis,
  } = useApp();

  const today = getJakartaToday();
  const range = useMemo(() => resolvePeriodRange('30d', today), [today]);
  const [question, setQuestion] = useState('');
  const [questionErr, setQuestionErr] = useState<string | null>(null);
  const [aiHealth, setAiHealth] = useState<AiHealthStatus | null>(null);
  const [confirmClearOpen, setConfirmClearOpen] = useState(false);

  // Fetch cached AI health once on mount (does NOT consume external AI quota — Section 17)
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

  const suggestedQuestions = useMemo(() => {
    if (!activeBusiness) return [];
    return buildDeterministicSuggestedQuestions({
      business: activeBusiness,
      summary,
      productCalcs,
      alerts: activeAlerts,
      scenarios: activeScenarios,
    });
  }, [activeBusiness, summary, productCalcs, activeAlerts, activeScenarios]);

  if (!activeBusiness) return null;

  // Privacy consent requirement (Section 20): demo synthetic profiles can proceed with clear notice;
  // local (non-demo) profiles require explicit user opt-in before sending business metrics to external AI.
  const canInvokeAi = activeBusiness.mode === 'demo' || aiExternalConsent;

  const ask = (
    kind: 'risk_explanation' | 'health_analysis' | 'scenario_comparison' | 'general_qa',
    qText: string
  ) => {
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
    if (!canInvokeAi) {
      setQuestionErr(
        'Setujui pengiriman konteks metrik ke penyedia AI eksternal terlebih dahulu, atau gunakan fitur analisis deterministik non-AI.'
      );
      return;
    }

    const context = buildBusinessAiContext({
      kind,
      question: trimmed,
      business: activeBusiness,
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
    if (!aiHealth) return <StatusBadge tone="neutral">Memeriksa status AI...</StatusBadge>;
    if (aiHealth.status === 'available') {
      return (
        <StatusBadge tone="success">
          Koneksi AI Terverifikasi ({aiHealth.model})
        </StatusBadge>
      );
    }
    if (aiHealth.status === 'configured_unverified') {
      return (
        <StatusBadge tone="info">
          Konfigurasi AI Tersedia ({aiHealth.model})
        </StatusBadge>
      );
    }
    if (aiHealth.status === 'fallback_active' || aiHealth.status === 'provider_unavailable') {
      return <StatusBadge tone="warning">Fallback Berbasis Aturan Aktif</StatusBadge>;
    }
    return <StatusBadge tone="warning">Mode Analisis Berbasis Aturan</StatusBadge>;
  })();

  return (
    <div className="space-y-5">
      <PageHeader
        title="AI Business Analyst"
        subtitle="Asisten analisis kontekstual untuk UMKM kuliner — menjelaskan angka mesin bisnis MarginGuard tanpa mengubah transaksi maupun mengarang data."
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
                <Trash2 className="h-3.5 w-3.5" aria-hidden="true" />
                Bersihkan Percakapan
              </Button>
            )}
          </div>
        }
      />

      {/* Privacy & Third-Party AI Consent Notice (Section 20) */}
      <InlineAlert tone="info" title="Privasi & Data Minimum ke Penyedia AI Eksternal">
        <div className="space-y-2">
          <p>
            Saat Anda mengirim pertanyaan, MarginGuard hanya mengirimkan ringkasan metrik terhitung profil aktif (tanpa API key, tanpa data pelanggan, tanpa seluruh LocalStorage) ke penyedia AI eksternal yang dikonfigurasi. Seluruh fitur non-AI (HPP, Radar Risiko, Keuangan, Simulator) tetap bekerja penuh tanpa AI.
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
                Saya menyetujui pengiriman ringkasan metrik profil lokal ini untuk analisis AI eksternal.
              </span>
            </label>
          ) : (
            <p className="flex items-center gap-1.5 text-xs font-medium text-blue-950">
              <ShieldCheck className="h-3.5 w-3.5" aria-hidden="true" />
              Profil ini menggunakan data demo sintetis (bukan data usaha nyata).
            </p>
          )}
        </div>
      </InlineAlert>

      {/* Grounded Active-Profile Metric Preview */}
      <Card>
        <p className="text-xs font-semibold uppercase tracking-wide text-slate-500">
          Konteks Metrik Terhitung — {activeBusiness.name} ({range.label})
        </p>
        <div className="mt-2.5 flex flex-wrap gap-2 text-xs tabular-nums">
          <span className="rounded-lg bg-slate-100 px-2.5 py-1.5 font-medium text-slate-800">
            Omzet: {summary.hasData ? formatRp(summary.revenueRp) : 'Belum ada data'}
          </span>
          <span className="rounded-lg bg-slate-100 px-2.5 py-1.5 font-medium text-slate-800">
            Laba Ops (Est.):{' '}
            {summary.hasData ? formatRp(summary.estimatedOperatingProfitRp) : 'Belum ada data'}
          </span>
          <span className="rounded-lg bg-slate-100 px-2.5 py-1.5 font-medium text-slate-800">
            Kas Bersih: {summary.hasData ? formatRp(summary.netCashflowRp) : 'Belum ada data'}
          </span>
          <span className="rounded-lg bg-slate-100 px-2.5 py-1.5 font-medium text-slate-800">
            Margin Tertimbang: {formatPct(summary.weightedGrossMarginPct)}
          </span>
          <span className="rounded-lg bg-slate-100 px-2.5 py-1.5 font-medium text-slate-800">
            Risiko Aktif: {activeAlerts.filter((a) => a.status !== 'resolved').length}
          </span>
        </div>
      </Card>

      {/* Intelligent Deterministic Suggested Questions + Chat Input (Sections 12 & 13) */}
      <Card className="space-y-4">
        <div className="space-y-2">
          <p className="text-xs font-semibold text-slate-600">
            Pertanyaan yang Disarankan (berdasarkan kondisi profil aktif):
          </p>
          <div className="flex flex-wrap gap-2" data-testid="ai-suggested-questions">
            {suggestedQuestions.map((sq, idx) => (
              <Button
                key={idx}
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
        </div>

        <form onSubmit={handleSubmit} className="space-y-2" noValidate>
          <div className="flex flex-col gap-2 sm:flex-row">
            <input
              aria-label="Pertanyaan tentang data usaha aktif"
              type="text"
              maxLength={800}
              value={question}
              onChange={(e) => {
                setQuestion(e.target.value);
                if (questionErr) setQuestionErr(null);
              }}
              placeholder="Tanyakan tentang HPP, margin, risiko harga, arus kas, atau skenario (maks. 800 karakter)..."
              className="flex-1 rounded-lg border border-slate-300 px-3 py-2.5 text-sm"
              data-testid="ai-question-input"
            />
            <Button
              type="submit"
              disabled={aiSession.loading || !canInvokeAi}
              data-testid="ai-submit-btn"
            >
              <Send className="h-4 w-4" aria-hidden="true" />
              {aiSession.loading ? 'Memproses...' : 'Tanya Analis'}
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

      {/* Profile-Isolated Conversation Thread (Section 12) */}
      <section aria-label="Riwayat percakapan analis bisnis" className="space-y-4">
        {activeAiChatHistory.length === 0 && !aiSession.loading && !aiSession.error ? (
          <EmptyState
            title="Belum ada percakapan pada profil ini"
            description="Pilih salah satu pertanyaan yang disarankan di atas atau ketik pertanyaan Anda tentang margin, biaya produksi, risiko harga bahan, atau arus kas."
          />
        ) : (
          <div className="space-y-4" data-testid="ai-chat-thread">
            {activeAiChatHistory.map((entry) =>
              entry.role === 'user' ? (
                <div
                  key={entry.id}
                  className="ml-auto max-w-2xl rounded-xl border border-emerald-200 bg-emerald-50 px-4 py-3 text-sm text-emerald-950"
                >
                  <p className="text-[11px] font-semibold uppercase text-emerald-800">Anda</p>
                  <p className="mt-0.5 break-words">{entry.content}</p>
                </div>
              ) : entry.response ? (
                <AiAnalysisResultView
                  key={entry.id}
                  result={entry.response}
                  requestPayload={entry.requestPayload ?? null}
                  loading={false}
                  error={null}
                  onSelectSuggestedQuestion={(sq) => ask('general_qa', sq)}
                />
              ) : null
            )}
          </div>
        )}
      </section>

      {/* Clear Conversation Confirmation Modal (Section 12) */}
      <Modal
        open={confirmClearOpen}
        title="Konfirmasi Bersihkan Percakapan"
        onClose={() => setConfirmClearOpen(false)}
      >
        <div className="space-y-4">
          <p className="text-sm text-slate-700">
            Riwayat percakapan AI untuk profil <strong>{activeBusiness.name}</strong> akan dihapus dari sesi ini. Data usaha dan transaksi Anda tidak akan berubah.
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
                setConfirmClearOpen(false);
              }}
            >
              Ya, Bersihkan
            </Button>
          </div>
        </div>
      </Modal>
    </div>
  );
}
