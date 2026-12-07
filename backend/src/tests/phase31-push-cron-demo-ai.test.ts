import { describe, expect, it, vi } from 'vitest';
import request from 'supertest';
import { createApp } from '../app.js';
import { loadEnv } from '../config/env.js';
import { GeminiAdapter } from '../adapters/geminiAdapter.js';
import { FoodPriceAdapter } from '../adapters/foodPriceAdapter.js';
import { AiDailyUserQuotaTracker, AiResponseCache } from '../services/aiCache.js';
import {
  DemoAiRpmLimiter,
  DemoGlobalRpdTracker,
  createSignedDemoToken,
  verifySignedDemoToken,
} from '../services/demoSession.js';
import {
  InMemoryNotificationStore,
  type MonitoredBusinessSnapshot,
} from '../services/notificationRepository.js';
import {
  createWebPushDispatcher,
  sanitizeLockScreenPushPayload,
  validatePushEndpointUrl,
  type PrivacySafePushPayload,
} from '../services/pushService.js';
import type { SupabaseBackendService, VerifiedAuthUser } from '../services/supabaseAuth.js';
import type { AiAnalyzeRequest } from '../schemas/ai.js';

const VALID_GEMINI_JSON = {
  summary: 'HPP produk Rp6.700 dan margin kotor 44,17%.',
  priority: 'medium' as const,
  findings: [
    {
      title: 'Kondisi HPP',
      severity: 'info' as const,
      metricIds: ['hpp_actual'],
      reason: 'HPP aktual tercatat Rp6.700 per porsi.',
    },
  ],
  actions: [
    {
      type: 'open_scenario' as const,
      label: 'Uji di Simulasi Bisnis',
      reason: 'Bandingkan skenario harga jual sebelum diterapkan.',
      priority: 'medium' as const,
    },
  ],
  assumptions: ['Berdasarkan data simulasi Mode Demo.'],
  limitations: ['Estimasi margin bukan laporan pajak resmi.'],
  suggestedQuestions: ['Bagaimana jika harga bahan naik 10%?'],
};

function geminiOkResponse(delayMs = 0): () => Promise<Response> {
  return async () => {
    if (delayMs > 0) {
      await new Promise((r) => setTimeout(r, delayMs));
    }
    return new Response(
      JSON.stringify({
        candidates: [
          { content: { parts: [{ text: JSON.stringify(VALID_GEMINI_JSON) }] }, finishReason: 'STOP' },
        ],
        usageMetadata: { promptTokenCount: 180, candidatesTokenCount: 90, totalTokenCount: 270 },
      }),
      { status: 200, headers: { 'Content-Type': 'application/json' } }
    );
  };
}

function makeDemoReq(
  profile: 'demo-putra' | 'demo-rani',
  question: string,
  overrides?: Partial<AiAnalyzeRequest['context']>
): AiAnalyzeRequest {
  return {
    kind: 'general_qa',
    question,
    conversationHistory: [],
    context: {
      businessId: profile,
      businessName: profile === 'demo-putra' ? 'Mi Ayam Putra' : 'Warung Bu Rani',
      period: { label: 'Hari ini' },
      mode: 'demo',
      businessType: profile === 'demo-putra' ? 'Mi Ayam / Bakso' : 'Ayam Geprek',
      metrics: [{ id: 'hpp_actual', label: 'HPP aktual', value: 6700, unit: 'IDR/portion', basis: 'actual' }],
      assumptions: ['Data simulasi sintetis.'],
      dataWarnings: [],
      ...overrides,
    },
  };
}

function createDisabledSupabase(): SupabaseBackendService {
  return {
    configured: false,
    adminConfigured: false,
    verifyAccessToken: async () => null,
    verifyBusinessOwnership: async () => false,
    getAiExternalConsent: async () => null,
    getUserDailyUsage: async () => null,
    reserveUserQuota: async () => null,
    finalizeUserQuota: async () => null,
    checkGlobalBucket: async () => null,
    verifyEmailAndDeleteUser: async () => ({
      ok: false,
      status: 503,
      code: 'DISABLED',
      message: 'disabled',
    }),
  };
}

const BIZ_A = '11111111-1111-4111-8111-111111111111';
const BIZ_B = '22222222-2222-4222-8222-222222222222';
const USER_A: VerifiedAuthUser = { id: 'aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa', email: 'a@example.com' };
const USER_B: VerifiedAuthUser = { id: 'bbbbbbbb-bbbb-4bbb-8bbb-bbbbbbbbbbbb', email: 'b@example.com' };
const JWT_A = 'eyJhbGciOiJIUzI1NiJ9.eyJzdWIiOiJ1c2VyLWEifQ.sigA1234567890';
const JWT_B = 'eyJhbGciOiJIUzI1NiJ9.eyJzdWIiOiJ1c2VyLWIifQ.sigB1234567890';

