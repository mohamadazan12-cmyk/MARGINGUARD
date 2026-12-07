import { createClient, type SupabaseClient } from '@supabase/supabase-js';
import type { Request } from 'express';
import type { AppEnv } from '../config/env.js';
import {
  InMemoryNotificationStore,
  SupabaseNotificationStore,
  type NotificationStore,
} from './notificationRepository.js';

export interface VerifiedAuthUser {
  id: string;
  email: string;
}

export interface SupabaseBackendService {
  readonly configured: boolean;
  readonly adminConfigured: boolean;
  verifyAccessToken(token: string): Promise<VerifiedAuthUser | null>;
  verifyBusinessOwnership(userId: string, businessId: string): Promise<boolean>;
  getAiExternalConsent(userId: string): Promise<boolean | null>;
  getUserDailyUsage(
    userId: string,
    dayKey: string,
    dailyLimit: number
  ): Promise<{ used: number; limit: number; remaining: number } | null>;
  reserveUserQuota(
    userId: string,
    dayKey: string,
    dailyLimit: number
  ): Promise<{
    allowed: boolean;
    reservationId: string | null;
    used: number;
    limit: number;
    remaining: number;
  } | null>;
  finalizeUserQuota(
    reservationId: string,
    commit: boolean
  ): Promise<{ used: number; limit: number; remaining: number } | null>;
  checkGlobalBucket(
    scope:
      | 'global_rpm'
      | 'global_rpd'
      | 'demo_ip_day'
      | 'demo_ip_rpm'
      | 'demo_session_rpm'
      | 'demo_global_rpd',
    key: string,
    limit: number,
    windowSeconds: number
  ): Promise<{ allowed: boolean; used: number; limit: number; retryAfterSec?: number } | null>;
  getDemoDailyUsage?(
    sessionHash: string,
    dayKey: string,
    dailyLimit: number
  ): Promise<{ used: number; limit: number; remaining: number } | null>;
  reserveDemoQuota?(
    sessionHash: string,
    dayKey: string,
    dailyLimit: number,
    ipHash?: string
  ): Promise<{ allowed: boolean; used: number; limit: number; remaining: number } | null>;
  finalizeDemoQuota?(
    sessionHash: string,
    dayKey: string,
    commit: boolean
  ): Promise<{ used: number; limit: number; remaining: number } | null>;
  createNotificationStore?(): NotificationStore;
  verifyEmailAndDeleteUser(
    userId: string,
    verifiedEmail: string,
    confirmEmail: string
  ): Promise<{ ok: true } | { ok: false; status: number; code: string; message: string }>;
}

export function extractBearerToken(req: Request): string | null {
  const authHeader = req.header('authorization')?.trim();
  if (!authHeader) return null;
  const match = /^Bearer\s+([A-Za-z0-9\-_]+\.[A-Za-z0-9\-_]+\.[A-Za-z0-9\-_]+)$/.exec(authHeader);
  return match ? match[1]! : null;
}

/**
 * Supabase server-side authentication & privileged operations adapter.
 * - Uses publishable client ONLY for JWT verification (`auth.getUser`) & password re-check.
 * - Uses secret/service_role client STRICTLY for server-verified ownership checks, atomic quota
 *   RPCs, and authorized account deletion — NEVER for general user CRUD bypassing RLS.
 */
