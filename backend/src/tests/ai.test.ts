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
import {
  AiDailyUserQuotaTracker,
  AiQuotaLimiter,
  AiRequestDeduplicator,
  AiResponseCache,
} from '../services/aiCache.js';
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
    expect(htmlRes.text).toContain('MarginGuard');
    const deepRes = await request(staticApp).get('/app/asisten');
    expect(deepRes.status).toBe(200);
    expect(deepRes.text).toContain('MarginGuard');
  });
});

function geminiOkResponse(content: string): Response {
  return new Response(
    JSON.stringify({
      candidates: [{ content: { parts: [{ text: content }] }, finishReason: 'STOP' }],
      usageMetadata: {
        promptTokenCount: 310,
        candidatesTokenCount: 145,
        totalTokenCount: 455,
      },
    }),
    { status: 200, headers: { 'Content-Type': 'application/json' } }
  );
}

describe('Phase 1 Final Refinement — Section 19 Fact Validator, Gemini Adapter, Cache, Deduplication & Quota Limiter', () => {
  const SIMULATOR_RP1000_REQUEST: AiAnalyzeRequest = {
    kind: 'scenario_comparison',
    question: 'Bandingkan Opsi A Naik Harga (+Rp1.000) dengan kondisi awal.',
    conversationHistory: [],
    context: {
      businessId: 'demo-putra',
      businessName: 'Mi Ayam Putra (Demo)',
      dataFingerprint: 'fp-v1',
      period: { label: 'Simulasi 1 hari', startDate: '2026-12-01', endDate: '2026-12-05' },
      mode: 'demo',
      businessType: 'Mi Ayam',
      metrics: [
        { id: 'baseline_selling_price', label: 'Harga jual kondisi awal', value: 12000, unit: 'IDR/portion', basis: 'simulation' },
        { id: 'baseline_hpp', label: 'HPP kondisi awal', value: 6500, unit: 'IDR/portion', basis: 'actual' },
        { id: 'baseline_operating_profit', label: 'Laba operasional kondisi awal', value: 280000, unit: 'IDR/day', basis: 'simulation' },
        { id: 'best_scenario_selling_price_delta', label: 'Selisih harga jual', value: 1000, unit: 'IDR/portion', basis: 'simulation' },
        { id: 'best_scenario_operating_profit', label: 'Laba operasional Opsi A', value: 307500, unit: 'IDR/day', basis: 'simulation' },
        { id: 'best_scenario_delta_profit', label: 'Selisih laba vs kondisi awal', value: 27500, unit: 'IDR/day', basis: 'simulation' },
        { id: 'min_volume_match_baseline', label: 'Minimal penjualan', value: 51, unit: 'porsi', basis: 'simulation' },
        { id: 'revenue', label: 'Omzet periode', value: 720000, unit: 'IDR', basis: 'actual' },
      ],
      scenarios: [
        {
          label: 'Opsi A: Naik Harga (+Rp1.000)',
          sellingPriceRp: 13000,
          baselineSellingPriceRp: 12000,
          sellingPriceDeltaRp: 1000,
          hppRp: 6500,
          baselineHppRp: 6500,
          hppDeltaRp: 0,
          dailyVolume: 55,
          operatingProfitRp: 307500,
          baselineOperatingProfitRp: 280000,
          deltaVsBaselineRp: 27500,
          dailyOperatingExpenseRp: 50000,
          grossMarginPct: 50,
          minVolumeToMatchBaseline: 51,
          breakEvenVolume: 8,
        },
      ],
      assumptions: ['Volume 55 porsi/hari adalah asumsi pengguna.'],
      dataWarnings: ['Mode Demo'],
    },
  };

  it('Section 19: accepts valid Rp1.000 & Rp27.500 in Decision Simulator and rejects fabricated Rp, arbitrary diffs, wrong metric label, wrong profile, wrong period, and projection-as-actual', () => {
    // 1. Valid Rp1.000 & Rp27.500 & Indonesian Rupiah formats MUST PASS
    const validSimOutput = {
      summary:
        'Menaikkan harga jual Rp1.000 (dari Rp12.000 menjadi Rp13.000) menaikkan estimasi laba operasional dari Rp280.000 menjadi Rp307.500 (selisih Rp27.500) dengan minimal penjualan 51 porsi.',
      priority: 'medium' as const,
      findings: [
        {
          title: 'Dampak Kenaikan Harga Rp1.000',
          severity: 'positive' as const,
          metricIds: ['baseline_operating_profit', 'best_scenario_operating_profit', 'best_scenario_delta_profit'],
          reason: 'Estimasi laba operasional skenario sebesar Rp307.500, lebih tinggi Rp27.500 dibanding kondisi awal Rp280.000.',
        },
      ],
      actions: [
        {
          type: 'open_scenario' as const,
          label: 'Uji variasi volume',
          reason: 'Pastikan penjualan tidak turun di bawah 51 porsi per hari.',
          priority: 'high' as const,
        },
      ],
      assumptions: ['Asumsi volume 55 porsi/hari.'],
      limitations: ['Hasil simulasi bukan jaminan permintaan pasar.'],
      suggestedQuestions: ['Bagaimana jika volume turun menjadi 50 porsi?'],
    };
    const passRes = validateAndGroundAiOutput(JSON.stringify(validSimOutput), SIMULATOR_RP1000_REQUEST);
    expect(passRes.ok).toBe(true);

    // Also works even if user question did NOT mention Rp1.000 (proving structured scenario contract grounds Rp1.000!)
    const passWithoutQuestionHint = validateAndGroundAiOutput(JSON.stringify(validSimOutput), {
      ...SIMULATOR_RP1000_REQUEST,
      question: 'Bandingkan skenario simulasi terbaik dengan kondisi awal.',
    });
    expect(passWithoutQuestionHint.ok).toBe(true);

    // 2. Fabricated Rupiah rejected
    const fabricated = validateAndGroundAiOutput(
      JSON.stringify({ ...validSimOutput, summary: 'Estimasi bonus keuntungan mencapai Rp999.000.' }),
      SIMULATOR_RP1000_REQUEST
    );
    expect(fabricated.ok).toBe(false);
    if (!fabricated.ok) expect(fabricated.code).toBe('UNSUPPORTED_NUMERIC_CLAIM');

    // 3. Arbitrary all-pairs metric diff (revenue 720.000 - baseline_hpp 6.500 = Rp713.500) MUST BE REJECTED
    const arbitraryDiff = validateAndGroundAiOutput(
      JSON.stringify({ ...validSimOutput, summary: 'Selisih acak tercatat Rp713.500.' }),
      SIMULATOR_RP1000_REQUEST
    );
    expect(arbitraryDiff.ok).toBe(false);
    if (!arbitraryDiff.ok) expect(arbitraryDiff.code).toBe('UNSUPPORTED_NUMERIC_CLAIM');

    // 4. Correct number with WRONG metric label (citing revenue Rp720.000 as "laba operasional Rp720.000") rejected
    const wrongLabel = validateAndGroundAiOutput(
      JSON.stringify({
        ...validSimOutput,
        summary: 'Laba operasional Anda tercatat Rp720.000 pada periode ini.',
      }),
      SIMULATOR_RP1000_REQUEST
    );
    expect(wrongLabel.ok).toBe(false);
    if (!wrongLabel.ok) expect(wrongLabel.code).toBe('METRIC_LABEL_MISMATCH');

    // 5. Wrong business profile name rejected
    const wrongProfile = validateAndGroundAiOutput(
      JSON.stringify({
        ...validSimOutput,
        summary: 'Pada Kedai Es Teh Bu Rani, laba operasional sebesar Rp280.000.',
      }),
      {
        ...SIMULATOR_RP1000_REQUEST,
        context: {
          ...SIMULATOR_RP1000_REQUEST.context,
          businessId: 'local-kopi-1',
          businessName: 'Kedai Kopi Nusantara',
          mode: 'local',
        },
      }
    );
    expect(wrongProfile.ok).toBe(false);
    if (!wrongProfile.ok) expect(wrongProfile.code).toBe('CONTEXT_MISMATCH');

    // 6. Wrong period date rejected
    const wrongPeriod = validateAndGroundAiOutput(
      JSON.stringify({
        ...validSimOutput,
        summary: 'Pada Januari 2025 laba operasional sebesar Rp280.000.',
      }),
      SIMULATOR_RP1000_REQUEST
    );
    expect(wrongPeriod.ok).toBe(false);
    if (!wrongPeriod.ok) expect(wrongPeriod.code).toBe('CONTEXT_MISMATCH');

    // 7. Projected market risk claimed as actual loss/HPP rejected
    const projectedReq: AiAnalyzeRequest = {
      ...SAMPLE_PUTRA_RISK_REQUEST,
      context: {
        ...SAMPLE_PUTRA_RISK_REQUEST.context,
        metrics: [
          { id: 'hpp_old', label: 'HPP lama', value: 6500, unit: 'IDR/portion', basis: 'actual' },
          { id: 'hpp_projected', label: 'Proyeksi HPP', value: 6900, unit: 'IDR/portion', basis: 'projected' },
          { id: 'delta_profit_day', label: 'Potensi dampak harian', value: -24000, unit: 'IDR/day', basis: 'projected' },
        ],
        risks: [
          {
            ingredientName: 'Daging Ayam',
            alertType: 'market_reference',
            changePct: 20,
            productName: 'Mi Ayam',
            oldHppRp: 6500,
            projectedOrNewHppRp: 6900,
            deltaMarginPp: -3.33,
            dailyProfitDeltaRp: -24000,
          },
        ],
      },
    };
    const projAsActual = validateAndGroundAiOutput(
      JSON.stringify({
        ...VALID_AI_JSON,
        summary: 'Usaha Anda mengalami kerugian aktual sebesar Rp24.000 per hari.',
        findings: [{ metricIds: ['hpp_projected'], reason: 'HPP aktual Anda sudah naik menjadi Rp6.900.' }],
      }),
      projectedReq
    );
    expect(projAsActual.ok).toBe(false);
    if (!projAsActual.ok) expect(projAsActual.code).toBe('PROJECTION_AS_ACTUAL');

    // 8. Indonesian Rupiah parser handles Rp6.500,00, Rp1.000, Rp 27.500, IDR 12.000
    expect(extractRupiahAmounts('Naik Rp1.000, selisih Rp 27.500, HPP Rp6.500,00, jual IDR 12.000')).toEqual([
      1000,
      27500,
      6500,
      12000,
    ]);
  });

  it('GeminiAdapter handles 200 OK with usageMetadata + multi-turn history, repair retry, and clean fallback for 401/403/404/429(temp & daily)/500/503/timeout/network/empty without exposing raw HTTP codes or keys', async () => {
    const mockFetchOk = vi.fn(async () => geminiOkResponse(JSON.stringify(VALID_AI_JSON)));
    const geminiOk = new GeminiAdapter({
      apiKey: 'AIza-secret-gemini-never-leak',
      model: 'gemini-3.5-flash-lite',
      enabled: true,
      providerMode: 'gemini',
      timeoutMs: 10000,
      fetchFn: mockFetchOk,
    });

    const okRes = await geminiOk.analyze({
      ...SAMPLE_PUTRA_RISK_REQUEST,
      conversationHistory: [
        { role: 'user', content: 'Bagaimana kondisi usaha?' },
        { role: 'assistant', content: 'HPP ayam naik.' },
      ],
    });
    expect(okRes.mode).toBe('ai_live');
    expect(okRes.provider).toBe('gemini');
    expect(okRes.usage?.totalTokens).toBe(455);
    expect(okRes.upstreamAttempts).toBe(1);
    expect(JSON.stringify(okRes)).not.toContain('AIza-secret-gemini');

    const [url, init] = mockFetchOk.mock.calls[0] as unknown as [string, RequestInit];
    expect(url).toContain('gemini-3.5-flash-lite:generateContent');
    expect((init.headers as Record<string, string>)['x-goog-api-key']).toBe('AIza-secret-gemini-never-leak');
    const sentBody = JSON.parse(String(init.body));
    expect(sentBody.contents).toHaveLength(3); // 2 history turns ('user','model') + current 'user'
    expect(sentBody.contents[1].role).toBe('model');

    // Error matrix — ZERO extra retries for HTTP/network/timeout/empty!
    const errorMatrix: Array<{ label: string; fn: typeof fetch; expectRetryAfter?: number }> = [
      { label: '401', fn: vi.fn(async () => new Response('unauth', { status: 401 })) },
      { label: '403', fn: vi.fn(async () => new Response('forbidden', { status: 403 })) },
      { label: '404', fn: vi.fn(async () => new Response('not found', { status: 404 })) },
      {
        label: '429 temporary',
        fn: vi.fn(async () => new Response('rate limit', { status: 429, headers: { 'Retry-After': '12' } })),
        expectRetryAfter: 12,
      },
      {
        label: '429 daily exhausted',
        fn: vi.fn(async () => new Response('RESOURCE_EXHAUSTED: GenerateRequestsPerDay', { status: 429 })),
      },
      { label: '500', fn: vi.fn(async () => new Response('err', { status: 500 })), expectRetryAfter: 30 },
      { label: '503', fn: vi.fn(async () => new Response('unavail', { status: 503 })), expectRetryAfter: 30 },
      {
        label: 'timeout',
        fn: vi.fn(async () => {
          const e = new Error('timeout');
          e.name = 'AbortError';
          throw e;
        }),
        expectRetryAfter: 20,
      },
      {
        label: 'network',
        fn: vi.fn(async () => {
          throw new TypeError('fetch failed');
        }),
        expectRetryAfter: 15,
      },
      { label: 'empty', fn: vi.fn(async () => geminiOkResponse('   ')), expectRetryAfter: 15 },
    ];

    for (const sc of errorMatrix) {
      const adapter = new GeminiAdapter({
        apiKey: 'AIza-secret-key-hidden',
        model: 'gemini-3.5-flash-lite',
        enabled: true,
        providerMode: 'gemini',
        timeoutMs: 5000,
        fetchFn: sc.fn,
      });
      const res = await adapter.analyze(SAMPLE_PUTRA_RISK_REQUEST);
      expect(res.mode, sc.label).toBe('rule_fallback');
      expect(res.fallbackReason, sc.label).not.toMatch(/HTTP\s*\d{3}/i);
      expect(JSON.stringify(res), sc.label).not.toContain('AIza-secret-key-hidden');
      expect(sc.fn, sc.label).toHaveBeenCalledTimes(1);
      if (sc.expectRetryAfter) {
        expect(res.retryAfterSec).toBe(sc.expectRetryAfter);
      }
      if (sc.label === '429 daily exhausted') {
        expect(res.fallbackReason).toContain('harian');
      }
    }

    // Repair retry works once for invalid JSON/metricId then succeeds
    let repairCall = 0;
    const repairFetch = vi.fn(async () => {
      repairCall += 1;
      if (repairCall === 1) return geminiOkResponse('not valid json');
      return geminiOkResponse(JSON.stringify(VALID_AI_JSON));
    });
    const repairAdapter = new GeminiAdapter({
      apiKey: 'k',
      model: 'gemini-3.5-flash-lite',
      enabled: true,
      providerMode: 'gemini',
      timeoutMs: 5000,
      fetchFn: repairFetch,
    });
    const repaired = await repairAdapter.analyze(SAMPLE_PUTRA_RISK_REQUEST);
    expect(repaired.mode).toBe('ai_live');
    expect(repaired.upstreamAttempts).toBe(2);
    expect(repairFetch).toHaveBeenCalledTimes(2);
  });

  it('Section 23: verifies cache hit, cache invalidation on data change, cross-profile cache isolation, never caching fallbacks, cache clear, in-flight deduplication, and RPM/RPD quota limiter', async () => {
    let callCount = 0;
    const fetchMock = vi.fn(async () => {
      callCount += 1;
      await new Promise((r) => setTimeout(r, 30));
      return geminiOkResponse(JSON.stringify(VALID_AI_JSON));
    });

    const quotaLimiter = new AiQuotaLimiter({ maxRpm: 10, maxRpd: 400 });
    const cache = new AiResponseCache();
    const deduplicator = new AiRequestDeduplicator();
    const adapter = new GeminiAdapter({
      apiKey: 'k',
      model: 'gemini-3.5-flash-lite',
      enabled: true,
      providerMode: 'gemini',
      timeoutMs: 5000,
      quotaLimiter,
      fetchFn: fetchMock,
    });
    const { app } = createApp({
      aiAdapter: adapter,
      aiCache: cache,
      aiDeduplicator: deduplicator,
      aiQuotaLimiter: quotaLimiter,
      separateDemoQuota: false,
    });

    const reqA: AiAnalyzeRequest = {
      ...SAMPLE_PUTRA_RISK_REQUEST,
      context: { ...SAMPLE_PUTRA_RISK_REQUEST.context, businessId: 'biz-a', dataFingerprint: 'fp-1' },
    };

    // 1. Concurrent identical requests coalesce via deduplicator -> ONLY 1 upstream Gemini call!
    const [r1, r2] = await Promise.all([
      request(app).post('/api/ai/analyze').send(reqA),
      request(app).post('/api/ai/analyze').send(reqA),
    ]);
    expect(r1.status).toBe(200);
    expect(r2.status).toBe(200);
    expect(callCount).toBe(1);

    // 2. Subsequent identical request hits cache -> 0 new upstream calls!
    const r3 = await request(app).post('/api/ai/analyze').send(reqA);
    expect(r3.status).toBe(200);
    expect(r3.body.cacheHit).toBe(true);
    expect(callCount).toBe(1);

    // 3. Different businessId MUST NOT reuse biz-a cache (cross-profile isolation!)
    const reqB: AiAnalyzeRequest = {
      ...reqA,
      context: { ...reqA.context, businessId: 'biz-b' },
    };
    const r4 = await request(app).post('/api/ai/analyze').send(reqB);
    expect(r4.body.cacheHit).toBe(false);
    expect(callCount).toBe(2);

    // 4. Mutating dataFingerprint invalidates cache -> calls upstream!
    const reqAUpdated: AiAnalyzeRequest = {
      ...reqA,
      context: { ...reqA.context, dataFingerprint: 'fp-2' },
    };
    const r5 = await request(app).post('/api/ai/analyze').send(reqAUpdated);
    expect(r5.body.cacheHit).toBe(false);
    expect(callCount).toBe(3);

    // 5. Clearing cache for biz-a removes ONLY biz-a entries (biz-b still cached!)
    const clearRes = await request(app).post('/api/ai/cache/clear').send({ businessId: 'biz-a' });
    expect(clearRes.status).toBe(200);
    expect(clearRes.body.removed).toBe(2);
    const rBStillCached = await request(app).post('/api/ai/analyze').send(reqB);
    expect(rBStillCached.body.cacheHit).toBe(true);
    expect(callCount).toBe(3);

    // 6. Provider failures/fallbacks are NEVER cached
    let failFirst = true;
    const flakyFetch = vi.fn(async () => {
      if (failFirst) {
        failFirst = false;
        return new Response('unavailable', { status: 503 });
      }
      return geminiOkResponse(JSON.stringify(VALID_AI_JSON));
    });
    const { app: flakyApp } = createApp({
      aiAdapter: new GeminiAdapter({
        apiKey: 'k',
        model: 'gemini-3.5-flash-lite',
        enabled: true,
        providerMode: 'gemini',
        timeoutMs: 5000,
        fetchFn: flakyFetch,
      }),
    });
    const f1 = await request(flakyApp).post('/api/ai/analyze').send(reqA);
    expect(f1.body.mode).toBe('rule_fallback');
    const f2 = await request(flakyApp).post('/api/ai/analyze').send(reqA);
    expect(f2.body.mode).toBe('ai_live');
    expect(flakyFetch).toHaveBeenCalledTimes(2);

    // 7. Configurable RPM & RPD limiter blocks upstream calls cleanly
    let fakeNow = Date.parse('2026-12-05T12:00:00Z');
    const strictLimiter = new AiQuotaLimiter({ maxRpm: 2, maxRpd: 3, nowFn: () => fakeNow });
    const limitedFetch = vi.fn(async () => geminiOkResponse(JSON.stringify(VALID_AI_JSON)));
    const limitedAdapter = new GeminiAdapter({
      apiKey: 'k',
      model: 'gemini-3.5-flash-lite',
      enabled: true,
      providerMode: 'gemini',
      timeoutMs: 5000,
      quotaLimiter: strictLimiter,
      fetchFn: limitedFetch,
    });
    expect((await limitedAdapter.analyze(reqA)).mode).toBe('ai_live');
    expect((await limitedAdapter.analyze(reqA)).mode).toBe('ai_live');
    // 3rd call in same minute blocked by RPM limiter -> 0 extra upstream fetch!
    const rpmBlocked = await limitedAdapter.analyze(reqA);
    expect(rpmBlocked.mode).toBe('rule_fallback');
    expect(rpmBlocked.fallbackReason).toContain('batas penggunaan sementara');
    expect(limitedFetch).toHaveBeenCalledTimes(2);

    // Advance 61s -> RPM resets, 3rd daily call succeeds, 4th blocked by RPD!
    fakeNow += 61_000;
    expect((await limitedAdapter.analyze(reqA)).mode).toBe('ai_live');
    const rpdBlocked = await limitedAdapter.analyze(reqA);
    expect(rpdBlocked.mode).toBe('rule_fallback');
    expect(rpdBlocked.fallbackReason).toContain('harian');
    expect(limitedFetch).toHaveBeenCalledTimes(3);

    // UAT Regression (BUG-30): Both compact hashed dataFingerprint and legacy >128-char fingerprints (<=256) are accepted
    const longFpReq: AiAnalyzeRequest = {
      ...reqA,
      context: {
        ...reqA.context,
        dataFingerprint:
          'demo-putra|2026-12-05T16:34:12.123Z|5|5|2026-12-05T16:34:12.123Z|1|5|1|2026-12-05T16:34:12.123Z|1|2026-12-05T16:34:12.123Z|1|0|1|2026-12-05T16:34:12.123Z|0|2',
      },
    };
    const longFpRes = await request(app).post('/api/ai/analyze').send(longFpReq);
    expect(longFpRes.status).toBe(200);
    expect(longFpRes.body.mode).toBe('ai_live');
  });

  it('FR-14 (Section 15): enforces real per-device daily AI quota (Asia/Jakarta 00:00 WIB reset, concurrent reservation, non-deduction on fallback/failure, survives cache clear)', async () => {
    // 2026-12-05 23:59:00 WIB = 2026-12-05T16:59:00Z
    let fakeNowMs = Date.parse('2026-12-05T16:59:00Z');
    const tracker = new AiDailyUserQuotaTracker({
      dailyLimit: 2,
      nowFn: () => fakeNowMs,
    });
    const providerLimiter = new AiQuotaLimiter({ maxRpm: 20, maxRpd: 100, nowFn: () => fakeNowMs });

    let failNextProviderCall = false;
    let releaseSlow!: () => void;
    let slowMode = false;
    const mockFetch = vi.fn(async () => {
      if (failNextProviderCall) {
        return new Response('temporary upstream failure', { status: 503 });
      }
      if (slowMode) {
        await new Promise<void>((resolve) => {
          releaseSlow = resolve;
        });
      }
      return geminiOkResponse(JSON.stringify(VALID_AI_JSON));
    });

    const adapter = new GeminiAdapter({
      apiKey: 'AIza-secret-quota-test',
      model: 'gemini-3.5-flash-lite',
      enabled: true,
      providerMode: 'gemini',
      timeoutMs: 5000,
      quotaLimiter: providerLimiter,
      fetchFn: mockFetch,
    });

    const { app } = createApp({
      aiAdapter: adapter,
      aiQuotaLimiter: providerLimiter,
      aiUserQuotaTracker: tracker,
    });

    const clientHeader = 'mg_device_test_001';

    // 1. Default env has configurable AI_DAILY_USER_QUOTA = 20
    expect(loadEnv({}).AI_DAILY_USER_QUOTA).toBe(20);
    expect(loadEnv({ AI_DAILY_USER_QUOTA: '15' }).AI_DAILY_USER_QUOTA).toBe(15);

    // 2. Initial health shows 0/2 used, 2 remaining, 00.00 WIB, Asia/Jakarta
    const h0 = await request(app).get('/api/ai/health').set('X-MG-Client-Id', clientHeader);
    expect(h0.status).toBe(200);
    expect(h0.body.userQuota).toMatchObject({
      used: 0,
      limit: 2,
      remaining: 2,
      resetAtLabel: '00.00 WIB',
      timezone: 'Asia/Jakarta',
      dayKey: '2026-12-05',
      scope: 'per_device',
    });

    // 3. Failed / fallback request MUST NOT decrement user quota, while still counting provider attempt
    failNextProviderCall = true;
    const failedRes = await request(app)
      .post('/api/ai/analyze')
      .set('X-MG-Client-Id', clientHeader)
      .send({ ...SAMPLE_PUTRA_RISK_REQUEST, question: 'Pertanyaan saat gangguan' });
    expect(failedRes.status).toBe(200);
    expect(failedRes.body.mode).toBe('rule_fallback');
    expect(failedRes.body.userQuota.used).toBe(0);
    expect(failedRes.body.userQuota.remaining).toBe(2);
    expect(providerLimiter.getSnapshot().rpdUsed).toBe(1);

    // 4. Successful ai_live request #1 consumes 1 quota (1/2)
    failNextProviderCall = false;
    const ok1 = await request(app)
      .post('/api/ai/analyze')
      .set('X-MG-Client-Id', clientHeader)
      .send({ ...SAMPLE_PUTRA_RISK_REQUEST, question: 'Pertanyaan 1' });
    expect(ok1.status).toBe(200);
    expect(ok1.body.mode).toBe('ai_live');
    expect(ok1.body.userQuota.used).toBe(1);
    expect(ok1.body.userQuota.remaining).toBe(1);

    // 5. Cache hit for exact same request consumes 0 extra quota
    const cached1 = await request(app)
      .post('/api/ai/analyze')
      .set('X-MG-Client-Id', clientHeader)
      .send({ ...SAMPLE_PUTRA_RISK_REQUEST, question: 'Pertanyaan 1' });
    expect(cached1.body.cacheHit).toBe(true);
    expect(cached1.body.userQuota.used).toBe(1);

    // 6. Clearing cache (simulating chat history deletion) MUST NOT reset daily user quota!
    await request(app).post('/api/ai/cache/clear').send({ businessId: 'demo-putra' });
    const hAfterClear = await request(app).get('/api/ai/health').set('X-MG-Client-Id', clientHeader);
    expect(hAfterClear.body.userQuota.used).toBe(1);
    expect(hAfterClear.body.userQuota.remaining).toBe(1);

    // 7. Concurrent requests with only 1 slot remaining CANNOT exceed limit (2/2)!
    slowMode = true;
    const concA = request(app)
      .post('/api/ai/analyze')
      .set('X-MG-Client-Id', clientHeader)
      .send({ ...SAMPLE_PUTRA_RISK_REQUEST, question: 'Pertanyaan bersamaan A' })
      .then((r) => r);
    // Wait briefly so concA enters reserve() before concB
    await new Promise((r) => setTimeout(r, 25));
    const concB = await request(app)
      .post('/api/ai/analyze')
      .set('X-MG-Client-Id', clientHeader)
      .send({ ...SAMPLE_PUTRA_RISK_REQUEST, question: 'Pertanyaan bersamaan B' });
    expect(concB.body.mode).toBe('rule_fallback');
    expect(concB.body.quotaExhausted).toBe(true);
    expect(concB.body.fallbackReason).toContain(
      'Kuota AI hari ini telah habis. Anda tetap dapat menggunakan seluruh fitur utama MarginGuard.'
    );
    releaseSlow();
    const resA = await concA;
    slowMode = false;
    expect(resA.body.mode).toBe('ai_live');
    expect(resA.body.userQuota.used).toBe(2);
    expect(resA.body.userQuota.remaining).toBe(0);

    // 8. Exhausted quota blocks subsequent requests with 0 upstream calls
    const callsBeforeExhausted = mockFetch.mock.calls.length;
    const blocked = await request(app)
      .post('/api/ai/analyze')
      .set('X-MG-Client-Id', clientHeader)
      .send({ ...SAMPLE_PUTRA_RISK_REQUEST, question: 'Pertanyaan ke-3 setelah habis' });
    expect(blocked.body.mode).toBe('rule_fallback');
    expect(blocked.body.quotaExhausted).toBe(true);
    expect(blocked.body.userQuota.used).toBe(2);
    expect(blocked.body.userQuota.remaining).toBe(0);
    expect(mockFetch.mock.calls.length).toBe(callsBeforeExhausted);

    // 9. Advance clock past 00:00 WIB (2026-12-06 00:01:00 WIB = 2026-12-05T17:01:00Z) -> quota resets!
    fakeNowMs = Date.parse('2026-12-05T17:01:00Z');
    const hNextDay = await request(app).get('/api/ai/health').set('X-MG-Client-Id', clientHeader);
    expect(hNextDay.body.userQuota.dayKey).toBe('2026-12-06');
    expect(hNextDay.body.userQuota.used).toBe(0);
    expect(hNextDay.body.userQuota.remaining).toBe(2);
  });

  it('REV-17 & REV-18: blocks confidential local-mode context from Gemini Free Tier by default (0 outbound calls, 0 quota deducted) and supports Phase 3 authenticated_account quota resolver', async () => {
    const fetchSpy = vi.fn(async () => geminiOkResponse(JSON.stringify(VALID_AI_JSON)));
    const tracker = new AiDailyUserQuotaTracker({ dailyLimit: 5 });
    const adapter = new GeminiAdapter({
      apiKey: 'AIza-secret-free-tier-guard',
      model: 'gemini-3.5-flash-lite',
      enabled: true,
      providerMode: 'gemini',
      timeoutMs: 5000,
      fetchFn: fetchSpy,
    });

    // Default env has AI_ALLOW_LOCAL_LIVE = false
    expect(loadEnv({}).AI_ALLOW_LOCAL_LIVE).toBe(false);

    // 1. Default app blocks mode='local' on Gemini Free Tier -> 0 outbound calls, 0 quota deducted!
    const { app } = createApp({
      env: loadEnv({}),
      aiAdapter: adapter,
      aiUserQuotaTracker: tracker,
      requireAuthForLocalAi: false,
      resolveAuthenticatedUserId: (req) => req.header('x-test-verified-account') ?? null,
    });

    const localReq: AiAnalyzeRequest = {
      ...SAMPLE_PUTRA_RISK_REQUEST,
      context: {
        ...SAMPLE_PUTRA_RISK_REQUEST.context,
        businessId: 'local-warung-rahasia',
        businessName: 'Warung Rahasia Lokal',
        mode: 'local',
      },
    };

    const blockedLocal = await request(app)
      .post('/api/ai/analyze')
      .set('X-MG-Client-Id', 'mg_local_priv_01')
      .send(localReq);

    expect(blockedLocal.status).toBe(200);
    expect(blockedLocal.body.mode).toBe('rule_fallback');
    expect(blockedLocal.body.localPrivacyRestricted).toBe(true);
    expect(blockedLocal.body.upstreamAttempts).toBe(0);
    expect(blockedLocal.body.userQuota.used).toBe(0);
    expect(blockedLocal.body.userQuota.remaining).toBe(5);
    expect(fetchSpy).not.toHaveBeenCalled();

    // 2. Synthetic demo profile ('mode: demo') is allowed and uses account-based quota when resolver returns verified account ID
    const acctRes = await request(app)
      .post('/api/ai/analyze')
      .set('x-test-verified-account', 'user_acct_1001')
      .send({ ...SAMPLE_PUTRA_RISK_REQUEST, question: 'Analisa demo akun terverifikasi' });

    expect(acctRes.status).toBe(200);
    expect(acctRes.body.mode).toBe('ai_live');
    expect(acctRes.body.userQuota.scope).toBe('authenticated_account');
    expect(acctRes.body.userQuota.used).toBe(1);
    expect(acctRes.body.userQuota.remaining).toBe(4);
    expect(fetchSpy).toHaveBeenCalledTimes(1);

    // 3. Different verified account ID has completely isolated daily quota (0/5)
    const acct2Health = await request(app)
      .get('/api/ai/health')
      .set('x-test-verified-account', 'user_acct_2002');
    expect(acct2Health.status).toBe(200);
    expect(acct2Health.body.userQuota.scope).toBe('authenticated_account');
    expect(acct2Health.body.userQuota.used).toBe(0);
    expect(acct2Health.body.userQuota.remaining).toBe(5);
  });
});