describe('Phase 3.1 — AI Mode Demo Protection & Quota Enforcement (Section 8, 9, 15C)', () => {
  it('signs and verifies HMAC demo session tokens and rejects tampered tokens', () => {
    const secret = 'test-demo-session-hmac-secret-32chars!';
    const { sessionId, token } = createSignedDemoToken(secret);
    expect(verifySignedDemoToken(token, secret)).toBe(sessionId);
    expect(verifySignedDemoToken(`${sessionId}.00000000000000000000000000000000`, secret)).toBeNull();
    expect(verifySignedDemoToken(token, 'wrong-secret')).toBeNull();
    expect(verifySignedDemoToken('malformed', secret)).toBeNull();
  });

  it('allows 5 successful Mode Demo AI requests per session, blocks the 6th with exact exhausted text, and survives refresh + demo profile switching', async () => {
    const fetchMock = vi.fn(geminiOkResponse());
    const adapter = new GeminiAdapter({
      apiKey: 'test-key-demo-5',
      model: 'gemini-2.5-flash',
      enabled: true,
      providerMode: 'gemini',
      timeoutMs: 5000,
      fetchFn: fetchMock,
    });

    const { app } = createApp({
      env: loadEnv({
        AI_DATA_POLICY: 'demo_only',
        DEMO_SESSION_SECRET: 'test-demo-secret-1234567890abcdef',
      }),
      aiAdapter: adapter,
      supabaseService: createDisabledSupabase(),
      aiDemoQuotaTracker: new AiDailyUserQuotaTracker({ dailyLimit: 5 }),
      // Relax RPM in this test to verify the 5/day session cap cleanly
      demoRpmLimiter: new DemoAiRpmLimiter({ maxPerSessionRpm: 20, maxPerIpRpm: 40 }),
      demoGlobalRpdTracker: new DemoGlobalRpdTracker({ dailyLimit: 50 }),
      separateDemoQuota: true,
    });

    // 1. Initial health call binds signed demo session cookie + header
    const healthRes = await request(app).get('/api/ai/health?mode=demo');
    expect(healthRes.status).toBe(200);
    expect(healthRes.headers['cache-control']).toBe('no-store, private');
    const signedToken = String(healthRes.headers['x-mg-demo-session'] ?? '');
    expect(signedToken).toMatch(/^[a-f0-9]{32}\.[a-f0-9]{32}$/);
    expect(healthRes.body.userQuota).toMatchObject({
      used: 0,
      limit: 5,
      remaining: 5,
      scope: 'demo_session',
      resetAtLabel: '00.00 WIB',
    });

    // 2. Make 5 distinct questions, switching between demo-putra and demo-rani (simulating refresh & profile switch!)
    for (let i = 1; i <= 5; i++) {
      const profile = i % 2 === 1 ? 'demo-putra' : 'demo-rani';
      const res = await request(app)
        .post('/api/ai/analyze')
        .set('X-MG-Demo-Session', signedToken)
        .send(makeDemoReq(profile, `Analisis demo unik ke-${i} tentang margin produk?`));
      expect(res.status).toBe(200);
      expect(res.body.mode).toBe('ai_live');
      expect(res.body.quotaExhausted).toBeUndefined();
      expect(res.body.userQuota.used).toBe(i);
      expect(res.body.userQuota.remaining).toBe(5 - i);
      expect(res.body.userQuota.scope).toBe('demo_session');
    }

    expect(fetchMock).toHaveBeenCalledTimes(5);

    // 3. 6th request is strictly blocked with exact Indonesian exhausted copy & deterministic fallback still works!
    const sixth = await request(app)
      .post('/api/ai/analyze')
      .set('X-MG-Demo-Session', signedToken)
      .send(makeDemoReq('demo-rani', 'Analisis demo ke-6 yang harus ditolak?'));
    expect(sixth.status).toBe(200);
    expect(sixth.body.mode).toBe('rule_fallback');
    expect(sixth.body.quotaExhausted).toBe(true);
    expect(sixth.body.fallbackReason).toBe(
      'Kuota AI Mode Demo hari ini telah habis. Anda tetap dapat menggunakan fitur analisis dan simulasi MarginGuard.'
    );
    expect(sixth.body.userQuota.remaining).toBe(0);
    // Provider was NEVER called a 6th time!
    expect(fetchMock).toHaveBeenCalledTimes(5);
  });

  it('enforces Mode Demo 2 RPM rate limit and returns 429 DEMO_RATE_LIMITED with Retry-After', async () => {
    const fetchMock = vi.fn(geminiOkResponse());
    const adapter = new GeminiAdapter({
      apiKey: 'test-key-rpm',
      model: 'gemini-2.5-flash',
      enabled: true,
      providerMode: 'gemini',
      timeoutMs: 5000,
      fetchFn: fetchMock,
    });

    const { app } = createApp({
      env: loadEnv({ AI_DATA_POLICY: 'demo_only', DEMO_SESSION_SECRET: 'rpm-test-secret-1234567890' }),
      aiAdapter: adapter,
      supabaseService: createDisabledSupabase(),
      aiDemoQuotaTracker: new AiDailyUserQuotaTracker({ dailyLimit: 5 }),
      demoRpmLimiter: new DemoAiRpmLimiter({ maxPerSessionRpm: 2 }),
      demoGlobalRpdTracker: new DemoGlobalRpdTracker({ dailyLimit: 50 }),
      separateDemoQuota: true,
    });

    const h = await request(app).get('/api/ai/health?mode=demo');
    const token = String(h.headers['x-mg-demo-session'] ?? '');

    const r1 = await request(app)
      .post('/api/ai/analyze')
      .set('X-MG-Demo-Session', token)
      .send(makeDemoReq('demo-putra', 'Pertanyaan RPM pertama?'));
    expect(r1.status).toBe(200);
    expect(r1.body.mode).toBe('ai_live');

    const r2 = await request(app)
      .post('/api/ai/analyze')
      .set('X-MG-Demo-Session', token)
      .send(makeDemoReq('demo-putra', 'Pertanyaan RPM kedua?'));
    expect(r2.status).toBe(200);
    expect(r2.body.mode).toBe('ai_live');

    const r3 = await request(app)
      .post('/api/ai/analyze')
      .set('X-MG-Demo-Session', token)
      .send(makeDemoReq('demo-putra', 'Pertanyaan RPM ketiga yang melampaui 2 RPM?'));
    expect(r3.status).toBe(429);
    expect(r3.body.error.code).toBe('DEMO_RATE_LIMITED');
    expect(Number(r3.headers['retry-after'])).toBeGreaterThanOrEqual(1);
    expect(fetchMock).toHaveBeenCalledTimes(2);
  });

  it('enforces global Demo RPD cap across separate incognito sessions and prevents cookieless bypass', async () => {
    const fetchMock = vi.fn(geminiOkResponse());
    const adapter = new GeminiAdapter({
      apiKey: 'test-key-global',
      model: 'gemini-2.5-flash',
      enabled: true,
      providerMode: 'gemini',
      timeoutMs: 5000,
      fetchFn: fetchMock,
    });

    const { app } = createApp({
      env: loadEnv({ AI_DATA_POLICY: 'demo_only', DEMO_SESSION_SECRET: 'global-rpd-secret-123456' }),
      aiAdapter: adapter,
      supabaseService: createDisabledSupabase(),
      aiDemoQuotaTracker: new AiDailyUserQuotaTracker({ dailyLimit: 5 }),
      demoRpmLimiter: new DemoAiRpmLimiter({ maxPerSessionRpm: 20, maxPerIpRpm: 50 }),
      // Simulate tight global Demo RPD limit = 3 across all incognito sessions
      demoGlobalRpdTracker: new DemoGlobalRpdTracker({ dailyLimit: 3 }),
      separateDemoQuota: true,
    });

    // Session 1 uses 2 requests
    const h1 = await request(app).get('/api/ai/health?mode=demo');
    const tok1 = String(h1.headers['x-mg-demo-session'] ?? '');
    for (let i = 1; i <= 2; i++) {
      const r = await request(app)
        .post('/api/ai/analyze')
        .set('X-MG-Demo-Session', tok1)
        .send(makeDemoReq('demo-putra', `Incognito sesi 1 tanya ${i}`));
      expect(r.body.mode).toBe('ai_live');
    }

    // Fresh incognito Session 2 gets 1 request (reaches global cap = 3), then next is blocked globally!
    const h2 = await request(app).get('/api/ai/health?mode=demo');
    const tok2 = String(h2.headers['x-mg-demo-session'] ?? '');
    expect(tok2).not.toBe(tok1);

    const r3 = await request(app)
      .post('/api/ai/analyze')
      .set('X-MG-Demo-Session', tok2)
      .send(makeDemoReq('demo-rani', 'Incognito sesi 2 tanya 1 (ke-3 global)'));
    expect(r3.body.mode).toBe('ai_live');

    const r4 = await request(app)
      .post('/api/ai/analyze')
      .set('X-MG-Demo-Session', tok2)
      .send(makeDemoReq('demo-rani', 'Incognito sesi 2 tanya 2 (melebihi global RPD)'));
    expect(r4.status).toBe(200);
    expect(r4.body.mode).toBe('rule_fallback');
    expect(r4.body.quotaExhausted).toBe(true);
    expect(r4.body.demoGlobalQuotaExhausted).toBe(true);
    expect(fetchMock).toHaveBeenCalledTimes(3);
  });

  it('prevents concurrent race condition from bypassing remaining=1 Demo quota', async () => {
    const fetchMock = vi.fn(geminiOkResponse(40));
    const adapter = new GeminiAdapter({
      apiKey: 'test-key-race',
      model: 'gemini-2.5-flash',
      enabled: true,
      providerMode: 'gemini',
      timeoutMs: 5000,
      fetchFn: fetchMock,
    });

    const { app } = createApp({
      env: loadEnv({ AI_DATA_POLICY: 'demo_only', DEMO_SESSION_SECRET: 'race-secret-1234567890' }),
      aiAdapter: adapter,
      supabaseService: createDisabledSupabase(),
      aiDemoQuotaTracker: new AiDailyUserQuotaTracker({ dailyLimit: 1 }),
      demoRpmLimiter: new DemoAiRpmLimiter({ maxPerSessionRpm: 10, maxPerIpRpm: 20 }),
      demoGlobalRpdTracker: new DemoGlobalRpdTracker({ dailyLimit: 10 }),
      separateDemoQuota: true,
    });

    const h = await request(app).get('/api/ai/health?mode=demo');
    const token = String(h.headers['x-mg-demo-session'] ?? '');

    // Fire 2 DIFFERENT questions concurrently when limit=1
    const [a, b] = await Promise.all([
      request(app)
        .post('/api/ai/analyze')
        .set('X-MG-Demo-Session', token)
        .send(makeDemoReq('demo-putra', 'Concurrent pertanyaan A?')),
      request(app)
        .post('/api/ai/analyze')
        .set('X-MG-Demo-Session', token)
        .send(makeDemoReq('demo-putra', 'Concurrent pertanyaan B?')),
    ]);

    const modes = [a.body.mode, b.body.mode].sort();
    expect(modes).toEqual(['ai_live', 'rule_fallback']);
    expect([a.body.quotaExhausted, b.body.quotaExhausted].filter(Boolean)).toHaveLength(1);
    expect(fetchMock).toHaveBeenCalledTimes(1);
  });

  it('resets Mode Demo quota cleanly at 00.00 WIB (Asia/Jakarta) and keeps account quota strictly separate', async () => {
    // 2026-12-07 23:55 WIB = 2026-12-07T16:55:00Z
    let fakeNowMs = Date.parse('2026-12-07T16:55:00.000Z');
    const nowFn = () => fakeNowMs;

    const fetchMock = vi.fn(geminiOkResponse());
    const adapter = new GeminiAdapter({
      apiKey: 'test-key-wib',
      model: 'gemini-2.5-flash',
      enabled: true,
      providerMode: 'gemini',
      timeoutMs: 5000,
      fetchFn: fetchMock,
    });

    const userQuotaTracker = new AiDailyUserQuotaTracker({ dailyLimit: 20, nowFn });
    const demoQuotaTracker = new AiDailyUserQuotaTracker({ dailyLimit: 1, nowFn });
    const demoGlobalRpdTracker = new DemoGlobalRpdTracker({ dailyLimit: 1, nowFn });

    const { app } = createApp({
      env: loadEnv({ AI_DATA_POLICY: 'production', DEMO_SESSION_SECRET: 'wib-secret-1234567890' }),
      aiAdapter: adapter,
      supabaseService: createDisabledSupabase(),
      aiUserQuotaTracker: userQuotaTracker,
      aiDemoQuotaTracker: demoQuotaTracker,
      demoRpmLimiter: new DemoAiRpmLimiter({ maxPerSessionRpm: 20, maxPerIpRpm: 40, nowFn }),
      demoGlobalRpdTracker,
      separateDemoQuota: true,
      verifyUserOverride: async (tok) => (tok === JWT_A ? USER_A : null),
    });

    const h = await request(app).get('/api/ai/health?mode=demo');
    const demoTok = String(h.headers['x-mg-demo-session'] ?? '');

    // Consume Demo limit (1/1) at 23:55 WIB
    const d1 = await request(app)
      .post('/api/ai/analyze')
      .set('X-MG-Demo-Session', demoTok)
      .send(makeDemoReq('demo-putra', 'Pertanyaan sebelum tengah malam WIB?'));
    expect(d1.body.mode).toBe('ai_live');
    expect(d1.body.userQuota.remaining).toBe(0);

    // Account quota for USER_A is completely untouched (still 20 remaining!)
    const accHealth = await request(app)
      .get('/api/ai/health')
      .set('Authorization', `Bearer ${JWT_A}`);
    expect(accHealth.body.userQuota).toMatchObject({
      used: 0,
      limit: 20,
      remaining: 20,
      scope: 'authenticated_account',
    });

    // Advance clock 10 minutes -> 2026-12-08 00:05 WIB (new Jakarta day!)
    fakeNowMs = Date.parse('2026-12-07T17:05:00.000Z');
    const dAfterMidnight = await request(app)
      .post('/api/ai/analyze')
      .set('X-MG-Demo-Session', demoTok)
      .send(makeDemoReq('demo-putra', 'Pertanyaan setelah 00.00 WIB?'));
    expect(dAfterMidnight.body.mode).toBe('ai_live');
    expect(dAfterMidnight.body.userQuota.used).toBe(1);
    expect(dAfterMidnight.body.userQuota.dayKey).toBe('2026-12-08');
  });

  it('blocks visitor PII in Mode Demo with 0 outbound calls and forces canonical server-authored demo profile metadata', async () => {
    const capturedPrompts: string[] = [];
    const fetchMock = vi.fn(async (_url: string | URL | Request, init?: RequestInit) => {
      capturedPrompts.push(String(init?.body ?? ''));
      return geminiOkResponse()();
    });
    const adapter = new GeminiAdapter({
      apiKey: 'test-key-pii',
      model: 'gemini-2.5-flash',
      enabled: true,
      providerMode: 'gemini',
      timeoutMs: 5000,
      fetchFn: fetchMock,
    });

    const { app } = createApp({
      env: loadEnv({ AI_DATA_POLICY: 'demo_only', DEMO_SESSION_SECRET: 'pii-secret-1234567890' }),
      aiAdapter: adapter,
      supabaseService: createDisabledSupabase(),
      aiCache: new AiResponseCache(),
      demoRpmLimiter: new DemoAiRpmLimiter({ maxPerSessionRpm: 10 }),
      separateDemoQuota: true,
    });

    // 1. Visitor tries to send personal phone/email/NIK in Mode Demo -> blocked before provider call!
    const piiRes = await request(app)
      .post('/api/ai/analyze')
      .send(
        makeDemoReq(
          'demo-putra',
          'Tolong hubungi saya di 081234567890 atau budi.owner@gmail.com NIK 3174012345678901'
        )
      );
    expect(piiRes.status).toBe(200);
    expect(piiRes.body.mode).toBe('rule_fallback');
    expect(piiRes.body.localPrivacyRestricted).toBe(true);
    expect(fetchMock).toHaveBeenCalledTimes(0);

    // 2. Client tampers with Demo businessName trying to inject private brand name -> server replaces with canonical synthetic label
    const cleanRes = await request(app)
      .post('/api/ai/analyze')
      .send(
        makeDemoReq('demo-putra', 'Berapa margin produk utama?', {
          businessName: 'PT Rahasia Pribadi Asli 081299998888',
          businessType: 'Bisnis Pribadi Asli',
        })
      );
    expect(cleanRes.status).toBe(200);
    expect(cleanRes.body.mode).toBe('ai_live');
    expect(fetchMock).toHaveBeenCalledTimes(1);
    expect(capturedPrompts[0]).not.toContain('PT Rahasia Pribadi Asli');
    expect(capturedPrompts[0]).not.toContain('081299998888');
    expect(capturedPrompts[0]).toContain('Mi Ayam Putra (Demo)');
  });

  it('persists and reads back DB-backed Mode Demo quota (ai_demo_session_usage) AND Google account quota (ai_daily_usage) on GET /api/ai/health after POST /api/ai/analyze', async () => {
    const fetchMock = vi.fn(geminiOkResponse());
    const adapter = new GeminiAdapter({
      apiKey: 'test-key-db-sync',
      model: 'gemini-2.5-flash',
      enabled: true,
      providerMode: 'gemini',
      timeoutMs: 5000,
      fetchFn: fetchMock,
    });

    // Simulate live Supabase admin RPCs & table reads for BOTH ai_demo_session_usage & ai_daily_usage
    const demoDb = new Map<string, number>();
    const userDb = new Map<string, number>();
    const resMap = new Map<string, string>();

    const dbSupabase: SupabaseBackendService = {
      configured: true,
      adminConfigured: true,
      verifyAccessToken: async (tok) => (tok === JWT_A ? USER_A : null),
      verifyBusinessOwnership: async (uid, bid) => uid === USER_A.id && bid === BIZ_A,
      getAiExternalConsent: async () => true,
      getUserDailyUsage: async (userId, dayKey, dailyLimit) => {
        const used = userDb.get(`${userId}:${dayKey}`) ?? 0;
        return { used, limit: dailyLimit, remaining: Math.max(0, dailyLimit - used) };
      },
      reserveUserQuota: async (userId, dayKey, dailyLimit) => {
        const key = `${userId}:${dayKey}`;
        const used = userDb.get(key) ?? 0;
        if (used >= dailyLimit) {
          return { allowed: false, reservationId: null, used, limit: dailyLimit, remaining: 0 };
        }
        const reservationId = `res-${Date.now()}-${Math.random()}`;
        resMap.set(reservationId, key);
        return { allowed: true, reservationId, used, limit: dailyLimit, remaining: dailyLimit - used };
      },
      finalizeUserQuota: async (reservationId, commit) => {
        const key = resMap.get(reservationId);
        if (!key) return null;
        const next = (userDb.get(key) ?? 0) + (commit ? 1 : 0);
        userDb.set(key, next);
        return { used: next, limit: 20, remaining: Math.max(0, 20 - next) };
      },
      getDemoDailyUsage: async (sessionHash, dayKey, dailyLimit) => {
        const used = demoDb.get(`${sessionHash}:${dayKey}`) ?? 0;
        return { used, limit: dailyLimit, remaining: Math.max(0, dailyLimit - used) };
      },
      reserveDemoQuota: async (sessionHash, dayKey, dailyLimit) => {
        const used = demoDb.get(`${sessionHash}:${dayKey}`) ?? 0;
        if (used >= dailyLimit) {
          return { allowed: false, used, limit: dailyLimit, remaining: 0 };
        }
        return { allowed: true, used, limit: dailyLimit, remaining: dailyLimit - used };
      },
      finalizeDemoQuota: async (sessionHash, dayKey, commit) => {
        const key = `${sessionHash}:${dayKey}`;
        const next = (demoDb.get(key) ?? 0) + (commit ? 1 : 0);
        demoDb.set(key, next);
        return { used: next, limit: 5, remaining: Math.max(0, 5 - next) };
      },
      checkGlobalBucket: async () => null,
      verifyEmailAndDeleteUser: async () => ({ ok: true }),
    };

    const { app } = createApp({
      env: loadEnv({ AI_DATA_POLICY: 'production', DEMO_SESSION_SECRET: 'db-sync-secret-123456' }),
      aiAdapter: adapter,
      supabaseService: dbSupabase,
      demoRpmLimiter: new DemoAiRpmLimiter({ maxPerSessionRpm: 10 }),
      separateDemoQuota: true,
    });

    // 1. Mode Demo: health -> analyze -> health MUST keep used=1, remaining=4 (never overwrite back to 0/5!)
    const hDemo1 = await request(app).get('/api/ai/health?mode=demo');
    const demoTok = String(hDemo1.headers['x-mg-demo-session'] ?? '');
    expect(hDemo1.body.userQuota).toMatchObject({ used: 0, limit: 5, remaining: 5, scope: 'demo_session' });

    const aDemo = await request(app)
      .post('/api/ai/analyze')
      .set('X-MG-Demo-Session', demoTok)
      .send(makeDemoReq('demo-putra', 'Uji sinkronisasi DB quota demo?'));
    expect(aDemo.body.mode).toBe('ai_live');
    expect(aDemo.body.userQuota).toMatchObject({ used: 1, limit: 5, remaining: 4, scope: 'demo_session' });

    const hDemo2 = await request(app)
      .get('/api/ai/health?mode=demo')
      .set('X-MG-Demo-Session', demoTok);
    expect(hDemo2.body.userQuota).toMatchObject({ used: 1, limit: 5, remaining: 4, scope: 'demo_session' });

    // 2. Google Account (production policy + consent): analyze -> health MUST keep used=1, remaining=19!
    const aUser = await request(app)
      .post('/api/ai/analyze')
      .set('Authorization', `Bearer ${JWT_A}`)
      .set('X-MG-Consent-Ai', 'true')
      .send({
        ...makeDemoReq('demo-putra', 'Bagaimana margin usaha saya bulan ini?'),
        context: {
          ...makeDemoReq('demo-putra', 'Bagaimana margin usaha saya bulan ini?').context,
          businessId: BIZ_A,
          businessName: 'Warung User A',
          mode: 'local',
        },
      });
    expect(aUser.body.mode).toBe('ai_live');
    expect(aUser.body.userQuota).toMatchObject({
      used: 1,
      limit: 20,
      remaining: 19,
      scope: 'authenticated_account',
    });

    const hUser = await request(app)
      .get('/api/ai/health?mode=local')
      .set('Authorization', `Bearer ${JWT_A}`);
    expect(hUser.body.userQuota).toMatchObject({
      used: 1,
      limit: 20,
      remaining: 19,
      scope: 'authenticated_account',
    });
  });
});

