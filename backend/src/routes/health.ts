import { Router } from 'express';
import { APP_VERSION, type AiDataPolicy } from '../config/env.js';
import type { FoodPriceAdapter } from '../adapters/foodPriceAdapter.js';
import type { AiProviderAdapter } from '../adapters/aiProvider.js';
import type { SupabaseBackendService } from '../services/supabaseAuth.js';

export function createHealthRouter(
  foodPriceAdapter: FoodPriceAdapter,
  aiAdapter: AiProviderAdapter,
  options?: {
    supabaseService?: SupabaseBackendService;
    aiDataPolicy?: AiDataPolicy;
    pushConfigured?: boolean;
    cronConfigured?: boolean;
  }
): Router {
  const router = Router();

  router.get('/', (_req, res) => {
    const aiHealth = aiAdapter.getHealthStatus();
    const marketStatus = foodPriceAdapter.getEndpointStatuses();

    res.json({
      status: 'ok',
      ready: true,
      appVersion: APP_VERSION,
      timestamp: new Date().toISOString(),
      supabase: {
        configured: Boolean(options?.supabaseService?.configured),
        adminConfigured: Boolean(options?.supabaseService?.adminConfigured),
      },
      notifications: {
        pushConfigured: Boolean(options?.pushConfigured),
        cronConfigured: Boolean(options?.cronConfigured),
      },
      market: {
        provider: 'pihps_aggregator',
        configured: Boolean(marketStatus.baseUrl),
        endpoints: {
          catalog: marketStatus.catalog,
          latest: marketStatus.latest,
          history: marketStatus.history,
        },
      },
      ai: {
        enabled: aiHealth.enabled,
        configured: aiHealth.configured,
        providerMode: aiHealth.providerMode,
        dataPolicy: options?.aiDataPolicy ?? 'demo_only',
        status: aiHealth.status,
        model: aiHealth.model,
        lastVerifiedAt: aiHealth.lastVerifiedAt,
        lastLatencyMs: aiHealth.lastLatencyMs,
      },
    });
  });

  return router;
}
