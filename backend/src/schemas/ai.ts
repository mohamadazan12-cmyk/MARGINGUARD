import { z } from 'zod';

export const AiAnalysisKindSchema = z.enum([
  'risk_explanation',
  'health_analysis',
  'scenario_comparison',
  'general_qa',
]);

export type AiAnalysisKind = z.infer<typeof AiAnalysisKindSchema>;

export const AiConversationTurnSchema = z.object({
  role: z.enum(['user', 'assistant']),
  content: z.string().trim().min(1).max(500),
});

export type AiConversationTurn = z.infer<typeof AiConversationTurnSchema>;

export const AiMetricItemSchema = z.object({
  id: z.string().trim().min(1).max(64).regex(/^[a-zA-Z0-9_.-]+$/),
  label: z.string().trim().min(1).max(120),
  value: z.union([z.number().finite(), z.string().max(80), z.null()]),
  unit: z.string().trim().min(1).max(40),
  basis: z.enum(['actual', 'projected', 'reference', 'simulation']).optional(),
});

export const AiProductSummarySchema = z.object({
  id: z.string().trim().min(1).max(64),
  name: z.string().trim().min(1).max(100),
  sellingPriceRp: z.number().finite().nonnegative(),
  hppRp: z.number().finite().nonnegative().nullable(),
  marginPct: z.number().finite().nullable(),
  assumedDailyVolume: z.number().int().nonnegative().nullable().optional(),
  coveragePct: z.number().finite().nullable().optional(),
  status: z.enum(['complete', 'incomplete']),
});

export const AiIngredientSummarySchema = z.object({
  id: z.string().trim().min(1).max(64),
  name: z.string().trim().min(1).max(100),
  actualUnitPriceRp: z.number().finite().nonnegative().nullable(),
  baseUnit: z.string().trim().min(1).max(16),
  mappingType: z.enum(['direct', 'proxy', 'manual']),
  commodityLabel: z.string().trim().max(100).nullable().optional(),
  marketReferencePriceRp: z.number().finite().nonnegative().nullable().optional(),
  marketObservedDate: z.string().max(20).nullable().optional(),
  marketStatus: z.enum(['live', 'cached', 'stale', 'demo_simulation', 'unavailable']).optional(),
});

export const AiRiskSummarySchema = z.object({
  ingredientName: z.string().trim().min(1).max(100),
  alertType: z.enum(['market_reference', 'actual_cost_update']),
  changePct: z.number().finite(),
  productName: z.string().trim().min(1).max(100),
  oldHppRp: z.number().finite().nullable(),
  projectedOrNewHppRp: z.number().finite().nullable(),
  deltaMarginPp: z.number().finite().nullable(),
  dailyProfitDeltaRp: z.number().finite().nullable(),
  trendOnly: z.boolean().optional(),
});

export const AiScenarioSummarySchema = z.object({
  label: z.string().trim().min(1).max(100),
  sellingPriceRp: z.number().finite().nonnegative(),
  baselineSellingPriceRp: z.number().finite().nonnegative().optional(),
  sellingPriceDeltaRp: z.number().finite().optional(),
  hppRp: z.number().finite().nonnegative(),
  baselineHppRp: z.number().finite().nonnegative().optional(),
  hppDeltaRp: z.number().finite().optional(),
  dailyVolume: z.number().int().nonnegative(),
  operatingProfitRp: z.number().finite(),
  baselineOperatingProfitRp: z.number().finite().optional(),
  deltaVsBaselineRp: z.number().finite(),
  dailyOperatingExpenseRp: z.number().finite().nonnegative().optional(),
  grossMarginPct: z.number().finite().nullable(),
  minVolumeToMatchBaseline: z.number().int().nonnegative().nullable(),
  breakEvenVolume: z.number().int().nonnegative().nullable().optional(),
});