describe('Phase 3.1 — Web Push Security, SSRF Protection, Notifications API & Cron Worker (Section 4–7, 15E)', () => {
  it('validates trusted browser Web Push endpoints and blocks SSRF/HTTP/IP/untrusted domains', () => {
    expect(validatePushEndpointUrl('https://fcm.googleapis.com/fcm/send/abc1234567890abcdef').ok).toBe(true);
    expect(
      validatePushEndpointUrl('https://updates.push.services.mozilla.com/wpush/v2/abcdef1234567890').ok
    ).toBe(true);
    expect(validatePushEndpointUrl('https://web.push.apple.com/QAbcdef1234567890123456').ok).toBe(true);
    expect(
      validatePushEndpointUrl('https://wns2-sg2p.notify.windows.com/w/?token=abcdef1234567890').ok
    ).toBe(true);

    // Reject SSRF & insecure schemes
    expect(validatePushEndpointUrl('http://fcm.googleapis.com/fcm/send/abc1234567890').ok).toBe(false);
    expect(validatePushEndpointUrl('https://169.254.169.254/latest/meta-data/iam').ok).toBe(false);
    expect(validatePushEndpointUrl('https://127.0.0.1/internal-webhook-push').ok).toBe(false);
    expect(validatePushEndpointUrl('https://localhost/internal-webhook-push').ok).toBe(false);
    expect(validatePushEndpointUrl('https://evil.example.com/steal-vapid-jwt').ok).toBe(false);
    expect(validatePushEndpointUrl('https://fcm.googleapis.com:8443/fcm/send/abc1234567890').ok).toBe(false);
    expect(validatePushEndpointUrl('https://user:pass@fcm.googleapis.com/fcm/send/abc1234567890').ok).toBe(false);
  });

  it('sanitizes lock-screen push payloads so Rp amounts, emails, JWTs, and open redirects never leak', () => {
    const sanitized = sanitizeLockScreenPushPayload({
      title: 'Omzet Rp15.500.000 turun untuk owner@warung.id',
      body: 'Token eyJhbGciOiJIUzI1NiJ9.eyJzdWIiOiIxMjM0NTY3ODkwIn0.abc1234567890 Rp 45.000',
      url: 'https://evil.example.com/phish',
      tag: 'mg-test',
      category: 'margin_risk',
    });
    expect(sanitized.title).not.toContain('Rp15.500.000');
    expect(sanitized.title).not.toContain('owner@warung.id');
    expect(sanitized.body).not.toContain('eyJhbGci');
    expect(sanitized.body).not.toContain('Rp 45.000');
    expect(sanitized.url).toBe('/app/risiko');
  });

  it('enforces auth, business ownership, SSRF rejection, shared-device cross-account isolation, test notification & read states', async () => {
    const store = new InMemoryNotificationStore();
    const sentPushes: Array<{ endpoint: string; payload: PrivacySafePushPayload }> = [];

    const { app } = createApp({
      notificationStore: store,
      supabaseService: createDisabledSupabase(),
      pushDispatcher: createWebPushDispatcher({
        publicKey: 'BEl62iUYgUivxIkv69yViEuiBIa-Ib9-SkvMeAtA3LFgDzkrxZJjSgSnfckjBJuBkr3qBUYIHBQFLXYp5Nksh8U',
        privateKey: 'mock-private',
        subject: 'mailto:test@marginguard.app',
        sendOverride: async (target, payload) => {
          sentPushes.push({ endpoint: target.endpoint, payload });
          return { status: 'sent', httpStatus: 201 };
        },
      }),
      verifyUserOverride: async (tok) => (tok === JWT_A ? USER_A : tok === JWT_B ? USER_B : null),
      verifyBusinessOwnershipOverride: async (uid, bid) =>
        (uid === USER_A.id && bid === BIZ_A) || (uid === USER_B.id && bid === BIZ_B),
    });

    // Public config exposes ONLY public key (never private)
    const cfgRes = await request(app).get('/api/notifications/config');
    expect(cfgRes.status).toBe(200);
    expect(cfgRes.headers['cache-control']).toBe('no-store, private');
    expect(cfgRes.body.pushConfigured).toBe(true);
    expect(cfgRes.body.vapidPublicKey).toContain('BEl62iUY');
    expect(JSON.stringify(cfgRes.body)).not.toContain('mock-private');

    // Unauthenticated access rejected
    const unauth = await request(app).get(`/api/notifications?businessId=${BIZ_A}`);
    expect(unauth.status).toBe(401);

    // Cross-account IDOR rejected (User B cannot access Business A!)
    const idor = await request(app)
      .get(`/api/notifications?businessId=${BIZ_A}`)
      .set('Authorization', `Bearer ${JWT_B}`);
    expect(idor.status).toBe(403);
    expect(idor.body.error.code).toBe('FORBIDDEN_BUSINESS_ACCESS');

    // SSRF push endpoint rejected
    const ssrfRes = await request(app)
      .post('/api/notifications/subscriptions')
      .set('Authorization', `Bearer ${JWT_A}`)
      .send({
        businessId: BIZ_A,
        subscription: {
          endpoint: 'https://169.254.169.254/latest/meta-data/token',
          keys: { p256dh: 'B'.repeat(40), auth: 'A'.repeat(20) },
        },
        platform: 'desktop',
      });
    expect(ssrfRes.status).toBe(400);
    expect(ssrfRes.body.error.code).toBe('INVALID_PUSH_ENDPOINT');

    // Valid push subscription for User A
    const sharedEndpoint = 'https://fcm.googleapis.com/fcm/send/shared-device-token-1234567890';
    const subA = await request(app)
      .post('/api/notifications/subscriptions')
      .set('Authorization', `Bearer ${JWT_A}`)
      .send({
        businessId: BIZ_A,
        subscription: {
          endpoint: sharedEndpoint,
          keys: { p256dh: 'B'.repeat(40), auth: 'A'.repeat(20) },
        },
        platform: 'android',
      });
    expect(subA.status).toBe(201);

    // Send test notification -> stored in feed + dispatched privacy-safe push
    const testRes = await request(app)
      .post('/api/notifications/test')
      .set('Authorization', `Bearer ${JWT_A}`)
      .send({ businessId: BIZ_A });
    expect(testRes.status).toBe(200);
    expect(testRes.body.delivery.sent).toBe(1);
    expect(sentPushes).toHaveLength(1);
    expect(sentPushes[0]?.payload.title).toContain('Notifikasi Percobaan');
    expect(sentPushes[0]?.payload.body).not.toMatch(/\bRp\s*\d/);

    // Feed shows 1 unread -> mark all read -> unread becomes 0
    const feed1 = await request(app)
      .get(`/api/notifications?businessId=${BIZ_A}`)
      .set('Authorization', `Bearer ${JWT_A}`);
    expect(feed1.status).toBe(200);
    expect(feed1.body.unreadCount).toBe(1);

    const markAll = await request(app)
      .post('/api/notifications/read-all')
      .set('Authorization', `Bearer ${JWT_A}`)
      .send({ businessId: BIZ_A });
    expect(markAll.status).toBe(200);
    expect(markAll.body.marked).toBe(1);

    const feed2 = await request(app)
      .get(`/api/notifications?businessId=${BIZ_A}`)
      .set('Authorization', `Bearer ${JWT_A}`);
    expect(feed2.body.unreadCount).toBe(0);

    // Shared-device isolation: User B subscribes on the SAME browser endpoint -> User A's subscription auto-deactivated!
    const subB = await request(app)
      .post('/api/notifications/subscriptions')
      .set('Authorization', `Bearer ${JWT_B}`)
      .send({
        businessId: BIZ_B,
        subscription: {
          endpoint: sharedEndpoint,
          keys: { p256dh: 'C'.repeat(40), auth: 'D'.repeat(20) },
        },
        platform: 'android',
      });
    expect(subB.status).toBe(201);

    const activeSubsA = await store.listActiveSubscriptions(USER_A.id, BIZ_A);
    const activeSubsB = await store.listActiveSubscriptions(USER_B.id, BIZ_B);
    expect(activeSubsA).toHaveLength(0);
    expect(activeSubsB).toHaveLength(1);

    // User B unsubscribes cleanly
    const unsubB = await request(app)
      .delete('/api/notifications/subscriptions')
      .set('Authorization', `Bearer ${JWT_B}`)
      .send({ endpoint: sharedEndpoint });
    expect(unsubB.status).toBe(200);
    expect(unsubB.body.deactivated).toBe(1);
  });

  it('protects POST /api/cron/price-alerts with CRON_SECRET, uses shared PIHPS cache, deduplicates alerts, cleans expired 410 subscriptions, and emits privacy-safe push payloads', async () => {
    const store = new InMemoryNotificationStore();
    const nowIso = '2026-12-08T08:00:00+07:00';
    const nowMs = Date.parse(nowIso);

    // Seed TWO real businesses in the SAME province monitoring the SAME commodity (com_7 = Cabai Rawit)
    const makeMonitoredBiz = (userId: string, businessId: string, name: string): MonitoredBusinessSnapshot => ({
      businessId,
      userId,
      businessName: name,
      referenceRegionKey: 'prov:14',
      referenceRegionName: 'Jawa Tengah',
      priceAlertThresholdPct: 5,
      targetMarginPct: 45,
      preferences: {
        userId,
        businessId,
        pushEnabled: true,
        priceAlertEnabled: true,
        hppRiskEnabled: true,
        marginRiskEnabled: true,
        cooldownHours: 12,
        updatedAt: nowIso,
      },
      ingredients: [
        {
          id: `ing-${businessId}`,
          name: 'Cabai Rawit Merah',
          baseUnit: 'kg',
          commodityId: 'com_7',
          commodityLabel: 'Cabai Rawit Merah',
          latestActualUnitPriceRp: 40000,
        },
      ],
      products: [
        {
          id: `prod-${businessId}`,
          name: 'Ayam Geprek Pedas',
          sellingPriceRp: 12000,
          pricingMode: 'portion',
          batchYield: 1,
          extraProductionCostRp: 4000,
          targetMarginPct: 45,
          recipeItems: [{ ingredientId: `ing-${businessId}`, quantity: 70, unit: 'g' }],
        },
      ],
    });

    store.monitoredBusinesses = [
      makeMonitoredBiz(USER_A.id, BIZ_A, 'Warung User A'),
      makeMonitoredBiz(USER_B.id, BIZ_B, 'Warung User B'),
    ];

    const epA = 'https://fcm.googleapis.com/fcm/send/user-a-active-device-123456';
    const epBExpired = 'https://updates.push.services.mozilla.com/wpush/v2/user-b-expired-410';

    await store.upsertSubscription({
      userId: USER_A.id,
      businessId: BIZ_A,
      endpoint: epA,
      endpointHash: 'hash-a',
      p256dh: 'B'.repeat(40),
      authSecret: 'A'.repeat(20),
      userAgent: 'Chrome Android',
      platform: 'android',
    });
    await store.upsertSubscription({
      userId: USER_B.id,
      businessId: BIZ_B,
      endpoint: epBExpired,
      endpointHash: 'hash-b',
      p256dh: 'C'.repeat(40),
      authSecret: 'D'.repeat(20),
      userAgent: 'Firefox Desktop',
      platform: 'desktop',
    });

    // Mock FoodPriceAdapter with +30% price spike on com_7 in prov:14
    const foodPriceAdapter = new FoodPriceAdapter({
      baseUrl: 'https://mock.pihps.local',
      timeoutMs: 5000,
    });
    const getHistorySpy = vi.spyOn(foodPriceAdapter, 'getHistory').mockResolvedValue({
      data: [
        {
          provider: 'pihps_aggregator',
          commodityId: 'com_7',
          commodityLabel: 'Cabai Rawit Merah',
          regionKey: 'prov:14',
          regionName: 'Jawa Tengah',
          regionLevel: 'province',
          marketType: 'pasar_tradisional',
          unit: 'Rp/kg',
          priceRp: 50000,
          observedDate: '2026-12-06',
          fetchedAt: nowIso,
          provenance: 'live',
          valid: true,
        },
        {
          provider: 'pihps_aggregator',
          commodityId: 'com_7',
          commodityLabel: 'Cabai Rawit Merah',
          regionKey: 'prov:14',
          regionName: 'Jawa Tengah',
          regionLevel: 'province',
          marketType: 'pasar_tradisional',
          unit: 'Rp/kg',
          priceRp: 65000,
          observedDate: '2026-12-07',
          fetchedAt: nowIso,
          provenance: 'live',
          valid: true,
        },
      ],
      meta: {
        source: 'PIHPS BI',
        marketType: 'pasar_tradisional',
        fetchedAt: nowIso,
        observedAt: '2026-12-07',
        status: 'live_fresh',
      },
    });

    const dispatchedPayloads: PrivacySafePushPayload[] = [];
    const cronSecret = 'super-strong-cron-secret-value-2026';

    const { app } = createApp({
      notificationStore: store,
      supabaseService: createDisabledSupabase(),
      foodPriceAdapter,
      cronSecret,
      cronNowFn: () => nowMs,
      pushDispatcher: createWebPushDispatcher({
        publicKey: 'BEl62iUYgUivxIkv69yViEuiBIa-Ib9-SkvMeAtA3LFgDzkrxZJjSgSnfckjBJuBkr3qBUYIHBQFLXYp5Nksh8U',
        privateKey: 'mock-priv',
        subject: 'mailto:cron@marginguard.app',
        sendOverride: async (target, payload) => {
          dispatchedPayloads.push(payload);
          if (target.endpoint === epBExpired) {
            return { status: 'expired', httpStatus: 410, errorCode: 'SUBSCRIPTION_EXPIRED_410' };
          }
          return { status: 'sent', httpStatus: 201 };
        },
      }),
    });

    // 1. Missing/wrong CRON_SECRET -> 401
    const badCron = await request(app).post('/api/cron/price-alerts').set('X-Cron-Secret', 'wrong');
    expect(badCron.status).toBe(401);

    // 2. Unconfigured CRON_SECRET -> fail-closed 503
    const unconfiguredApp = createApp({
      notificationStore: store,
      supabaseService: createDisabledSupabase(),
      cronSecret: '',
    }).app;
    const unconfRes = await request(unconfiguredApp).post('/api/cron/price-alerts');
    expect(unconfRes.status).toBe(503);
    expect(unconfRes.body.error.code).toBe('CRON_NOT_CONFIGURED');

    // 3. Valid CRON_SECRET executes job with SHARED market price fetch (ONLY 1 upstream fetch for 2 businesses!)
    const run1 = await request(app)
      .post('/api/cron/price-alerts')
      .set('X-Cron-Secret', cronSecret);
    expect(run1.status).toBe(200);
    expect(run1.headers['cache-control']).toBe('no-store, private');
    expect(getHistorySpy).toHaveBeenCalledTimes(1);
    expect(run1.body.summary.businessesEvaluated).toBe(2);
    expect(run1.body.summary.uniqueMarketPairsFetched).toBe(1);
    // Each business has 3 categories: ingredient_price + hpp_risk + margin_risk = 6 total notifications
    expect(run1.body.summary.notificationsCreated).toBe(6);
    expect(run1.body.summary.pushSent).toBe(3); // User A gets 3 pushes
    expect(run1.body.summary.pushExpiredCleaned).toBeGreaterThanOrEqual(1); // User B expired 410 cleaned!

    // Verify User B's expired subscription was auto-deactivated
    const subsBAfter = await store.listActiveSubscriptions(USER_B.id, BIZ_B);
    expect(subsBAfter).toHaveLength(0);

    // Verify ALL dispatched push payloads are lock-screen privacy-safe (ZERO Rp figures or business names!)
    for (const payload of dispatchedPayloads) {
      expect(payload.title).not.toMatch(/Rp\s*\d/);
      expect(payload.body).not.toMatch(/Rp\s*\d/);
      expect(payload.body).not.toContain('Warung User A');
      expect(payload.body).not.toContain('Warung User B');
      expect(payload.url).toBe('/app/risiko');
    }

    // 4. Re-running cron immediately hits cooldown -> ZERO duplicate notifications & ZERO duplicate pushes!
    const run2 = await request(app)
      .post('/api/cron/price-alerts')
      .set('X-Cron-Secret', cronSecret);
    expect(run2.status).toBe(200);
    expect(run2.body.summary.notificationsCreated).toBe(0);
    expect(run2.body.summary.notificationsCooldownSkipped).toBe(6);
    expect(run2.body.summary.pushSent).toBe(0);
  });
});
