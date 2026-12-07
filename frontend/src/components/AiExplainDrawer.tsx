import { useEffect, useState } from 'react';
import { useLocation, useNavigate } from 'react-router-dom';
import { ArrowRight, Bot, ChevronDown, ChevronUp, Loader2, Sparkles, X } from 'lucide-react';
import type { AiAnalyzeRequestPayload, AiAnalyzeResponseDto } from '../services/apiClient';
import { useApp } from '../app/AppProvider';
import { Button, InlineAlert, StatusBadge } from './ui';
import { formatRp } from '../lib/format';

interface VerifiedActionTarget {
  path: string;
  buttonLabel: string;
  samePageLabel: string;
  sectionIds: string[];
  samePageNotice: string;
}

/**
 * Strictly verified navigation allowlist for AI recommendation buttons.
 * AI can only emit known action type keys — never arbitrary URLs.
 */
const VERIFIED_ACTION_TARGETS: Record<string, VerifiedActionTarget> = {
  open_risk: {
    path: '/app/risiko',
    buttonLabel: 'Lihat Risiko Keuntungan',
    samePageLabel: 'Fokus ke Daftar Risiko',
    sectionIds: ['risk-alerts-section'],
    samePageNotice: 'Anda sudah berada di Radar Risiko Keuntungan — diarahkan ke daftar peringatan.',
  },
  open_ingredients: {
    path: '/app/bahan',
    buttonLabel: 'Periksa Harga Bahan',
    samePageLabel: 'Fokus ke Daftar Bahan',
    sectionIds: ['ingredients-list-section'],
    samePageNotice: 'Anda sudah berada di halaman Bahan & Pembelian — diarahkan ke daftar bahan.',
  },
  open_finances: {
    path: '/app/keuangan',
    buttonLabel: 'Lihat Catatan Keuangan',
    samePageLabel: 'Fokus ke Riwayat Transaksi',
    sectionIds: ['financials-ledger-section'],
    samePageNotice: 'Anda sudah berada di halaman Keuangan — diarahkan ke ringkasan dan riwayat transaksi.',
  },
  open_scenario: {
    path: '/app/simulasi',
    buttonLabel: 'Lihat Simulasi Bisnis',
    samePageLabel: 'Fokus ke Perbandingan Skenario',
    sectionIds: ['simulator-results-section', 'simulator-form-section'],
    samePageNotice: 'Anda sudah berada di Simulasi Bisnis — diarahkan ke bagian perbandingan skenario.',
  },
  ask_for_data: {
    path: '/app/bahan',
    buttonLabel: 'Lengkapi Data Bahan',
    samePageLabel: 'Fokus ke Daftar Bahan',
    sectionIds: ['ingredients-list-section'],
    samePageNotice: 'Anda sudah berada di halaman Bahan & Pembelian — silakan lengkapi data bahan Anda.',
  },
};

const PRIORITY_BADGE: Record<'high' | 'medium' | 'low', { tone: 'danger' | 'warning' | 'neutral'; label: string }> = {
  high: { tone: 'danger', label: 'Segera Diperiksa' },
  medium: { tone: 'warning', label: 'Perlu Diperhatikan' },
  low: { tone: 'neutral', label: 'Pantau Berkala' },
};

function AiLoadingProgress({ onCancel }: { onCancel?: () => void }) {
  const [elapsedSec, setElapsedSec] = useState(0);

  useEffect(() => {
    const id = window.setInterval(() => {
      setElapsedSec((s) => s + 1);
    }, 1000);
    return () => window.clearInterval(id);
  }, []);

  const stageLabel =
    elapsedSec < 3
      ? 'Menyiapkan konteks metrik profil aktif...'
      : elapsedSec < 10
        ? 'MarginGuard AI sedang menganalisis data usaha...'
        : 'Memvalidasi angka & menyusun rekomendasi terstruktur...';

  return (
    <div
      className="flex flex-wrap items-center justify-between gap-3 rounded-[18px] border border-[var(--border)] bg-[var(--surface-muted)] p-4 text-sm text-[var(--foreground)]"
      role="status"
      aria-live="polite"
      data-testid="ai-loading-state"
    >
      <div className="flex items-center gap-3">
        <Loader2
          className="h-4 w-4 shrink-0 animate-spin text-[var(--primary-text)]"
          aria-hidden="true"
        />
        <div>
          <p className="font-medium text-[var(--foreground)]">{stageLabel}</p>
          <p className="text-xs text-[var(--foreground-muted)] tabular-nums">
            Waktu berjalan: {elapsedSec} dtk • Fitur non-AI tetap dapat digunakan.
          </p>
        </div>
      </div>
      {onCancel && (
        <Button
          size="sm"
          variant="secondary"
          onClick={onCancel}
          data-testid="ai-cancel-btn"
        >
          <X className="h-3.5 w-3.5" aria-hidden="true" />
          Batalkan
        </Button>
      )}
    </div>
  );
}

