import type { AiAnalyzeRequest, AiAnalyzeResponse } from '../schemas/ai.js';
import type { AiHealthSnapshot, AiHealthState, AiProviderAdapter } from './aiProvider.js';
import type { AiProviderMode } from '../config/env.js';
import {
  buildGeminiContents,
  MARGINGUARD_AI_SYSTEM_PROMPT,
} from '../services/aiPrompts.js';
import { validateAndGroundAiOutput } from '../services/aiFactValidator.js';
import { buildRuleFallbackAnalysis } from '../services/aiFallback.js';
import type { AiQuotaLimiter } from '../services/aiCache.js';

export interface GeminiAdapterOptions {
  apiKey: string;
  model: string;
  enabled: boolean;
  providerMode?: AiProviderMode;
  timeoutMs: number;
  quotaLimiter?: AiQuotaLimiter;
  fetchFn?: typeof fetch;
}

interface GeminiGenerateContentResponse {
  candidates?: Array<{
    content?: { parts?: Array<{ text?: string }> };
    finishReason?: string;
  }>;
  usageMetadata?: {
    promptTokenCount?: number;
    candidatesTokenCount?: number;
    totalTokenCount?: number;
  };
}

class GeminiProviderError extends Error {
  constructor(
    message: string,
    public readonly code: string,
    public readonly httpStatus: number | null,
    public readonly retryAfterSec?: number,
    public readonly dailyQuotaExhausted = false
  ) {
    super(message);
    this.name = 'GeminiProviderError';
  }
}

function parseRetryAfterSeconds(headerVal: string | null): number | undefined {
  if (!headerVal) return undefined;
  const sec = Number(headerVal);
  if (Number.isFinite(sec) && sec > 0) return Math.ceil(sec);
  const dateMs = Date.parse(headerVal);
  if (Number.isFinite(dateMs)) {
    const diffSec = Math.ceil((dateMs - Date.now()) / 1000);
    return diffSec > 0 ? diffSec : undefined;
  }
  return undefined;
}

function maxOutputTokensForKind(kind: AiAnalyzeRequest['kind']): number {
  switch (kind) {
    case 'general_qa':
      return 1024;
    case 'risk_explanation':
      return 1024;
    case 'health_analysis':
      return 1280;
    case 'scenario_comparison':
      return 1280;
  }
}

/**
 * First-class Google Gemini API adapter implementing AiProviderAdapter.
 * - Uses ONLY a single configured GEMINI_API_KEY + GEMINI_MODEL (no multi-key rotation).
 * - Sends compact structured JSON context + bounded multi-turn conversation history.
 * - Counts actual upstream calls against optional configurable AiQuotaLimiter (RPM/RPD).
 * - Respects Retry-After and stops immediately on daily quota exhaustion / 401 / 403 / 404 / 429 / 5xx / timeout.
 * - Allows at most 1 bounded repair retry ONLY for JSON/schema/grounding validation failures.
 */
export class GeminiAdapter implements AiProviderAdapter {
  private readonly apiKey: string;
  private readonly model: string;
  private readonly enabled: boolean;
  private readonly providerMode: AiProviderMode;
  private readonly timeoutMs: number;
  private readonly quotaLimiter?: AiQuotaLimiter;
  private readonly fetchFn: typeof fetch;

  private lastVerifiedAt: string | null = null;
  private lastLatencyMs: number | null = null;
  private lastStatus: AiHealthState;
  private providerReachable: boolean | null = null;
  private lastErrorCode: string | null = null;

  constructor(options: GeminiAdapterOptions) {
    this.apiKey = options.apiKey.trim();
    this.model = options.model.trim();
    this.providerMode = options.providerMode ?? 'placeholder';
    this.enabled = this.providerMode === 'placeholder' ? false : options.enabled;
    this.timeoutMs = options.timeoutMs;
    this.quotaLimiter = options.quotaLimiter;
    this.fetchFn = options.fetchFn ?? fetch;
    this.lastStatus =
      this.providerMode === 'placeholder'
        ? 'deferred_placeholder'
        : this.isConfigured()
          ? 'configured_unverified'
          : !this.enabled
            ? 'disabled'
            : 'missing_config';
  }

