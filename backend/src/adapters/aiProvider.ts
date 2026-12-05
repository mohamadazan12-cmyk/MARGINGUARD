import type { AiProviderMode } from '../config/env.js';
import type { AiAnalyzeRequest, AiAnalyzeResponse } from '../schemas/ai.js';

export type AiHealthState =
  | 'disabled'
  | 'missing_config'
  | 'deferred_placeholder'
  | 'configured_unverified'
  | 'available'
  | 'provider_unavailable'
  | 'fallback_active';

export interface AiHealthSnapshot {
  enabled: boolean;
  configured: boolean;
  providerMode: AiProviderMode;
  providerLabel: string;
  model: string | null;
  status: AiHealthState;
  providerReachable: boolean | null;
  lastVerifiedAt: string | null;
  lastLatencyMs: number | null;
  lastErrorCode: string | null;
  message: string;
}

/**
 * Provider-agnostic AI adapter interface (Section 5 & Section 17).
 * Allows swapping providers via config without changing controllers or frontend code.
 */
export interface AiProviderAdapter {
  isConfigured(): boolean;
  getHealthStatus(): AiHealthSnapshot;
  analyze(req: AiAnalyzeRequest): Promise<AiAnalyzeResponse>;
}
