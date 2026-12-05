import { useEffect, useState } from 'react';
import { useNavigate } from 'react-router-dom';
import { Bot, Loader2, Sparkles, X } from 'lucide-react';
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
      className="flex flex-wrap items-center justify-between gap-3 rounded-xl border border-slate-200 bg-slate-50 p-4 text-sm text-slate-700"
      role="status"
      aria-live="polite"
      data-testid="ai-loading-state"
    >
      <div className="flex items-center gap-2.5">
        <Loader2 className="h-4 w-4 animate-spin text-emerald-700 shrink-0" aria-hidden="true" />
        <div>
          <p className="font-medium text-slate-800">{stageLabel}</p>
          <p className="text-xs text-slate-500 tabular-nums">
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
      className="space-y-4 rounded-xl border border-slate-200 bg-white p-4"
      data-testid="ai-result-card"
    >
      <div className="flex flex-wrap items-center justify-between gap-2 border-b border-slate-100 pb-3">
        <div className="flex flex-wrap items-center gap-2">
          {result.mode === 'ai_live' ? (
            <Sparkles className="h-4 w-4 text-emerald-700" aria-hidden="true" />
          ) : (
            <Bot className="h-4 w-4 text-amber-700" aria-hidden="true" />
          )}
          <span className="text-sm font-semibold text-slate-900">
            {result.mode === 'ai_live' ? 'Analisis MarginGuard AI' : 'Analisis Otomatis Sederhana'}
          </span>
          {prio && <StatusBadge tone={prio.tone}>{prio.label}</StatusBadge>}
        </div>
        <div className="flex flex-wrap items-center gap-1.5">
          {result.mode === 'ai_live' ? (
            <StatusBadge tone="success" className="max-w-full" data-testid="ai-mode-badge">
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
        <p className="rounded-lg bg-amber-50 px-3 py-2 text-xs text-amber-900">
          {result.fallbackReason}
          {result.retryAfterSec
            ? ` Anda dapat mencoba kembali dalam sekitar ${result.retryAfterSec} detik.`
            : ''}
        </p>
      )}

      <p className="break-words text-sm leading-relaxed text-slate-800">{result.summary}</p>

      {result.findings.length > 0 && (
        <div className="space-y-2">
          <h4 className="text-xs font-semibold uppercase tracking-wide text-slate-500">
            Temuan & Bukti Angka Mesin
          </h4>
          <ul className="space-y-2">
            {result.findings.map((f, idx) => (
              <li key={idx} className="rounded-lg bg-slate-50 p-3 text-sm text-slate-800">
                {f.title && <p className="font-semibold text-slate-900">{f.title}</p>}
                <p className="mt-0.5 break-words text-xs leading-relaxed text-slate-700 sm:text-sm">
                  {f.reason}
                </p>
                <div className="mt-2 flex flex-wrap gap-1.5">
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
                        className="rounded bg-white px-2 py-0.5 text-xs font-medium text-slate-700 ring-1 ring-slate-200 tabular-nums"
                      >
                        {metric ? `${metric.label}: ${formattedVal}` : mid}
                      </span>
                    );
                  })}
                </div>
              </li>
            ))}
          </ul>
        </div>
      )}

      {result.actions.length > 0 && (
        <div className="space-y-2">
          <h4 className="text-xs font-semibold uppercase tracking-wide text-slate-500">
            Rekomendasi Tindakan
          </h4>
          <div className="grid gap-2 sm:grid-cols-2">
            {result.actions.map((act, idx) => (
              <div
                key={idx}
                className="flex flex-col justify-between gap-2 rounded-lg border border-slate-200 p-3"
              >
                <div>
                  <div className="flex flex-wrap items-center justify-between gap-1">
                    <p className="text-sm font-semibold text-slate-900">{act.label}</p>
                    {act.priority && (
                      <StatusBadge tone={PRIORITY_BADGE[act.priority].tone}>
                        {PRIORITY_BADGE[act.priority].label}
                      </StatusBadge>
                    )}
                  </div>
                  <p className="mt-1 text-xs text-slate-600">{act.reason}</p>
                </div>
                <Button
                  size="sm"
                  variant="secondary"
                  onClick={() => navigate(ACTION_ROUTES[act.type] ?? '/app')}
                >
                  Buka Halaman Terkait
                </Button>
              </div>
            ))}
          </div>
        </div>
      )}

      {onSelectSuggestedQuestion && result.suggestedQuestions && result.suggestedQuestions.length > 0 && (
        <div className="space-y-1.5 border-t border-slate-100 pt-3">
          <p className="text-xs font-semibold text-slate-600">Pertanyaan Lanjutan</p>
          <div className="flex flex-wrap gap-1.5">
            {result.suggestedQuestions.map((sq, idx) => (
              <button
                key={idx}
                type="button"
                onClick={() => onSelectSuggestedQuestion(sq)}
                className="cursor-pointer rounded-full border border-emerald-200 bg-emerald-50 px-3 py-1 text-left text-xs font-medium text-emerald-800 hover:bg-emerald-100"
              >
                {sq}
              </button>
            ))}
          </div>
        </div>
      )}

      <div className="grid gap-3 border-t border-slate-100 pt-3 text-xs text-slate-600 sm:grid-cols-2">
        <div>
          <p className="font-semibold text-slate-700">Asumsi</p>
          <ul className="mt-1 list-disc space-y-0.5 pl-4">
            {result.assumptions.map((a, idx) => (
              <li key={idx}>{a}</li>
            ))}
          </ul>
        </div>
        <div>
          <p className="font-semibold text-slate-700">Keterbatasan</p>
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
