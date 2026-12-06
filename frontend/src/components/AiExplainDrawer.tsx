import { useEffect, useState } from 'react';
import { useNavigate } from 'react-router-dom';
import { ArrowRight, Bot, Loader2, Sparkles, X } from 'lucide-react';
import type { AiAnalyzeRequestPayload, AiAnalyzeResponseDto } from '../services/apiClient';
import { Button, InlineAlert, StatusBadge } from './ui';
import { formatRp } from '../lib/format';

const ACTION_ROUTES: Record<string, string> = {
  open_risk: '/app/risiko',
  open_ingredients: '/app/bahan',
  open_finances: '/app/keuangan',
  open_scenario: '/app/simulasi',
  ask_for_data: '/app/bahan',
};

const PRIORITY_BADGE: Record<'high' | 'medium' | 'low', { tone: 'danger' | 'warning' | 'neutral'; label: string }> = {
  high: { tone: 'danger', label: 'Prioritas Tinggi' },
  medium: { tone: 'warning', label: 'Prioritas Sedang' },
  low: { tone: 'neutral', label: 'Prioritas Rendah' },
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
      className="flex flex-wrap items-center justify-between gap-3 rounded-[12px] border border-[var(--border)] bg-[var(--surface-muted)] p-4 text-sm text-[var(--foreground)]"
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
}: {
  result: AiAnalyzeResponseDto | null;
  requestPayload: AiAnalyzeRequestPayload | null;
  loading: boolean;
  error: string | null;
  onRetry?: () => void;
  onCancel?: () => void;
  onSelectSuggestedQuestion?: (question: string) => void;
}) {
  const navigate = useNavigate();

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

  return (
    <div
      className="space-y-4 rounded-[12px] border border-[var(--border)] bg-[var(--surface)] p-4 sm:p-5"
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
        <p className="rounded-[8px] border border-[var(--warning-border)] bg-[var(--warning-bg)] px-3 py-2 text-xs leading-relaxed text-[var(--warning-text)]">
          {result.fallbackReason}
          {result.retryAfterSec
            ? ` Anda dapat mencoba kembali dalam sekitar ${result.retryAfterSec} detik.`
            : ''}
        </p>
      )}

      <p className="break-words text-sm leading-relaxed text-[var(--foreground)]">{result.summary}</p>

      {result.findings.length > 0 && (
        <div className="space-y-2">
          <h4 className="text-[11px] font-semibold tracking-wider text-[var(--foreground-muted)] uppercase">
            Temuan &amp; Bukti Angka Mesin
          </h4>
          <ul className="space-y-2">
            {result.findings.map((f, idx) => (
              <li
                key={idx}
                className="rounded-[10px] border border-[var(--border-subtle)] bg-[var(--surface-muted)] p-3 text-sm"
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
                          : metric?.value ?? 'N/A';
                      return (
                        <span
                          key={mid}
                          className="rounded-[6px] border border-[var(--border)] bg-[var(--surface)] px-2 py-0.5 text-xs font-medium text-[var(--foreground)] tabular-nums"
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
            {result.actions.map((act, idx) => (
              <div
                key={idx}
                className="flex flex-col justify-between gap-2.5 rounded-[10px] border border-[var(--border)] bg-[var(--surface)] p-3.5"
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
                <Button
                  size="sm"
                  variant="secondary"
                  onClick={() => navigate(ACTION_ROUTES[act.type] ?? '/app')}
                >
                  Buka Halaman Terkait
                  <ArrowRight className="h-3.5 w-3.5" aria-hidden="true" />
                </Button>
              </div>
            ))}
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
                className="cursor-pointer rounded-[8px] border border-[var(--primary-soft-border)] bg-[var(--primary-soft)] px-3 py-1.5 text-left text-xs font-medium text-[var(--primary-text)] transition-colors hover:opacity-90"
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
  );
}
