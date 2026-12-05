import { describe, expect, it, vi } from 'vitest';
import request from 'supertest';
import { createApp } from '../app.js';
import { loadEnv } from '../config/env.js';
import { OpenAiCompatibleAdapter } from '../adapters/openAiCompatibleAdapter.js';
import { GeminiAdapter } from '../adapters/geminiAdapter.js';
import {
  extractJsonFromModelOutput,
  extractRupiahAmounts,
  validateAndGroundAiOutput,
} from '../services/aiFactValidator.js';
import { buildAiChatMessages, compactTrustedContext } from '../services/aiPrompts.js';
import type { AiAnalyzeRequest } from '../schemas/ai.js';

const SAMPLE_PUTRA_RISK_REQUEST: AiAnalyzeRequest = {
  kind: 'risk_explanation',
  question: 'Kenapa margin Mi Ayam Original menurun?',
  conversationHistory: [],
  context: {
    period: { label: 'Pembaruan aktual 2026-12-05' },
    mode: 'demo',
    businessType: 'Mi Ayam',
    metrics: [
      { id: 'hpp_old', label: 'HPP lama', value: 6500, unit: 'IDR/portion', basis: 'actual' },
      { id: 'hpp_actual', label: 'HPP aktual baru', value: 6700, unit: 'IDR/portion', basis: 'actual' },
      { id: 'delta_profit_portion', label: 'Dampak laba per porsi', value: -200, unit: 'IDR/portion', basis: 'actual' },
      { id: 'delta_profit_day', label: 'Estimasi dampak harian', value: -12000, unit: 'IDR/day', basis: 'actual' },
      { id: 'margin_old_pct', label: 'Margin lama', value: 45.83, unit: '%', basis: 'actual' },
      { id: 'margin_new_pct', label: 'Margin baru', value: 44.17, unit: '%', basis: 'actual' },
    ],
    assumptions: ['Volume penjualan tetap 60 porsi per hari', 'Harga jual tetap Rp12.000'],
    dataWarnings: ['Mode Demo — data simulasi sintetis.'],
  },
};

const VALID_AI_JSON = {
  summary:
    'HPP aktual Mi Ayam naik dari Rp6.500 menjadi Rp6.700 per porsi (+Rp200) sehingga estimasi laba kotor harian turun Rp12.000 dengan asumsi 60 porsi per hari.',
  priority: 'high' as const,
  findings: [
    {
      title: 'Kenaikan HPP Aktual per Porsi',
      severity: 'warning' as const,
      metricIds: ['hpp_old', 'hpp_actual', 'delta_profit_portion'],
      reason: 'Harga beli ayam yang dikonfirmasi menaikkan HPP Rp200 per porsi.',
    },
    {
      title: 'Penurunan Estimasi Laba Harian',
      severity: 'warning' as const,
      metricIds: ['delta_profit_day', 'margin_new_pct'],
      reason: 'Dengan 60 porsi per hari, estimasi penurunan laba kotor mencapai Rp12.000 per hari.',
    },
  ],
  actions: [
    {
      type: 'open_scenario' as const,
      label: 'Uji opsi harga di Scenario Lab',
      reason: 'Bandingkan penyesuaian harga jual dengan risiko turunnya volume.',
      priority: 'high' as const,
    },
  ],
  assumptions: ['Asumsi volume 60 porsi/hari dan harga jual Rp12.000 tetap.'],
  limitations: ['Estimasi tidak menjamin volume penjualan tetap stabil.'],
  suggestedQuestions: ['Kalau harga jual naik Rp1.000, berapa volume minimalnya?'],
};

function openAiOkResponse(content: string, model = 'deepseek-v4.1-flash-1017'): Response {
  return new Response(
    JSON.stringify({
      model,
      choices: [{ finish_reason: 'stop', message: { role: 'assistant', content } }],
      usage: { prompt_tokens: 450, completion_tokens: 180, total_tokens: 630 },
    }),
    { status: 200, headers: { 'Content-Type': 'application/json' } }
  );
}

