import type { AiAnalyzeRequest, AiAnalyzeResponse } from '../schemas/ai.js';
import type { AiHealthSnapshot, AiHealthState, AiProviderAdapter } from './aiProvider.js';
import type { AiProviderMode } from '../config/env.js';
import { MARGINGUARD_AI_SYSTEM_PROMPT } from '../services/aiPrompts.js';
import { validateAndGroundAiOutput } from '../services/aiFactValidator.js';
import { buildRuleFallbackAnalysis } from '../services/aiFallback.js';

export interface GeminiAdapterOptions {
  apiKey: string;
  model: string;
  enabled: boolean;
  providerMode?: AiProviderMode;
  timeoutMs: number;
  fetchFn?: typeof fetch;
}

/**
 * Legacy / pluggable Gemini & explicit Placeholder adapter implementing AiProviderAdapter.
 */
export class GeminiAdapter implements AiProviderAdapter {
  private readonly apiKey: string;
  private readonly model: string;
  private readonly enabled: boolean;
  private readonly providerMode: AiProviderMode;
  private readonly timeoutMs: number;
  private readonly fetchFn: typeof fetch;

  private lastVerifiedAt: string | null = null;
  private lastLatencyMs: number | null = null;
  private lastStatus: AiHealthState;
  private lastErrorCode: string | null = null;

  constructor(options: GeminiAdapterOptions) {
    this.apiKey = options.apiKey.trim();
    this.model = options.model.trim();
    this.providerMode = options.providerMode ?? 'placeholder';
    this.enabled = this.providerMode === 'placeholder' ? false : options.enabled;
    this.timeoutMs = options.timeoutMs;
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
        providerLabel: 'Rule-Based Placeholder',
        model: null,
        status: 'deferred_placeholder',
        providerReachable: null,
        lastVerifiedAt: null,
        lastLatencyMs: null,
        lastErrorCode: null,
        message: 'Mode placeholder aktif — aplikasi menggunakan analisis berbasis aturan deterministik.',
      };
    }

    return {
      enabled: this.enabled,
      configured: this.isConfigured(),
      providerMode: this.providerMode,
      providerLabel: 'Google Gemini API',
      model: this.isConfigured() ? this.model : null,
      status: this.lastStatus,
      providerReachable: this.lastStatus === 'available' ? true : null,
      lastVerifiedAt: this.lastVerifiedAt,
      lastLatencyMs: this.lastLatencyMs,
      lastErrorCode: this.lastErrorCode,
      message: this.isConfigured()
        ? `Provider Gemini terkonfigurasi (${this.lastStatus}).`
        : 'AI tidak aktif; menggunakan analisis berbasis aturan deterministik.',
    };
  }

  private async callGeminiOnce(req: AiAnalyzeRequest): Promise<{ text: string; latencyMs: number }> {
    const endpoint = `https://generativelanguage.googleapis.com/v1beta/models/${encodeURIComponent(this.model)}:generateContent`;
    const controller = new AbortController();
    const timer = setTimeout(() => controller.abort(), this.timeoutMs);
    const startMs = Date.now();

    const untrustedPayload = JSON.stringify({
      kind: req.kind,
      userQuestion: req.question ?? '',
      trustedEngineContext: req.context,
    });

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
          contents: [
            {
              role: 'user',
              parts: [
                {
                  text: `Analyze ONLY the following JSON data:\n${untrustedPayload}`,
                },
              ],
            },
          ],
          generationConfig: {
            temperature: 0.2,
            maxOutputTokens: 1024,
            responseMimeType: 'application/json',
          },
        }),
        signal: controller.signal,
      });

      const latencyMs = Date.now() - startMs;

      if (response.status === 429) {
        const err = new Error('GEMINI_RATE_LIMIT');
        (err as Error & { code?: string }).code = 'GEMINI_429';
        throw err;
      }

      if (!response.ok) {
        const err = new Error(`GEMINI_HTTP_${response.status}`);
        (err as Error & { code?: string }).code = `GEMINI_HTTP_${response.status}`;
        throw err;
      }

      const body = (await response.json()) as {
        candidates?: Array<{ content?: { parts?: Array<{ text?: string }> } }>;
      };
      const text = body.candidates?.[0]?.content?.parts?.[0]?.text;
      if (!text || typeof text !== 'string') {
        const err = new Error('GEMINI_EMPTY_RESPONSE');
        (err as Error & { code?: string }).code = 'GEMINI_EMPTY';
        throw err;
      }
      return { text, latencyMs };
    } catch (err) {
      if (err instanceof Error && err.name === 'AbortError') {
        const timeoutErr = new Error('GEMINI_TIMEOUT');
        (timeoutErr as Error & { code?: string }).code = 'GEMINI_TIMEOUT';
        throw timeoutErr;
      }
      throw err;
    } finally {
      clearTimeout(timer);
    }
  }

  async analyze(req: AiAnalyzeRequest): Promise<AiAnalyzeResponse> {
    if (this.providerMode === 'placeholder') {
      return buildRuleFallbackAnalysis(
        req,
        'Mode AI placeholder aktif — menampilkan analisis berbasis aturan deterministik.'
      );
    }

    if (!this.enabled) {
      return buildRuleFallbackAnalysis(req, 'Layanan AI dinonaktifkan pada konfigurasi server.');
    }
    if (!this.apiKey) {
      return buildRuleFallbackAnalysis(req, 'API key AI belum dikonfigurasi pada server.');
    }

    for (let attempt = 1; attempt <= 2; attempt++) {
      try {
        const { text, latencyMs } = await this.callGeminiOnce(req);
        const validation = validateAndGroundAiOutput(text, req);
        if (!validation.ok) {
          if (attempt === 1) continue;
          this.lastStatus = 'fallback_active';
          this.lastErrorCode = validation.code;
          return buildRuleFallbackAnalysis(req, validation.reason);
        }

        const nowIso = new Date().toISOString();
        this.lastStatus = 'available';
        this.lastVerifiedAt = nowIso;
        this.lastLatencyMs = latencyMs;
        this.lastErrorCode = null;

        return {
          mode: 'ai_live',
          provider: 'gemini',
          model: this.model,
          latencyMs,
          ...validation.data,
          generatedAt: nowIso,
        };
      } catch (err) {
        const code = (err as Error & { code?: string }).code ?? 'AI_PROVIDER_ERROR';
        this.lastStatus = 'provider_unavailable';
        this.lastErrorCode = code;
        if (code === 'GEMINI_429') {
          return buildRuleFallbackAnalysis(req, 'Kuota permintaan AI sementara tercapai (HTTP 429).');
        }
        if (code === 'GEMINI_TIMEOUT') {
          return buildRuleFallbackAnalysis(req, 'Permintaan ke penyedia AI melebihi batas waktu.');
        }
        return buildRuleFallbackAnalysis(req, `Layanan AI tidak dapat dihubungi (${code}).`);
      }
    }

    return buildRuleFallbackAnalysis(req, 'Layanan AI tidak tersedia.');
  }
}