export const AiAnalyzeRequestSchema = z.object({
  kind: AiAnalysisKindSchema,
  question: z.string().trim().max(800).optional(),
  conversationHistory: z.array(AiConversationTurnSchema).max(6).optional().default([]),
  context: z.object({
    businessId: z.string().trim().max(80).optional(),
    businessName: z.string().trim().max(100).optional(),
    dataFingerprint: z.string().trim().max(256).optional(),
    entityId: z.string().trim().max(80).optional(),
    period: z.object({
      label: z.string().trim().min(1).max(80),
      startDate: z.string().max(20).optional(),
      endDate: z.string().max(20).optional(),
    }),
    mode: z.enum(['demo', 'local']),
    businessType: z.string().trim().max(60).optional(),
    regionLabel: z.string().trim().max(80).nullable().optional(),
    dataAvailability: z
      .object({
        hasSales: z.boolean(),
        hasProducts: z.boolean(),
        hasMarketData: z.boolean(),
        hasActiveRisks: z.boolean(),
        hasScenarios: z.boolean(),
      })
      .optional(),
    metrics: z.array(AiMetricItemSchema).max(25),
    products: z.array(AiProductSummarySchema).max(10).optional(),
    ingredients: z.array(AiIngredientSummarySchema).max(15).optional(),
    risks: z.array(AiRiskSummarySchema).max(5).optional(),
    scenarios: z.array(AiScenarioSummarySchema).max(4).optional(),
    assumptions: z.array(z.string().trim().min(1).max(200)).max(10).default([]),
    dataWarnings: z.array(z.string().trim().min(1).max(200)).max(10).default([]),
  }),
});

export type AiAnalyzeRequest = z.infer<typeof AiAnalyzeRequestSchema>;

export const AllowedAiActionTypeSchema = z.enum([
  'open_risk',
  'open_ingredients',
  'open_finances',
  'open_scenario',
  'ask_for_data',
]);

export type AllowedAiActionType = z.infer<typeof AllowedAiActionTypeSchema>;

export const AiPrioritySchema = z.enum(['high', 'medium', 'low']);
export const AiSeveritySchema = z.enum(['critical', 'warning', 'info', 'positive']);

export const AiFindingSchema = z.object({
  title: z.string().trim().min(1).max(120).optional(),
  severity: AiSeveritySchema.optional(),
  metricIds: z.array(z.string().trim().min(1).max(64)).min(1).max(6),
  reason: z.string().trim().min(1).max(400),
});

export const AiActionSchema = z.object({
  type: AllowedAiActionTypeSchema,
  label: z.string().trim().min(1).max(100),
  reason: z.string().trim().min(1).max(260),
  priority: AiPrioritySchema.optional(),
});

export const AiModelRawOutputSchema = z.object({
  summary: z.string().trim().min(1).max(700),
  priority: AiPrioritySchema.optional().default('medium'),
  findings: z.array(AiFindingSchema).max(5),
  actions: z.array(AiActionSchema).max(5),
  assumptions: z.array(z.string().trim().min(1).max(240)).max(5),
  limitations: z.array(z.string().trim().min(1).max(240)).max(5),
  suggestedQuestions: z.array(z.string().trim().min(1).max(140)).max(4).optional().default([]),
});

export type AiModelRawOutput = z.infer<typeof AiModelRawOutputSchema>;

export const AiUsageSchema = z.object({
  promptTokens: z.number().int().nonnegative().optional(),
  completionTokens: z.number().int().nonnegative().optional(),
  totalTokens: z.number().int().nonnegative().optional(),
});

export const UserDailyQuotaSchema = z.object({
  used: z.number().int().nonnegative(),
  limit: z.number().int().positive(),
  remaining: z.number().int().nonnegative(),
  resetAtLabel: z.string(),
  timezone: z.literal('Asia/Jakarta'),
  dayKey: z.string(),
  scope: z.enum(['per_device', 'authenticated_account', 'demo_session']),
  scopeNote: z.string(),
});

export const AiAnalyzeResponseSchema = AiModelRawOutputSchema.extend({
  mode: z.enum(['ai_live', 'rule_fallback']),
  provider: z.string().optional(),
  model: z.string().optional(),
  fallbackReason: z.string().optional(),
  quotaExhausted: z.boolean().optional(),
  localPrivacyRestricted: z.boolean().optional(),
  privacyPolicy: z.enum(['demo_only', 'restricted', 'production']).optional(),
  retryAfterSec: z.number().int().positive().optional(),
  latencyMs: z.number().int().nonnegative().optional(),
  cacheHit: z.boolean().optional(),
  upstreamAttempts: z.number().int().nonnegative().optional(),
  usage: AiUsageSchema.optional(),
  userQuota: UserDailyQuotaSchema.optional(),
  generatedAt: z.string(),
});

export type AiAnalyzeResponse = z.infer<typeof AiAnalyzeResponseSchema>;