describe('Environment Configuration Validation (Section 27)', () => {
  it('loads valid OpenAI-compatible config and safely handles disabled, missing key, and invalid config', () => {
    const valid = loadEnv({
      AI_PROVIDER_MODE: 'openai-compatible',
      AI_ENABLED: 'true',
      AI_BASE_URL: 'https://bansos.gratis/v1/',
      AI_API_KEY: 'test-key-xyz',
      AI_MODEL: 'deepseek-v4.1-flash-1017',
      AI_REQUEST_TIMEOUT_MS: '30000',
    });
    expect(valid.AI_CONFIG_ERROR).toBeNull();
    expect(valid.AI_BASE_URL).toBe('https://bansos.gratis/v1');
    expect(valid.AI_ENABLED).toBe(true);
    expect(valid.AI_REQUEST_TIMEOUT_MS).toBe(30000);

    const invalidMode = loadEnv({
      AI_PROVIDER_MODE: 'unsupported-provider',
      AI_ENABLED: 'true',
    });
    expect(invalidMode.AI_CONFIG_ERROR).toBeTruthy();
    expect(invalidMode.AI_ENABLED).toBe(false);

    const invalidTimeout = loadEnv({
      AI_PROVIDER_MODE: 'openai-compatible',
      AI_REQUEST_TIMEOUT_MS: '50', // below 2000ms min
    });
    expect(invalidTimeout.AI_CONFIG_ERROR).toBeTruthy();

    const missingKey = loadEnv({
      AI_PROVIDER_MODE: 'openai-compatible',
      AI_ENABLED: 'true',
      AI_API_KEY: '',
    });
    expect(missingKey.AI_CONFIG_ERROR).toBeNull();
    expect(missingKey.AI_API_KEY).toBe('');
  });
});

describe('Fact Validator & Grounding Engine (Sections 15, 16, 27)', () => {
  it('strips <think> blocks and markdown fences safely and parses Indonesian Rupiah formats', () => {
    const wrapped = '<think>reasoning internal</think>\n```json\n{"a": 1}\n```';
    expect(extractJsonFromModelOutput(wrapped)).toBe('{"a": 1}');
    expect(extractRupiahAmounts('HPP Rp6.700 turun Rp24 ribu dan omzet Rp1,5 juta')).toEqual([
      6700,
      24000,
      1500000,
    ]);
  });

  it('accepts grounded Putra response and rejects unknown metricIds, fabricated Rupiah amounts, and polarity contradictions', () => {
    const ok = validateAndGroundAiOutput(JSON.stringify(VALID_AI_JSON), SAMPLE_PUTRA_RISK_REQUEST);
    expect(ok.ok).toBe(true);

    // Unknown metricId
    const badMetric = validateAndGroundAiOutput(
      JSON.stringify({
        ...VALID_AI_JSON,
        findings: [{ metricIds: ['invented_id'], reason: 'Salah referensi.' }],
      }),
      SAMPLE_PUTRA_RISK_REQUEST
    );
    expect(badMetric.ok).toBe(false);
    if (!badMetric.ok) expect(badMetric.code).toBe('UNSUPPORTED_METRIC_ID');

    // Fabricated Rupiah amount (Rp888.000 not in context!)
    const badNumber = validateAndGroundAiOutput(
      JSON.stringify({
        ...VALID_AI_JSON,
        summary: 'Kerugian usaha Anda mencapai Rp888.000 hari ini.',
      }),
      SAMPLE_PUTRA_RISK_REQUEST
    );
    expect(badNumber.ok).toBe(false);
    if (!badNumber.ok) expect(badNumber.code).toBe('UNSUPPORTED_NUMERIC_CLAIM');

    // Polarity contradiction on Bu Rani (net_cashflow = -80000, model claims arus kas positif!)
    const raniReq: AiAnalyzeRequest = {
      kind: 'health_analysis',
      question: 'Kenapa kas negatif?',
      conversationHistory: [],
      context: {
        period: { label: 'Hari ini' },
        mode: 'demo',
        metrics: [
          { id: 'operating_profit', label: 'Laba operasional', value: 90000, unit: 'IDR' },
          { id: 'net_cashflow', label: 'Arus kas bersih', value: -80000, unit: 'IDR' },
        ],
        assumptions: [],
        dataWarnings: [],
      },
    };
    const contradicted = validateAndGroundAiOutput(
      JSON.stringify({
        ...VALID_AI_JSON,
        summary: 'Selamat, arus kas bersih Anda positif dan sangat aman.',
        findings: [{ metricIds: ['net_cashflow'], reason: 'Arus kas bersih positif.' }],
      }),
      raniReq
    );
    expect(contradicted.ok).toBe(false);
    if (!contradicted.ok) expect(contradicted.code).toBe('FACT_CONTRADICTION');
  });
});