export function AiAnalysisResultView({
  result,
  requestPayload,
  loading,
  error,
  onRetry,
  onCancel,
  onSelectSuggestedQuestion,
  contextQuery,
  onActionNavigate,
  collapsibleDetails = false,
}: {
  result: AiAnalyzeResponseDto | null;
  requestPayload: AiAnalyzeRequestPayload | null;
  loading: boolean;
  error: string | null;
  onRetry?: () => void;
  onCancel?: () => void;
  onSelectSuggestedQuestion?: (question: string) => void;
  contextQuery?: { productId?: string; alertId?: string };
  onActionNavigate?: (actionType: string, targetPath: string) => void;
  collapsibleDetails?: boolean;
}) {
  const navigate = useNavigate();
  const location = useLocation();
  const { pushToast } = useApp();
  const [expandedResultKey, setExpandedResultKey] = useState<string | null>(null);

  const handleVerifiedAction = (actionType: string) => {
    const target = VERIFIED_ACTION_TARGETS[actionType];
    if (!target) {
      pushToast('warning', 'Tindakan ini belum memiliki halaman tujuan yang tersedia.');
      return;
    }

    onActionNavigate?.(actionType, target.path);

    if (location.pathname === target.path) {
      // Already on target page: smoothly scroll & focus the relevant section instead of a no-op!
      let scrolled = false;
      for (const secId of target.sectionIds) {
        const el = document.getElementById(secId);
        if (el) {
          el.scrollIntoView({ behavior: 'smooth', block: 'start' });
          if (el instanceof HTMLElement) {
            el.setAttribute('tabindex', '-1');
            el.focus({ preventScroll: true });
          }
          scrolled = true;
          break;
        }
      }
      if (!scrolled) {
        window.scrollTo({ top: 0, behavior: 'smooth' });
      }
      pushToast('info', target.samePageNotice);
      return;
    }

    // Preserve product/alert context when routing to Decision Simulator
    if (target.path === '/app/simulasi') {
      const params = new URLSearchParams();
      const productId = contextQuery?.productId ?? requestPayload?.context.products?.[0]?.id;
      const alertId = contextQuery?.alertId;
      if (productId) params.set('productId', productId);
      if (alertId) params.set('alertId', alertId);
      const qs = params.toString();
      navigate(qs ? `${target.path}?${qs}` : target.path);
      return;
    }

    navigate(target.path);
  };

  if (loading) {
    return <AiLoadingProgress onCancel={onCancel} />;
  }

  if (error) {
    return (
      <InlineAlert
        tone="warning"
        title="Analisis AI tidak dapat dimuat"
        action={
          onRetry ? (
            <Button size="sm" variant="secondary" onClick={onRetry} data-testid="ai-retry-btn">
              Coba Lagi
            </Button>
          ) : undefined
        }
      >
        {error}
      </InlineAlert>
    );
  }

  if (!result) return null;

  const metricById = new Map(
    (requestPayload?.context.metrics ?? []).map((m) => [m.id, m])
  );
  const prio = result.priority ? PRIORITY_BADGE[result.priority] : null;
  const resultKey = `${result.generatedAt ?? ''}|${result.summary.slice(0, 40)}`;
  const hasCollapsibleBody =
    result.findings.length > 0 ||
    result.actions.length > 0 ||
    result.assumptions.length > 0 ||
    result.limitations.length > 0 ||
    Boolean(onSelectSuggestedQuestion && result.suggestedQuestions && result.suggestedQuestions.length > 0);
  const detailsOpen = !collapsibleDetails || expandedResultKey === resultKey;
  const detailSummaryParts: string[] = [];
  if (result.findings.length > 0) detailSummaryParts.push(`${result.findings.length} hasil analisis`);
  if (result.actions.length > 0) detailSummaryParts.push(`${result.actions.length} rekomendasi tindakan`);

  return (
    <div
      className="space-y-4 rounded-[20px] border border-[var(--border)] bg-[var(--surface)] p-4 shadow-[var(--shadow-sm)] sm:p-5"
      data-testid="ai-result-card"
    >
      <div className="flex flex-wrap items-center justify-between gap-2 border-b border-[var(--border-subtle)] pb-3">
        <div className="flex flex-wrap items-center gap-2">
          {result.mode === 'ai_live' ? (
            <Sparkles className="h-4 w-4 text-[var(--primary-text)]" aria-hidden="true" />
          ) : (
            <Bot className="h-4 w-4 text-[var(--warning-text)]" aria-hidden="true" />
          )}
          <span className="text-sm font-semibold text-[var(--foreground)]">
            {result.mode === 'ai_live' ? 'Analisis MarginGuard AI' : 'Analisis Otomatis Sederhana'}
          </span>
          {prio && <StatusBadge tone={prio.tone}>{prio.label}</StatusBadge>}
        </div>
        <div className="flex flex-wrap items-center gap-1.5">
          {result.mode === 'ai_live' ? (
            <StatusBadge tone="accent" className="max-w-full" data-testid="ai-mode-badge">
              Analisis MarginGuard AI
              {result.cacheHit
                ? ' • Cepat'
                : result.latencyMs
                  ? ` • ${(result.latencyMs / 1000).toFixed(1)} dtk`
                  : ''}
            </StatusBadge>
          ) : (
            <StatusBadge tone="warning" data-testid="ai-mode-badge">
              Analisis Otomatis Sederhana
            </StatusBadge>
          )}
        </div>
      </div>

      {result.mode === 'rule_fallback' && result.fallbackReason && (
        <p className="rounded-[12px] border border-[var(--warning-border)] bg-[var(--warning-bg)] px-3.5 py-2.5 text-xs leading-relaxed text-[var(--warning-text)]">
          {result.fallbackReason}
          {result.retryAfterSec
            ? ` Anda baru dapat mencoba kembali dalam sekitar ${result.retryAfterSec} detik.`
            : ''}
        </p>
      )}

      <p className="break-words text-sm leading-relaxed text-[var(--foreground)]">{result.summary}</p>

      {collapsibleDetails && hasCollapsibleBody && (
        <div className="flex flex-wrap items-center justify-between gap-2 border-t border-[var(--border-subtle)] pt-3">
          <p className="text-xs text-[var(--foreground-muted)]">
            {detailSummaryParts.length > 0
              ? `${detailSummaryParts.join(' • ')} • Asumsi & keterbatasan`
              : 'Lihat rincian asumsi & keterbatasan analisis'}
          </p>
          <Button
            size="sm"
            variant="secondary"
            data-testid="ai-toggle-detail-btn"
            aria-expanded={detailsOpen}
            onClick={() =>
              setExpandedResultKey((prev) => (prev === resultKey ? null : resultKey))
            }
          >
            {detailsOpen ? (
              <>
                <ChevronUp className="h-3.5 w-3.5" aria-hidden="true" />
                Tutup Detail Analisis
              </>
            ) : (
              <>
                <ChevronDown className="h-3.5 w-3.5" aria-hidden="true" />
                Detail Analisis
              </>
            )}
          </Button>
        </div>
      )}

      {detailsOpen && (
        <div className="space-y-4" data-testid="ai-result-details">
          {result.findings.length > 0 && (
            <div className="space-y-2">
              <h4 className="text-[11px] font-semibold tracking-wider text-[var(--foreground-muted)] uppercase">
                Hasil Analisis
              </h4>
              <ul className="space-y-2">
                {result.findings.map((f, idx) => (
                  <li
                    key={idx}
                    className="rounded-[14px] border border-[var(--border-subtle)] bg-[var(--surface-muted)] p-3.5 text-sm"
                  >
                    {f.title && (
                      <p className="font-semibold text-[var(--foreground)]">{f.title}</p>
                    )}
                    <p className="mt-1 break-words text-xs leading-relaxed text-[var(--foreground-secondary)] sm:text-[13.5px]">
                      {f.reason}
                    </p>
                    {f.metricIds.length > 0 && (
                      <div className="mt-2.5 flex flex-wrap gap-1.5">
                        {f.metricIds.map((mid) => {
                          const metric = metricById.get(mid);
                          const formattedVal =
                            metric && typeof metric.value === 'number'
                              ? metric.unit.toLowerCase().includes('idr')
                                ? formatRp(metric.value)
                                : metric.unit === '%' || metric.unit === 'pp'
                                  ? `${metric.value.toFixed(2).replace('.', ',')}${metric.unit === '%' ? '%' : ' pp'}`
                                  : `${metric.value} ${metric.unit}`
                              : metric?.value ?? 'Belum dapat dihitung';
                          return (
                            <span
                              key={mid}
                              className="rounded-full border border-[var(--border)] bg-[var(--surface)] px-2.5 py-0.5 text-xs font-medium text-[var(--foreground)] tabular-nums"
                            >
                              {metric ? `${metric.label}: ${formattedVal}` : mid}
                            </span>
                          );
                        })}
                      </div>
                    )}
                  </li>
                ))}
              </ul>
            </div>
          )}

          {result.actions.length > 0 && (
            <div className="space-y-2">
              <h4 className="text-[11px] font-semibold tracking-wider text-[var(--foreground-muted)] uppercase">
                Rekomendasi Tindakan
              </h4>
              <div className="grid gap-2.5 sm:grid-cols-2">
                {result.actions.map((act, idx) => {
                  const target = VERIFIED_ACTION_TARGETS[act.type];
                  const isSamePage = target ? location.pathname === target.path : false;
                  const btnLabel = target
                    ? isSamePage
                      ? target.samePageLabel
                      : target.buttonLabel
                    : 'Tindakan belum tersedia';
                  return (
                    <div
                      key={idx}
                      className="flex flex-col justify-between gap-2.5 rounded-[14px] border border-[var(--border)] bg-[var(--surface)] p-3.5"
                    >
                      <div>
                        <div className="flex flex-wrap items-center justify-between gap-1.5">
                          <p className="text-sm font-semibold text-[var(--foreground)]">{act.label}</p>
                          {act.priority && (
                            <StatusBadge tone={PRIORITY_BADGE[act.priority].tone}>
                              {PRIORITY_BADGE[act.priority].label}
                            </StatusBadge>
                          )}
                        </div>
                        <p className="mt-1 text-xs leading-relaxed text-[var(--foreground-muted)]">
                          {act.reason}
                        </p>
                      </div>
                      {target ? (
                        <Button
                          size="sm"
                          variant="secondary"
                          data-testid={`ai-action-btn-${act.type}`}
                          onClick={() => handleVerifiedAction(act.type)}
                        >
                          {btnLabel}
                          <ArrowRight className="h-3.5 w-3.5" aria-hidden="true" />
                        </Button>
                      ) : (
                        <p className="text-[11.5px] text-[var(--foreground-muted)]">
                          Tindakan otomatis tidak tersedia untuk jenis rekomendasi ini.
                        </p>
                      )}
                    </div>
                  );
                })}
              </div>
            </div>
          )}

          {onSelectSuggestedQuestion && result.suggestedQuestions && result.suggestedQuestions.length > 0 && (
            <div className="space-y-2 border-t border-[var(--border-subtle)] pt-3">
              <p className="text-xs font-semibold text-[var(--foreground-muted)]">Pertanyaan Lanjutan</p>
              <div className="flex flex-wrap gap-1.5">
                {result.suggestedQuestions.map((sq, idx) => (
                  <button
                    key={idx}
                    type="button"
                    onClick={() => onSelectSuggestedQuestion(sq)}
                    className="cursor-pointer rounded-full border border-[var(--primary-soft-border)] bg-[var(--primary-soft)] px-3.5 py-1.5 text-left text-xs font-medium text-[var(--primary-text)] transition-colors hover:opacity-90"
                  >
                    {sq}
                  </button>
                ))}
              </div>
            </div>
          )}

          <div className="grid gap-3 border-t border-[var(--border-subtle)] pt-3 text-xs text-[var(--foreground-muted)] sm:grid-cols-2">
            <div>
              <p className="font-semibold text-[var(--foreground-secondary)]">Asumsi</p>
              <ul className="mt-1 list-disc space-y-0.5 pl-4">
                {result.assumptions.map((a, idx) => (
                  <li key={idx}>{a}</li>
                ))}
              </ul>
            </div>
            <div>
              <p className="font-semibold text-[var(--foreground-secondary)]">Keterbatasan</p>
              <ul className="mt-1 list-disc space-y-0.5 pl-4">
                {result.limitations.map((l, idx) => (
                  <li key={idx}>{l}</li>
                ))}
              </ul>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