  isConfigured(): boolean {
    return (
      this.providerMode !== 'placeholder' &&
      this.enabled &&
      this.apiKey.length > 0 &&
      this.model.length > 0
    );
  }

  getHealthStatus(): AiHealthSnapshot {
    if (this.providerMode === 'placeholder') {
      return {
        enabled: false,
        configured: false,
        providerMode: 'placeholder',
        providerLabel: 'Analisis Otomatis Sederhana',
        model: null,
        status: 'deferred_placeholder',
        providerReachable: null,
        lastVerifiedAt: null,
        lastLatencyMs: null,
        lastErrorCode: null,
        message: 'Layanan AI belum diaktifkan. Aplikasi menggunakan analisis otomatis sederhana.',
      };
    }

    let message: string;
    if (!this.enabled) {
      message =
        'Asisten AI sedang tidak aktif. Anda masih dapat menggunakan analisis otomatis MarginGuard.';
    } else if (!this.isConfigured()) {
      message =
        'Asisten AI belum siap digunakan. Anda masih dapat menggunakan analisis otomatis MarginGuard.';
    } else if (this.lastStatus === 'available') {
      message = 'Asisten AI MarginGuard aktif dan siap membantu analisis usaha Anda.';
    } else if (
      this.lastStatus === 'fallback_active' ||
      this.lastStatus === 'provider_unavailable'
    ) {
      message =
        'Asisten AI sedang tidak tersedia. Anda masih dapat menggunakan analisis otomatis MarginGuard.';
    } else {
      message = 'Asisten AI MarginGuard siap digunakan.';
    }

    return {
      enabled: this.enabled,
      configured: this.isConfigured(),
      providerMode: this.providerMode,
      providerLabel: 'Google Gemini API',
      model: this.isConfigured() ? this.model : null,
      status: this.lastStatus,
      providerReachable: this.providerReachable,
      lastVerifiedAt: this.lastVerifiedAt,
      lastLatencyMs: this.lastLatencyMs,
      lastErrorCode: this.lastErrorCode,
      message,
    };
  }