export function createSupabaseBackendService(env: AppEnv): SupabaseBackendService {
  const authClient: SupabaseClient | null =
    env.SUPABASE_CONFIGURED && env.SUPABASE_URL && env.SUPABASE_PUBLISHABLE_KEY
      ? createClient(env.SUPABASE_URL, env.SUPABASE_PUBLISHABLE_KEY, {
          auth: {
            persistSession: false,
            autoRefreshToken: false,
            detectSessionInUrl: false,
          },
        })
      : null;

  const adminClient: SupabaseClient | null =
    env.SUPABASE_ADMIN_CONFIGURED && env.SUPABASE_URL && env.SUPABASE_SECRET_KEY
      ? createClient(env.SUPABASE_URL, env.SUPABASE_SECRET_KEY, {
          auth: {
            persistSession: false,
            autoRefreshToken: false,
            detectSessionInUrl: false,
          },
        })
      : null;

  // Avoid repeated failed RPC round-trips if migration 0005 has not been applied on Supabase yet
  let demoQuotaRpcUnavailable = false;

  return {
    configured: Boolean(authClient),
    adminConfigured: Boolean(adminClient),

    async verifyAccessToken(token: string): Promise<VerifiedAuthUser | null> {
      if (!authClient || !token) return null;
      try {
        const { data, error } = await authClient.auth.getUser(token);
        if (error || !data.user || !data.user.id) return null;
        return {
          id: data.user.id,
          email: data.user.email ?? '',
        };
      } catch {
        return null;
      }
    },

    async verifyBusinessOwnership(userId: string, businessId: string): Promise<boolean> {
      if (!adminClient) return false;
      try {
        const { data, error } = await adminClient
          .from('businesses')
          .select('id')
          .eq('id', businessId)
          .eq('owner_user_id', userId)
          .maybeSingle();
        return !error && Boolean(data?.id);
      } catch {
        return false;
      }
    },

    async getAiExternalConsent(userId: string): Promise<boolean | null> {
      if (!adminClient) return null;
      try {
        const { data, error } = await adminClient
          .from('privacy_consents')
          .select('granted')
          .eq('user_id', userId)
          .eq('consent_type', 'ai_external_processing')
          .maybeSingle();
        if (error) return null;
        return Boolean(data?.granted);
      } catch {
        return null;
      }
    },

    async getUserDailyUsage(userId: string, dayKey: string, dailyLimit: number) {
      if (!adminClient) return null;
      try {
        const { data, error } = await adminClient
          .from('ai_daily_usage')
          .select('used_count, daily_limit')
          .eq('user_id', userId)
          .eq('day_key', dayKey)
          .maybeSingle();
        if (error) return null;
        const used = typeof data?.used_count === 'number' ? data.used_count : 0;
        const limit = typeof data?.daily_limit === 'number' ? data.daily_limit : dailyLimit;
        return {
          used,
          limit,
          remaining: Math.max(0, limit - used),
        };
      } catch {
        return null;
      }
    },

    async reserveUserQuota(userId: string, dayKey: string, dailyLimit: number) {
      if (!adminClient) return null;
      try {
        const { data, error } = await adminClient.rpc('reserve_ai_user_quota', {
          p_user_id: userId,
          p_day_key: dayKey,
          p_daily_limit: dailyLimit,
          p_ttl_seconds: 90,
        });
        if (error || !data || typeof data !== 'object') return null;
        const row = data as Record<string, unknown>;
        return {
          allowed: Boolean(row.allowed),
          reservationId: typeof row.reservation_id === 'string' ? row.reservation_id : null,
          used: Number(row.used ?? 0),
          limit: Number(row.limit ?? dailyLimit),
          remaining: Number(row.remaining ?? 0),
        };
      } catch {
        return null;
      }
    },

    async finalizeUserQuota(reservationId: string, commit: boolean) {
      if (!adminClient) return null;
      try {
        const { data, error } = await adminClient.rpc('finalize_ai_user_quota', {
          p_reservation_id: reservationId,
          p_commit: commit,
        });
        if (error || !data || typeof data !== 'object') return null;
        const row = data as Record<string, unknown>;
        return {
          used: Number(row.used ?? 0),
          limit: Number(row.limit ?? 20),
          remaining: Number(row.remaining ?? 0),
        };
      } catch {
        return null;
      }
    },

    async checkGlobalBucket(scope, key, limit, windowSeconds) {
      if (!adminClient) return null;
      try {
        const { data, error } = await adminClient.rpc('check_and_increment_global_ai_bucket', {
          p_bucket_scope: scope,
          p_bucket_key: key,
          p_limit: limit,
          p_window_seconds: windowSeconds,
        });
        if (error || !data || typeof data !== 'object') return null;
        const row = data as Record<string, unknown>;
        return {
          allowed: Boolean(row.allowed),
          used: Number(row.used ?? 0),
          limit: Number(row.limit ?? limit),
          retryAfterSec:
            typeof row.retry_after_sec === 'number' ? row.retry_after_sec : undefined,
        };
      } catch {
        return null;
      }
    },

    async getDemoDailyUsage(sessionHash, dayKey, dailyLimit) {
      if (!adminClient || demoQuotaRpcUnavailable) return null;
      try {
        const { data, error } = await adminClient
          .from('ai_demo_session_usage')
          .select('used_count, daily_limit')
          .eq('session_hash', sessionHash)
          .eq('day_key', dayKey)
          .maybeSingle();
        if (error) {
          if (error.code === '42P01' || error.code === 'PGRST205') {
            demoQuotaRpcUnavailable = true;
          }
          return null;
        }
        const used = typeof data?.used_count === 'number' ? data.used_count : 0;
        const limit = typeof data?.daily_limit === 'number' ? data.daily_limit : dailyLimit;
        return {
          used,
          limit,
          remaining: Math.max(0, limit - used),
        };
      } catch {
        return null;
      }
    },

    async reserveDemoQuota(sessionHash, dayKey, dailyLimit, ipHash) {
      if (!adminClient || demoQuotaRpcUnavailable) return null;
      try {
        const { data, error } = await adminClient.rpc('reserve_ai_demo_quota', {
          p_session_hash: sessionHash,
          p_day_key: dayKey,
          p_daily_limit: dailyLimit,
          p_ip_hash: ipHash ?? null,
        });
        if (error) {
          if (error.code === 'PGRST202' || error.code === '42883') {
            demoQuotaRpcUnavailable = true;
          }
          return null;
        }
        if (!data || typeof data !== 'object') return null;
        const row = data as Record<string, unknown>;
        return {
          allowed: Boolean(row.allowed),
          used: Number(row.used ?? 0),
          limit: Number(row.limit ?? dailyLimit),
          remaining: Number(row.remaining ?? 0),
        };
      } catch {
        return null;
      }
    },

    async finalizeDemoQuota(sessionHash, dayKey, commit) {
      if (!adminClient || demoQuotaRpcUnavailable) return null;
      try {
        const { data, error } = await adminClient.rpc('finalize_ai_demo_quota', {
          p_session_hash: sessionHash,
          p_day_key: dayKey,
          p_commit: commit,
        });
        if (error || !data || typeof data !== 'object') return null;
        const row = data as Record<string, unknown>;
        return {
          used: Number(row.used ?? 0),
          limit: Number(row.limit ?? 5),
          remaining: Number(row.remaining ?? 0),
        };
      } catch {
        return null;
      }
    },

    createNotificationStore(): NotificationStore {
      return adminClient ? new SupabaseNotificationStore(adminClient) : new InMemoryNotificationStore();
    },

    async verifyEmailAndDeleteUser(userId: string, verifiedEmail: string, confirmEmail: string) {
      if (!authClient || !adminClient) {
        return {
          ok: false,
          status: 503,
          code: 'SUPABASE_ADMIN_UNAVAILABLE',
          message:
            'Penghapusan akun otomatis membutuhkan konfigurasi SUPABASE_SECRET_KEY pada server backend.',
        };
      }

      if (!verifiedEmail) {
        return {
          ok: false,
          status: 400,
          code: 'MISSING_ACCOUNT_EMAIL',
          message: 'Email akun tidak tersedia untuk verifikasi ulang identitas.',
        };
      }

      // 1. Exact case-insensitive match against the freshly Supabase-verified JWT account email
      if (verifiedEmail.trim().toLowerCase() !== confirmEmail.trim().toLowerCase()) {
        return {
          ok: false,
          status: 401,
          code: 'EMAIL_MISMATCH',
          message: 'Email yang dimasukkan tidak cocok dengan akun Google yang sedang aktif.',
        };
      }

      // 2. Authorized cascading account deletion via Supabase Admin API
      const deleteRes = await adminClient.auth.admin.deleteUser(userId);
      if (deleteRes.error) {
        return {
          ok: false,
          status: 500,
          code: 'ACCOUNT_DELETE_FAILED',
          message: 'Gagal menghapus akun pada server database. Silakan coba kembali.',
        };
      }

      return { ok: true };
    },
  };
}