describe('OpenAiCompatibleAdapter & API Integration (Sections 27 & 28)', () => {
  it('calls /chat/completions with Bearer auth, parses fenced JSON, tracks health & latency, and passes conversation history', async () => {
    const mockFetch = vi.fn(async () =>
      openAiOkResponse('```json\n' + JSON.stringify(VALID_AI_JSON) + '\n```')
    );

    const adapter = new OpenAiCompatibleAdapter({
      baseUrl: 'https://bansos.gratis/v1',
      apiKey: 'secret-test-token-do-not-leak',
      model: 'deepseek-v4.1-flash-1017',
      enabled: true,
      timeoutMs: 10000,
      fetchFn: mockFetch,
    });
    const { app } = createApp({ aiAdapter: adapter });

    // Before first call: configured_unverified (does not claim connected prematurely!)
    const healthBefore = await request(app).get('/api/ai/health');
    expect(healthBefore.status).toBe(200);
    expect(healthBefore.body.status).toBe('configured_unverified');
    expect(healthBefore.body.configured).toBe(true);
    expect(mockFetch).not.toHaveBeenCalled();

    const res = await request(app)
      .post('/api/ai/analyze')
      .send({
        ...SAMPLE_PUTRA_RISK_REQUEST,
        conversationHistory: [
          { role: 'user', content: 'Bagaimana kondisi usaha saya?' },
          { role: 'assistant', content: 'Margin Mi Ayam mulai tertekan biaya ayam.' },
        ],
      });

    expect(res.status).toBe(200);
    expect(res.body.mode).toBe('ai_live');
    expect(res.body.provider).toBe('openai-compatible');
    expect(res.body.model).toBe('deepseek-v4.1-flash-1017');
    expect(res.body.summary).toContain('Rp6.700');
    expect(res.body.usage.totalTokens).toBe(630);
    expect(JSON.stringify(res.body)).not.toContain('secret-test-token');

    // Verify request headers & payload structure
    expect(mockFetch).toHaveBeenCalledTimes(1);
    const [calledUrl, init] = mockFetch.mock.calls[0] as unknown as [string, RequestInit];
    expect(calledUrl).toBe('https://bansos.gratis/v1/chat/completions');
    expect((init.headers as Record<string, string>).Authorization).toBe(
      'Bearer secret-test-token-do-not-leak'
    );
    const sentBody = JSON.parse(String(init.body));
    expect(sentBody.model).toBe('deepseek-v4.1-flash-1017');
    expect(sentBody.max_tokens).toBe(2048);
    expect(sentBody.messages).toHaveLength(4); // system + 2 history turns + current user

    // After verified live call: health becomes available without calling provider again!
    const healthAfter = await request(app).get('/api/ai/health');
    expect(healthAfter.body.status).toBe('available');
    expect(healthAfter.body.providerReachable).toBe(true);
    expect(healthAfter.body.lastVerifiedAt).toBeTruthy();
    expect(mockFetch).toHaveBeenCalledTimes(1);
  });

  it('handles 401, 403, 404, 429 (with Retry-After), 500, timeout, empty body, and malformed output via clean rule_fallback', async () => {
    const scenarios: Array<{
      label: string;
      fetchImpl: typeof fetch;
      expectRetryAfter?: number;
      expectedCalls: number;
    }> = [
      {
        label: '401 unauthorized',
        fetchImpl: vi.fn(async () => new Response('unauthorized', { status: 401 })),
        expectedCalls: 1,
      },
      {
        label: '403 forbidden',
        fetchImpl: vi.fn(async () => new Response('forbidden', { status: 403 })),
        expectedCalls: 1,
      },
      {
        label: '404 model not found',
        fetchImpl: vi.fn(async () => new Response('not found', { status: 404 })),
        expectedCalls: 1,
      },
      {
        label: '429 rate limit with Retry-After',
        fetchImpl: vi.fn(async () =>
          new Response('too many requests', { status: 429, headers: { 'Retry-After': '15' } })
        ),
        expectRetryAfter: 15,
        expectedCalls: 1,
      },
      {
        label: '502 server error',
        fetchImpl: vi.fn(async () => new Response('bad gateway', { status: 502 })),
        expectedCalls: 1,
      },
      {
        label: 'timeout AbortError',
        fetchImpl: vi.fn(async () => {
          const e = new Error('aborted');
          e.name = 'AbortError';
          throw e;
        }),
        expectedCalls: 1,
      },
      {
        label: 'empty content',
        fetchImpl: vi.fn(async () => openAiOkResponse('   ')),
        expectedCalls: 1,
      },
      {
        label: 'invalid JSON output retries once then falls back',
        fetchImpl: vi.fn(async () => openAiOkResponse('Bukan JSON sama sekali')),
        expectedCalls: 2,
      },
    ];

    for (const sc of scenarios) {
      const adapter = new OpenAiCompatibleAdapter({
        baseUrl: 'https://bansos.gratis/v1',
        apiKey: 'secret-never-exposed-999',
        model: 'deepseek-v4.1-flash-1017',
        enabled: true,
        timeoutMs: 5000,
        fetchFn: sc.fetchImpl,
      });
      const { app } = createApp({ aiAdapter: adapter });

      const res = await request(app).post('/api/ai/analyze').send(SAMPLE_PUTRA_RISK_REQUEST);
      expect(res.status, sc.label).toBe(200);
      expect(res.body.mode, sc.label).toBe('rule_fallback');
      expect(res.body.model, sc.label).toBeUndefined();
      expect(JSON.stringify(res.body), sc.label).not.toContain('secret-never-exposed-999');
      expect(sc.fetchImpl, sc.label).toHaveBeenCalledTimes(sc.expectedCalls);
      if (sc.expectRetryAfter) {
        expect(res.body.retryAfterSec).toBe(sc.expectRetryAfter);
      }
    }
  });

  it('repairs invalid model JSON on bounded 2nd attempt when model fixes its output', async () => {
    let calls = 0;
    const mockFetch = vi.fn(async () => {
      calls += 1;
      if (calls === 1) {
        return openAiOkResponse(
          JSON.stringify({
            ...VALID_AI_JSON,
            findings: [{ metricIds: ['wrong_metric_id'], reason: 'Salah ID.' }],
          })
        );
      }
      return openAiOkResponse(JSON.stringify(VALID_AI_JSON));
    });

    const adapter = new OpenAiCompatibleAdapter({
      baseUrl: 'https://bansos.gratis/v1',
      apiKey: 'mock-key',
      model: 'deepseek-v4.1-flash-1017',
      enabled: true,
      timeoutMs: 5000,
      fetchFn: mockFetch,
    });
    const { app } = createApp({ aiAdapter: adapter });

    const res = await request(app).post('/api/ai/analyze').send(SAMPLE_PUTRA_RISK_REQUEST);
    expect(res.status).toBe(200);
    expect(res.body.mode).toBe('ai_live');
    expect(mockFetch).toHaveBeenCalledTimes(2);
  });

  it('returns disabled / missing_config / placeholder fallbacks cleanly without outbound calls', async () => {
    const fetchSpy = vi.fn();

    const disabledAdapter = new OpenAiCompatibleAdapter({
      baseUrl: 'https://bansos.gratis/v1',
      apiKey: 'some-key',
      model: 'deepseek-v4.1-flash-1017',
      enabled: false,
      timeoutMs: 5000,
      fetchFn: fetchSpy,
    });
    expect(disabledAdapter.getHealthStatus().status).toBe('disabled');
    const disRes = await disabledAdapter.analyze(SAMPLE_PUTRA_RISK_REQUEST);
    expect(disRes.mode).toBe('rule_fallback');

    const missingKeyAdapter = new OpenAiCompatibleAdapter({
      baseUrl: 'https://bansos.gratis/v1',
      apiKey: '',
      model: 'deepseek-v4.1-flash-1017',
      enabled: true,
      timeoutMs: 5000,
      fetchFn: fetchSpy,
    });
    expect(missingKeyAdapter.getHealthStatus().status).toBe('missing_config');
    const mkRes = await missingKeyAdapter.analyze(SAMPLE_PUTRA_RISK_REQUEST);
    expect(mkRes.mode).toBe('rule_fallback');

    const placeholderAdapter = new GeminiAdapter({
      apiKey: '',
      model: 'deepseek-v4.1-flash-1017',
      enabled: false,
      providerMode: 'placeholder',
      timeoutMs: 5000,
      fetchFn: fetchSpy,
    });
    expect(placeholderAdapter.getHealthStatus().status).toBe('deferred_placeholder');
    expect(fetchSpy).not.toHaveBeenCalled();
  });

  it('enforces 400 invalid input, 400 malformed JSON, 413 oversized (>32KB), 429 rate limit, and 429 concurrency limit (Section 28)', async () => {
    const { app } = createApp({
      aiAdapter: new OpenAiCompatibleAdapter({
        baseUrl: 'https://bansos.gratis/v1',
        apiKey: '',
        model: 'deepseek-v4.1-flash-1017',
        enabled: false,
        timeoutMs: 5000,
      }),
      aiRateLimit: { windowMs: 60_000, maxPerIp: 3, maxGlobal: 10 },
    });

    const badRes = await request(app)
      .post('/api/ai/analyze')
      .send({ ...SAMPLE_PUTRA_RISK_REQUEST, question: 'x'.repeat(850) });
    expect(badRes.status).toBe(400);
    expect(badRes.body.error.code).toBe('INVALID_AI_REQUEST');

    const malformedRes = await request(app)
      .post('/api/ai/analyze')
      .set('Content-Type', 'application/json')
      .send('{broken json');
    expect(malformedRes.status).toBe(400);
    expect(malformedRes.body.error.code).toBe('INVALID_JSON');

    const hugeRes = await request(app)
      .post('/api/ai/analyze')
      .send({ ...SAMPLE_PUTRA_RISK_REQUEST, pad: 'a'.repeat(40_000) });
    expect(hugeRes.status).toBe(413);
    expect(hugeRes.body.error.code).toBe('PAYLOAD_TOO_LARGE');

    const rateLimited = await request(app).post('/api/ai/analyze').send(SAMPLE_PUTRA_RISK_REQUEST);
    expect(rateLimited.status).toBe(429);
    expect(rateLimited.body.error.code).toBe('RATE_LIMIT_EXCEEDED');

    // Concurrency limit test: maxConcurrency = 1 while first request is pending
    let releaseFirst!: () => void;
    let notifyEntered!: () => void;
    const enteredFirst = new Promise<void>((resolve) => {
      notifyEntered = resolve;
    });
    const slowFetch = vi.fn(
      () =>
        new Promise<Response>((resolve) => {
          notifyEntered();
          releaseFirst = () => resolve(openAiOkResponse(JSON.stringify(VALID_AI_JSON)));
        })
    );
    const { app: concApp } = createApp({
      aiAdapter: new OpenAiCompatibleAdapter({
        baseUrl: 'https://bansos.gratis/v1',
        apiKey: 'k',
        model: 'deepseek-v4.1-flash-1017',
        enabled: true,
        timeoutMs: 5000,
        fetchFn: slowFetch,
      }),
      aiMaxConcurrency: 1,
    });

    // Attach .then() immediately so Supertest dispatches the HTTP request eagerly
    const p1 = request(concApp)
      .post('/api/ai/analyze')
      .send(SAMPLE_PUTRA_RISK_REQUEST)
      .then((res) => res);
    await enteredFirst;
    const p2 = await request(concApp).post('/api/ai/analyze').send(SAMPLE_PUTRA_RISK_REQUEST);
    expect(p2.status).toBe(429);
    expect(p2.body.error.code).toBe('CONCURRENCY_LIMIT_EXCEEDED');
    releaseFirst();
    const res1 = await p1;
    expect(res1.status).toBe(200);
    expect(res1.body.mode).toBe('ai_live');
  });

  it('compacts empty context arrays while preserving null metric values, trims conversation history to 4 turns, and serves frontend/dist when SERVE_FRONTEND=true', async () => {
    const compacted = compactTrustedContext({
      period: { label: 'Hari ini' },
      mode: 'local',
      metrics: [{ id: 'revenue', label: 'Omzet', value: null, unit: 'IDR', basis: 'actual' }],
      products: [],
      ingredients: [],
      risks: [],
      scenarios: [],
      assumptions: [],
      dataWarnings: [],
    });
    expect(compacted.products).toBeUndefined();
    expect(compacted.ingredients).toBeUndefined();
    expect(compacted.risks).toBeUndefined();
    expect(compacted.scenarios).toBeUndefined();
    expect((compacted.metrics as Array<{ value: unknown }>)[0]?.value).toBeNull();

    const messages = buildAiChatMessages({
      ...SAMPLE_PUTRA_RISK_REQUEST,
      conversationHistory: [
        { role: 'user', content: 'Turn 1' },
        { role: 'assistant', content: 'A'.repeat(450) },
        { role: 'user', content: 'Turn 2' },
        { role: 'assistant', content: 'B'.repeat(450) },
        { role: 'user', content: 'Turn 3' },
        { role: 'assistant', content: 'C'.repeat(450) },
      ],
    });
    // 1 system + 4 recent history turns + 1 current user message = 6 messages
    expect(messages).toHaveLength(6);
    expect(messages[1]?.content).toBe('Turn 2');
    expect(messages[2]?.content.length).toBeLessThanOrEqual(320);

    // Verify SERVE_FRONTEND=true resolves frontend/dist cleanly (fixes BUG-19 path bug)
    const { app: staticApp } = createApp({
      env: loadEnv({ SERVE_FRONTEND: 'true', AI_PROVIDER_MODE: 'placeholder', AI_ENABLED: 'false' }),
    });
    const htmlRes = await request(staticApp).get('/');
    expect(htmlRes.status).toBe(200);
    expect(htmlRes.text).toContain('MarginGuard 2.0');
    const deepRes = await request(staticApp).get('/app/asisten');
    expect(deepRes.status).toBe(200);
    expect(deepRes.text).toContain('MarginGuard 2.0');
  });
});