  private async callGeminiOnce(
    req: AiAnalyzeRequest,
    repairHint?: string
  ): Promise<{
    text: string;
    latencyMs: number;
    usage?: { promptTokens?: number; completionTokens?: number; totalTokens?: number };
  }> {
    const endpoint = `https://generativelanguage.googleapis.com/v1beta/models/${encodeURIComponent(this.model)}:generateContent`;
    const controller = new AbortController();
    const timer = setTimeout(() => controller.abort(), this.timeoutMs);
    const startMs = Date.now();

    // Count actual upstream HTTP attempt before dispatching request
    this.quotaLimiter?.recordUpstreamAttempt();

    try {
      const response = await this.fetchFn(endpoint, {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          'x-goog-api-key': this.apiKey,
        },
        body: JSON.stringify({
          systemInstruction: {
            parts: [{ text: MARGINGUARD_AI_SYSTEM_PROMPT }],
          },
          contents: buildGeminiContents(req, repairHint),
          generationConfig: {
            temperature: 0.2,
            maxOutputTokens: maxOutputTokensForKind(req.kind),
            responseMimeType: 'application/json',
          },
        }),
        signal: controller.signal,
      });

      const latencyMs = Date.now() - startMs;

      if (response.status === 401 || response.status === 403) {
        throw new GeminiProviderError(
          'Asisten AI sedang tidak tersedia. Anda masih dapat menggunakan analisis otomatis MarginGuard.',
          `GEMINI_HTTP_${response.status}`,
          response.status
        );
      }

      if (response.status === 404) {
        throw new GeminiProviderError(
          'Asisten AI sedang tidak tersedia. Anda masih dapat menggunakan analisis otomatis MarginGuard.',
          'GEMINI_HTTP_404',
          404
        );
      }

      if (response.status === 429) {
        const retryAfterSec =
          parseRetryAfterSeconds(response.headers.get('retry-after')) ?? 30;
        let errSnippet = '';
        try {
          errSnippet = (await response.text()).slice(0, 600);
        } catch {
          errSnippet = '';
        }
        const dailyExhausted = /per\s*day|daily|requestsperday|rpd/i.test(errSnippet);
        throw new GeminiProviderError(
          dailyExhausted
            ? 'Asisten AI mencapai batas penggunaan harian layanan. Anda masih dapat menggunakan analisis otomatis MarginGuard.'
            : 'Asisten AI sedang sibuk sementara. Anda masih dapat menggunakan analisis otomatis MarginGuard.',
          dailyExhausted ? 'GEMINI_429_DAILY_QUOTA' : 'GEMINI_429',
          429,
          dailyExhausted ? undefined : retryAfterSec,
          dailyExhausted
        );
      }

      if (response.status === 503) {
        const retryAfterSec =
          parseRetryAfterSeconds(response.headers.get('retry-after')) ?? 30;
        throw new GeminiProviderError(
          'Asisten AI sedang sibuk sementara. Anda masih dapat menggunakan analisis otomatis MarginGuard.',
          'GEMINI_HTTP_503',
          503,
          retryAfterSec
        );
      }

      if (!response.ok) {
        const retryAfterSec =
          response.status >= 500
            ? (parseRetryAfterSeconds(response.headers.get('retry-after')) ?? 30)
            : undefined;
        throw new GeminiProviderError(
          'Asisten AI sedang tidak tersedia. Anda masih dapat menggunakan analisis otomatis MarginGuard.',
          `GEMINI_HTTP_${response.status}`,
          response.status,
          retryAfterSec
        );
      }

      let body: GeminiGenerateContentResponse;
      try {
        body = (await response.json()) as GeminiGenerateContentResponse;
      } catch {
        throw new GeminiProviderError(
          'Asisten AI sedang tidak tersedia. Anda masih dapat menggunakan analisis otomatis MarginGuard.',
          'GEMINI_MALFORMED_HTTP_BODY',
          502,
          15
        );
      }

      const parts = body.candidates?.[0]?.content?.parts ?? [];
      const text = parts
        .map((p) => (typeof p.text === 'string' ? p.text : ''))
        .join('')
        .trim();

      if (!text) {
        throw new GeminiProviderError(
          'Asisten AI sedang tidak tersedia. Anda masih dapat menggunakan analisis otomatis MarginGuard.',
          'GEMINI_EMPTY',
          502,
          15
        );
      }

      const usage = body.usageMetadata
        ? {
            promptTokens: body.usageMetadata.promptTokenCount,
            completionTokens: body.usageMetadata.candidatesTokenCount,
            totalTokens: body.usageMetadata.totalTokenCount,
          }
        : undefined;

      return { text, latencyMs, usage };
    } catch (err) {
      if (err instanceof GeminiProviderError) {
        throw err;
      }
      if (err instanceof Error && err.name === 'AbortError') {
        throw new GeminiProviderError(
          'Asisten AI sedang tidak tersedia karena waktu tunggu habis. Anda masih dapat menggunakan analisis otomatis MarginGuard.',
          'GEMINI_TIMEOUT',
          504,
          20
        );
      }
      throw new GeminiProviderError(
        'Asisten AI sedang tidak tersedia. Anda masih dapat menggunakan analisis otomatis MarginGuard.',
        'GEMINI_NETWORK_ERROR',
        503,
        15
      );
    } finally {
      clearTimeout(timer);
    }
  }

  async analyze(req: AiAnalyzeRequest): Promise<AiAnalyzeResponse> {
    if (this.providerMode === 'placeholder') {
      return {
        ...buildRuleFallbackAnalysis(
          req,
          'Asisten AI sedang tidak tersedia. Anda masih dapat menggunakan analisis otomatis MarginGuard.'
        ),
        upstreamAttempts: 0,
      };
    }

    if (!this.enabled) {
      return {
        ...buildRuleFallbackAnalysis(
          req,
          'Asisten AI sedang tidak tersedia. Anda masih dapat menggunakan analisis otomatis MarginGuard.'
        ),
        upstreamAttempts: 0,
      };
    }

    if (!this.apiKey || !this.model) {
      return {
        ...buildRuleFallbackAnalysis(
          req,
          'Asisten AI sedang tidak tersedia. Anda masih dapat menggunakan analisis otomatis MarginGuard.'
        ),
        upstreamAttempts: 0,
      };
    }

    let upstreamAttempts = 0;
    let lastRepairHint: string | undefined;

    // Max 2 attempts: initial call + at most 1 repair retry ONLY for JSON/schema/grounding mismatch.
    // Never retries 401, 403, 404, 429, 500, 503, timeout, network, or empty content!
    for (let attempt = 1; attempt <= 2; attempt++) {
      if (this.quotaLimiter) {
        const quota = this.quotaLimiter.check();
        if (!quota.allowed) {
          this.lastStatus = 'fallback_active';
          this.lastErrorCode =
            quota.scope === 'rpd' ? 'INTERNAL_RPD_LIMIT' : 'INTERNAL_RPM_LIMIT';
          return {
            ...buildRuleFallbackAnalysis(
              req,
              quota.reason ??
                'Layanan AI sedang mencapai batas penggunaan. Berikut analisis otomatis berdasarkan data usaha Anda.',
              quota.retryAfterSec
            ),
            upstreamAttempts,
          };
        }
      }

      try {
        upstreamAttempts += 1;
        const { text, latencyMs, usage } = await this.callGeminiOnce(req, lastRepairHint);
        const validation = validateAndGroundAiOutput(text, req);

        if (!validation.ok) {
          if (attempt === 1) {
            lastRepairHint = validation.reason;
            continue;
          }
          this.lastStatus = 'fallback_active';
          this.providerReachable = true;
          this.lastLatencyMs = latencyMs;
          this.lastErrorCode = validation.code;
          return {
            ...buildRuleFallbackAnalysis(
              req,
              'Hasil analisis AI belum sesuai data usaha sehingga dialihkan ke analisis otomatis sederhana.'
            ),
            upstreamAttempts,
            latencyMs,
            usage,
          };
        }

        const nowIso = new Date().toISOString();
        this.lastStatus = 'available';
        this.providerReachable = true;
        this.lastVerifiedAt = nowIso;
        this.lastLatencyMs = latencyMs;
        this.lastErrorCode = null;

        return {
          mode: 'ai_live',
          provider: 'gemini',
          model: this.model,
          latencyMs,
          cacheHit: false,
          upstreamAttempts,
          usage,
          ...validation.data,
          generatedAt: nowIso,
        };
      } catch (err) {
        const provErr =
          err instanceof GeminiProviderError
            ? err
            : new GeminiProviderError(
                'Asisten AI sedang tidak tersedia. Anda masih dapat menggunakan analisis otomatis MarginGuard.',
                'GEMINI_ERROR',
                503
              );

        this.lastErrorCode = provErr.code;
        this.providerReachable = provErr.httpStatus === 429 ? true : false;
        this.lastStatus =
          provErr.httpStatus === 429 ? 'fallback_active' : 'provider_unavailable';

        return {
          ...buildRuleFallbackAnalysis(req, provErr.message, provErr.retryAfterSec),
          upstreamAttempts,
        };
      }
    }

    return {
      ...buildRuleFallbackAnalysis(
        req,
        'Asisten AI sedang tidak tersedia. Anda masih dapat menggunakan analisis otomatis MarginGuard.'
      ),
      upstreamAttempts,
    };
  }
}
