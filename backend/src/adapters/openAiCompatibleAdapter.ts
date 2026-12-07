import type { AiAnalyzeRequest, AiAnalyzeResponse } from '../schemas/ai.js';
import type { AiHealthSnapshot, AiHealthState, AiProviderAdapter } from './aiProvider.js';
import { buildAiChatMessages } from '../services/aiPrompts.js';
import { validateAndGroundAiOutput } from '../services/aiFactValidator.js';
import { buildRuleFallbackAnalysis } from '../services/aiFallback.js';

export interface OpenAiCompatibleAdapterOptions {
  baseUrl: string;
  apiKey: string;
  model: string;
  enabled: boolean;
  timeoutMs: number;
  configError?: string | null;
  fetchFn?: typeof fetch;
}

interface OpenAiChatResponse {
  model?: string;
  choices?: Array<{
    finish_reason?: string | null;
    message?: {
      content?: string | null;
      reasoning_content?: string | null;
    };
  }>;
  usage?: {
    prompt_tokens?: number;
    completion_tokens?: number;
    total_tokens?: number;
  };
}

class ProviderHttpError extends Error {
  constructor(
    message: string,
    public readonly code: string,
    public readonly httpStatus: number | null,
    public readonly retryAfterSec?: number
  ) {
    super(message);
    this.name = 'ProviderHttpError';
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

export class OpenAiCompatibleAdapter implements AiProviderAdapter {
  private readonly baseUrl: string;
  private readonly apiKey: string;
  private readonly model: string;
  private readonly enabled: boolean;
  private readonly timeoutMs: number;
  private readonly configError: string | null;
  private readonly fetchFn: typeof fetch;

  private status: AiHealthState;
  private providerReachable: boolean | null = null;
  private lastVerifiedAt: string | null = null;
  private lastLatencyMs: number | null = null;
  private lastErrorCode: string | null = null;

  constructor(options: OpenAiCompatibleAdapterOptions) {
    this.baseUrl = options.baseUrl.trim().replace(/\/+$/, '');
    this.apiKey = options.apiKey.trim();
    this.model = options.model.trim();
    this.enabled = options.enabled;
    this.timeoutMs = options.timeoutMs;
    this.configError = options.configError ?? null;
    this.fetchFn = options.fetchFn ?? fetch;

    if (this.configError) {
      this.status = 'missing_config';
      this.lastErrorCode = 'INVALID_AI_CONFIG';
    } else if (!this.enabled) {
      this.status = 'disabled';
    } else if (!this.baseUrl || !this.apiKey || !this.model) {
      this.status = 'missing_config';
    } else {
      this.status = 'configured_unverified';
    }
  }

  isConfigured(): boolean {
    return (
      !this.configError &&
      this.enabled &&
      this.baseUrl.length > 0 &&
      this.apiKey.length > 0 &&
      this.model.length > 0
    );
  }

  getHealthStatus(): AiHealthSnapshot {
    let message: string;
    if (this.configError) {
      message =
        'Asisten AI sedang tidak tersedia. Anda masih dapat menggunakan analisis otomatis MarginGuard.';
    } else if (!this.enabled) {
      message =
        'Asisten AI sedang tidak aktif. Anda masih dapat menggunakan analisis otomatis MarginGuard.';
    } else if (!this.isConfigured()) {
      message =
        'Asisten AI belum siap digunakan. Anda masih dapat menggunakan analisis otomatis MarginGuard.';
    } else if (this.status === 'available') {
      message = 'Asisten AI MarginGuard aktif dan siap membantu analisis usaha Anda.';
    } else if (this.status === 'provider_unavailable' || this.status === 'fallback_active') {
      message =
        'Asisten AI sedang tidak tersedia. Anda masih dapat menggunakan analisis otomatis MarginGuard.';
    } else {
      message = 'Asisten AI MarginGuard siap digunakan.';
    }

    return {
      enabled: this.enabled,
      configured: this.isConfigured(),
      providerMode: 'openai-compatible',
      providerLabel: 'OpenAI-Compatible Gateway',
      model: this.isConfigured() ? this.model : null,
      status: this.status,
      providerReachable: this.providerReachable,
      lastVerifiedAt: this.lastVerifiedAt,
      lastLatencyMs: this.lastLatencyMs,
      lastErrorCode: this.lastErrorCode,
      message,
    };
  }

  private async callChatCompletion(
    req: AiAnalyzeRequest,
    repairHint?: string
  ): Promise<{ content: string; reportedModel: string; usage?: OpenAiChatResponse['usage']; latencyMs: number }> {
    const endpoint = `${this.baseUrl}/chat/completions`;
    const messages = buildAiChatMessages(req);
    if (repairHint) {
      messages.push({
        role: 'user',
        content: `Perbaiki keluaran sebelumnya: ${repairHint} Kembalikan HANYA 1 objek JSON valid sesuai skema dengan metricIds persis dari context.metrics dan tanpa mengarang angka baru.`,
      });
    }

    const controller = new AbortController();
    const timer = setTimeout(() => controller.abort(), this.timeoutMs);
    const startMs = Date.now();

    try {
      const response = await this.fetchFn(endpoint, {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          Accept: 'application/json',
          Authorization: `Bearer ${this.apiKey}`,
        },
        body: JSON.stringify({
          model: this.model,
          temperature: 0.2,
          // 2048 accommodates internal reasoning_tokens + complete structured JSON output
          max_tokens: 2048,
          messages,
        }),
        signal: controller.signal,
      });

      const latencyMs = Date.now() - startMs;

      if (response.status === 401 || response.status === 403) {
        throw new ProviderHttpError(
          'Autentikasi ke layanan AI gagal (kredensial tidak valid atau ditolak).',
          `PROVIDER_HTTP_${response.status}`,
          response.status
        );
      }

      if (response.status === 404) {
        throw new ProviderHttpError(
          'Endpoint atau model AI yang dikonfigurasi tidak ditemukan (HTTP 404).',
          'PROVIDER_HTTP_404',
          404
        );
      }

      if (response.status === 429) {
        const retryAfterSec = parseRetryAfterSeconds(response.headers.get('retry-after'));
        throw new ProviderHttpError(
          retryAfterSec
            ? `Batas permintaan layanan AI tercapai (HTTP 429). Coba lagi dalam ~${retryAfterSec} detik.`
            : 'Batas permintaan layanan AI sementara tercapai (HTTP 429).',
          'PROVIDER_HTTP_429',
          429,
          retryAfterSec
        );
      }

      if (!response.ok) {
        throw new ProviderHttpError(
          `Layanan AI mengalami gangguan sementara (HTTP ${response.status}).`,
          `PROVIDER_HTTP_${response.status}`,
          response.status
        );
      }

      const rawBody = await response.text();
      let parsedBody: OpenAiChatResponse;
      try {
        parsedBody = JSON.parse(rawBody) as OpenAiChatResponse;
      } catch {
        throw new ProviderHttpError(
          'Respons dari layanan AI bukan JSON HTTP yang valid.',
          'PROVIDER_MALFORMED_HTTP_BODY',
          502
        );
      }

      const choice = parsedBody.choices?.[0];
      const content = choice?.message?.content;
      if (!content || typeof content !== 'string' || content.trim().length === 0) {
        throw new ProviderHttpError(
          'Layanan AI mengembalikan konten kosong.',
          'PROVIDER_EMPTY_CONTENT',
          502
        );
      }

      return {
        content,
        reportedModel: parsedBody.model?.trim() || this.model,
        usage: parsedBody.usage,
        latencyMs,
      };
    } catch (err) {
      if (err instanceof ProviderHttpError) {
        throw err;
      }
      if (err instanceof Error && err.name === 'AbortError') {
        throw new ProviderHttpError(
          `Permintaan ke layanan AI melebihi batas waktu (${Math.round(this.timeoutMs / 1000)} detik).`,
          'PROVIDER_TIMEOUT',
          504
        );
      }
      throw new ProviderHttpError(
        'Gagal terhubung ke gateway AI eksternal.',
        'PROVIDER_NETWORK_ERROR',
        503
      );
    } finally {
      clearTimeout(timer);
    }
  }

  async analyze(req: AiAnalyzeRequest): Promise<AiAnalyzeResponse> {
    if (this.configError) {
      return buildRuleFallbackAnalysis(req, this.configError);
    }
    if (!this.enabled) {
      return buildRuleFallbackAnalysis(req, 'Layanan AI dinonaktifkan pada konfigurasi server.');
    }
    if (!this.isConfigured()) {
      return buildRuleFallbackAnalysis(
        req,
        'Konfigurasi API key / base URL / model AI belum lengkap pada server.'
      );
    }

    let lastRepairHint: string | undefined;

    // At most 2 attempts: initial call + 1 bounded repair retry ONLY for invalid JSON/schema/grounding.
    // Never retries 401, 403, 404, 429, timeout, or 5xx to protect rate limits & latency!
    for (let attempt = 1; attempt <= 2; attempt++) {
      try {
        const res = await this.callChatCompletion(req, lastRepairHint);
        const validation = validateAndGroundAiOutput(res.content, req);

        if (!validation.ok) {
          if (attempt === 1) {
            lastRepairHint = validation.reason;
            continue;
          }
          this.status = 'fallback_active';
          this.providerReachable = true;
          this.lastLatencyMs = res.latencyMs;
          this.lastErrorCode = validation.code;
          return buildRuleFallbackAnalysis(req, validation.reason);
        }

        const nowIso = new Date().toISOString();
        this.status = 'available';
        this.providerReachable = true;
        this.lastVerifiedAt = nowIso;
        this.lastLatencyMs = res.latencyMs;
        this.lastErrorCode = null;

        return {
          mode: 'ai_live',
          provider: 'openai-compatible',
          model: res.reportedModel,
          latencyMs: res.latencyMs,
          usage: res.usage
            ? {
                promptTokens: res.usage.prompt_tokens,
                completionTokens: res.usage.completion_tokens,
                totalTokens: res.usage.total_tokens,
              }
            : undefined,
          ...validation.data,
          generatedAt: nowIso,
        };
      } catch (err) {
        const httpErr =
          err instanceof ProviderHttpError
            ? err
            : new ProviderHttpError('Layanan AI tidak tersedia.', 'PROVIDER_ERROR', 503);

        this.lastErrorCode = httpErr.code;
        this.providerReachable = httpErr.httpStatus === 429 ? true : false;
        this.status =
          httpErr.code === 'PROVIDER_HTTP_429' ? 'fallback_active' : 'provider_unavailable';

        return buildRuleFallbackAnalysis(req, httpErr.message, httpErr.retryAfterSec);
      }
    }

    return buildRuleFallbackAnalysis(req, 'Layanan AI tidak tersedia.');
  }
}
