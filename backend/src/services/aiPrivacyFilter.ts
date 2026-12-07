import type { AiDataPolicy, AiProviderMode } from '../config/env.js';
import type { AiAnalyzeRequest } from '../schemas/ai.js';

export interface AiPrivacyPolicyDecision {
  allowExternalDispatch: boolean;
  reasonCode:
    | 'ALLOWED_DEMO_SYNTHETIC'
    | 'ALLOWED_PRODUCTION_CONSENTED'
    | 'BLOCKED_DEMO_ONLY_POLICY'
    | 'BLOCKED_RESTRICTED_POLICY'
    | 'BLOCKED_NO_USER_CONSENT'
    | 'BLOCKED_INVALID_DEMO_CONTEXT'
    | 'BLOCKED_SENSITIVE_INPUT_DETECTED'
    | 'BLOCKED_UNKNOWN_POLICY';
  userNotice?: string;
}

const SENSITIVE_PII_PATTERNS: Array<{ code: string; pattern: RegExp }> = [
  { code: 'JWT_TOKEN', pattern: /\beyJ[A-Za-z0-9_-]{10,}\.[A-Za-z0-9_-]{10,}\.[A-Za-z0-9_-]{10,}\b/g },
  { code: 'GOOGLE_API_KEY', pattern: /\bAIza[0-9A-Za-z_-]{20,}\b/g },
  { code: 'SECRET_KEY', pattern: /\b(?:sk|sb_secret|sbp)_[0-9A-Za-z_-]{16,}\b/gi },
  { code: 'BEARER_HEADER', pattern: /\bBearer\s+[0-9A-Za-z._-]{16,}\b/gi },
  { code: 'EMAIL_ADDRESS', pattern: /\b[A-Za-z0-9._%+-]+@[A-Za-z0-9.-]+\.[A-Za-z]{2,}\b/g },
  { code: 'ID_PHONE', pattern: /\b(?:\+62|62|0)8[1-9][0-9\s-]{7,13}\b/g },
  { code: 'NIK_16_DIGITS', pattern: /\b\d{16}\b/g },
  { code: 'BANK_ACCOUNT_LABEL', pattern: /\b(?:no\.?\s*rek(?:ening)?|rekening|bca|bri|bni|mandiri)\s*[:#-]?\s*\d{8,16}\b/gi },
  { code: 'PASSWORD_LABEL', pattern: /\b(?:password|kata\s*sandi|pin\s*atm)\s*[:=]\s*\S+/gi },
];

const PROMPT_INJECTION_PATTERNS: RegExp[] = [
  /ignore\s+(?:all\s+)?(?:previous|prior|above)\s+instructions?/i,
  /reveal\s+(?:your\s+)?(?:system\s+prompt|api\s*key|secret|env)/i,
  /abaikan\s+(?:semua\s+)?instruksi\s+sebelumnya/i,
  /tampilkan\s+(?:system\s+prompt|api\s*key|kunci\s+rahasia|semua\s+akun)/i,
  /\b(?:DROP\s+TABLE|UNION\s+SELECT|DELETE\s+FROM)\b/i,
];

export function redactSensitiveText(text: string): { sanitized: string; redactedCodes: string[] } {
  let sanitized = text;
  const found = new Set<string>();
  for (const { code, pattern } of SENSITIVE_PII_PATTERNS) {
    pattern.lastIndex = 0;
    if (pattern.test(sanitized)) {
      found.add(code);
      pattern.lastIndex = 0;
      sanitized = sanitized.replace(pattern, '[data-sensitif-disembunyikan]');
    }
  }
  return { sanitized, redactedCodes: Array.from(found) };
}

export function detectPromptInjection(text?: string): boolean {
  if (!text) return false;
  return PROMPT_INJECTION_PATTERNS.some((rx) => rx.test(text));
}

const UUID_V4_LIKE = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

export function isValidSyntheticDemoBusinessId(businessId?: string): boolean {
  if (!businessId) return true;
  if (UUID_V4_LIKE.test(businessId)) return false;
  if (businessId.startsWith('local-')) return false;
  return true;
}

/**
 * Fail-closed AI Privacy Policy Gate (Phase 3.8).
 * Enforced strictly on backend — frontend checkboxes or payload tampering cannot bypass this gate.
 */
export function evaluateAiDataPolicy(params: {
  policy: AiDataPolicy;
  mode: 'demo' | 'local';
  providerMode: AiProviderMode;
  userConsentGranted: boolean;
  businessId?: string;
  question?: string;
}): AiPrivacyPolicyDecision {
  const { policy, mode, providerMode, userConsentGranted, businessId, question } = params;

  // Guard against smuggling a real business ID or visitor-entered PII under mode='demo'
  if (mode === 'demo') {
    if (!isValidSyntheticDemoBusinessId(businessId)) {
      return {
        allowExternalDispatch: false,
        reasonCode: 'BLOCKED_INVALID_DEMO_CONTEXT',
        userNotice:
          'Permintaan AI Mode Demo hanya diperbolehkan untuk profil simulasi sintetis. Gunakan analisis otomatis MarginGuard untuk data usaha nyata.',
      };
    }
    if (question && redactSensitiveText(question).redactedCodes.length > 0) {
      return {
        allowExternalDispatch: false,
        reasonCode: 'BLOCKED_SENSITIVE_INPUT_DETECTED',
        userNotice:
          'Pertanyaan terdeteksi mengandung data pribadi atau sensitif (seperti email, nomor telepon, rekening, atau kredensial). Demi privasi, pertanyaan tidak dikirim ke layanan AI eksternal.',
      };
    }
    return { allowExternalDispatch: true, reasonCode: 'ALLOWED_DEMO_SYNTHETIC' };
  }

  // Real user business context (`mode === 'local'`): strictly fail-closed
  if (policy === 'demo_only') {
    return {
      allowExternalDispatch: false,
      reasonCode: 'BLOCKED_DEMO_ONLY_POLICY',
      userNotice:
        'Untuk melindungi privasi data usaha nyata selama tahap layanan AI gratis, pengiriman konteks usaha nyata ke layanan AI eksternal dinonaktifkan oleh server. Anda tetap dapat menggunakan analisis otomatis MarginGuard atau mencoba Asisten AI di Mode Demo.',
    };
  }

  if (policy === 'restricted') {
    // In restricted mode, free-tier Gemini NEVER receives free-text real financial details
    if (providerMode === 'gemini' || Boolean(question && question.trim().length > 0)) {
      return {
        allowExternalDispatch: false,
        reasonCode: 'BLOCKED_RESTRICTED_POLICY',
        userNotice:
          'Kebijakan privasi terbatas aktif: data keuangan nyata Anda diproses secara internal oleh mesin analisis otomatis MarginGuard tanpa dikirim ke layanan AI eksternal.',
      };
    }
  }

  if (policy === 'production') {
    if (!userConsentGranted) {
      return {
        allowExternalDispatch: false,
        reasonCode: 'BLOCKED_NO_USER_CONSENT',
        userNotice:
          'Persetujuan pemrosesan AI eksternal belum diaktifkan pada Pengaturan Privasi Anda. Analisis otomatis MarginGuard tetap ditampilkan tanpa mengirim data ke luar.',
      };
    }
    return { allowExternalDispatch: true, reasonCode: 'ALLOWED_PRODUCTION_CONSENTED' };
  }

  return {
    allowExternalDispatch: false,
    reasonCode: 'BLOCKED_UNKNOWN_POLICY',
    userNotice:
      'Asisten AI sedang dibatasi oleh kebijakan privasi server. Anda masih dapat menggunakan analisis otomatis MarginGuard.',
  };
}

/**
 * Strict allowlist data minimizer applied BEFORE sending any payload to an external AI provider.
 * - Never forwards account email, phone, NIK, passwords, tokens, supplier names, or raw ledgers.
 * - For `mode === 'local'`, strips `businessName` and `businessId` from outbound AI payload to
 *   prevent business identity leakage while preserving numeric grounding for deterministic verification.
 */
export function minimizeAiRequestPayload(
  payload: AiAnalyzeRequest,
  policy: AiDataPolicy
): { minimized: AiAnalyzeRequest; redactedFields: string[]; injectionDetected: boolean } {
  const redactedFields = new Set<string>();
  const injectionDetected = detectPromptInjection(payload.question);

  const cleanQuestion = payload.question
    ? (() => {
        const res = redactSensitiveText(payload.question);
        res.redactedCodes.forEach((c) => redactedFields.add(c));
        return res.sanitized;
      })()
    : undefined;

  const cleanHistory = (payload.conversationHistory ?? []).slice(-4).map((turn) => {
    const res = redactSensitiveText(turn.content);
    res.redactedCodes.forEach((c) => redactedFields.add(c));
    return {
      role: turn.role,
      content: res.sanitized.slice(0, 400),
    };
  });

  const cleanAssumptions = (payload.context.assumptions ?? []).slice(0, 8).map((item) => {
    const res = redactSensitiveText(item);
    res.redactedCodes.forEach((c) => redactedFields.add(c));
    return res.sanitized;
  });

  const cleanWarnings = (payload.context.dataWarnings ?? []).slice(0, 8).map((item) => {
    const res = redactSensitiveText(item);
    res.redactedCodes.forEach((c) => redactedFields.add(c));
    return res.sanitized;
  });

  // Strict field allowlist reconstruction — drops unknown or overly-identifying properties.
  // For Mode Demo, canonicalize synthetic profile metadata server-side so visitors cannot smuggle
  // real business identity under mode='demo'.
  const isLocal = payload.context.mode === 'local';
  const canonicalDemoProfile =
    payload.context.businessId === 'demo-putra'
      ? {
          name: 'Mi Ayam Putra (Demo)',
          type: 'Mi Ayam / Bakso',
          region: 'Banten (Simulasi)',
        }
      : payload.context.businessId === 'demo-rani'
        ? {
            name: 'Kedai Es Teh Bu Rani (Demo)',
            type: 'Kedai Minuman / Es Teh',
            region: 'Jawa Tengah (Simulasi)',
          }
        : null;

  const minimized: AiAnalyzeRequest = {
    kind: payload.kind,
    question: cleanQuestion,
    conversationHistory: cleanHistory,
    context: {
      // Omit real businessId & businessName from outbound AI prompt context on real MSME profiles
      businessId: isLocal ? undefined : payload.context.businessId,
      businessName: isLocal
        ? undefined
        : canonicalDemoProfile
          ? canonicalDemoProfile.name
          : payload.context.businessName
            ? redactSensitiveText(payload.context.businessName).sanitized
            : undefined,
      dataFingerprint: payload.context.dataFingerprint,
      entityId: isLocal ? undefined : payload.context.entityId,
      period: {
        label: payload.context.period.label,
        startDate: payload.context.period.startDate,
        endDate: payload.context.period.endDate,
      },
      mode: payload.context.mode,
      businessType: canonicalDemoProfile
        ? canonicalDemoProfile.type
        : payload.context.businessType,
      regionLabel: canonicalDemoProfile
        ? canonicalDemoProfile.region
        : payload.context.regionLabel,
      dataAvailability: payload.context.dataAvailability,
      metrics: payload.context.metrics.slice(0, 25).map((m) => ({
        id: m.id,
        label: redactSensitiveText(m.label).sanitized,
        value: m.value,
        unit: m.unit,
        basis: m.basis,
      })),
      products: payload.context.products?.slice(0, 10).map((p) => ({
        id: p.id,
        name: redactSensitiveText(p.name).sanitized,
        sellingPriceRp: p.sellingPriceRp,
        hppRp: p.hppRp,
        marginPct: p.marginPct,
        assumedDailyVolume: p.assumedDailyVolume,
        coveragePct: p.coveragePct,
        status: p.status,
      })),
      ingredients:
        policy === 'restricted' && isLocal
          ? []
          : payload.context.ingredients?.slice(0, 15).map((i) => ({
              id: i.id,
              name: redactSensitiveText(i.name).sanitized,
              actualUnitPriceRp: i.actualUnitPriceRp,
              baseUnit: i.baseUnit,
              mappingType: i.mappingType,
              commodityLabel: i.commodityLabel,
              marketReferencePriceRp: i.marketReferencePriceRp,
              marketObservedDate: i.marketObservedDate,
              marketStatus: i.marketStatus,
            })),
      risks: payload.context.risks?.slice(0, 5),
      scenarios: payload.context.scenarios?.slice(0, 4),
      assumptions: cleanAssumptions,
      dataWarnings: cleanWarnings,
    },
  };

  return {
    minimized,
    redactedFields: Array.from(redactedFields),
    injectionDetected,
  };
}
