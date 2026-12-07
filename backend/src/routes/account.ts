import { Router } from 'express';
import { z } from 'zod';
import {
  extractBearerToken,
  type SupabaseBackendService,
  type VerifiedAuthUser,
} from '../services/supabaseAuth.js';
import type { AiResponseCache } from '../services/aiCache.js';

const DeleteAccountBodySchema = z.object({
  confirmEmail: z.string().trim().email('Masukkan alamat email akun Google Anda untuk konfirmasi.').max(254),
  confirmationText: z
    .string()
    .trim()
    .refine(
      (val) => val.toUpperCase() === 'HAPUS AKUN SAYA',
      'Ketik persis "HAPUS AKUN SAYA" untuk mengonfirmasi penghapusan akun.'
    ),
});

export interface CreateAccountRouterOptions {
  supabaseService: SupabaseBackendService;
  aiCache?: AiResponseCache;
  /** Optional verifier override for isolated unit/security testing without live network calls */
  verifyUserOverride?: (token: string) => Promise<VerifiedAuthUser | null>;
}

/**
 * Authenticated account management endpoints (Phase 3.3 & 3.11 — Google OAuth passwordless):
 * - GET /api/account/me: validates Supabase Bearer JWT server-side.
 * - POST /api/account/delete: requires freshly verified Supabase JWT + exact account email match +
 *   explicit confirmation text before executing cascading server-side account deletion.
 */
export function createAccountRouter(options: CreateAccountRouterOptions): Router {
  const router = Router();
  const { supabaseService, aiCache, verifyUserOverride } = options;

  const resolveUser = async (token: string | null): Promise<VerifiedAuthUser | null> => {
    if (!token) return null;
    if (verifyUserOverride) return verifyUserOverride(token);
    return supabaseService.verifyAccessToken(token);
  };

  router.get('/me', async (req, res, next) => {
    try {
      const token = extractBearerToken(req);
      const user = await resolveUser(token);
      if (!user) {
        res.status(401).json({
          error: {
            code: 'UNAUTHORIZED',
            message: 'Sesi login tidak valid atau telah kedaluwarsa. Silakan masuk kembali.',
            retryable: false,
          },
        });
        return;
      }

      res.status(200).json({
        user: {
          id: user.id,
          email: user.email,
        },
        accountDeletionSupported: supabaseService.adminConfigured,
      });
    } catch (err) {
      next(err);
    }
  });

  router.post('/delete', async (req, res, next) => {
    try {
      const token = extractBearerToken(req);
      const user = await resolveUser(token);
      if (!user) {
        res.status(401).json({
          error: {
            code: 'UNAUTHORIZED',
            message: 'Sesi login tidak valid atau telah kedaluwarsa. Silakan masuk kembali.',
            retryable: false,
          },
        });
        return;
      }

      const parsed = DeleteAccountBodySchema.safeParse(req.body);
      if (!parsed.success) {
        res.status(400).json({
          error: {
            code: 'INVALID_DELETE_ACCOUNT_REQUEST',
            message:
              parsed.error.issues[0]?.message ??
              'Permintaan penghapusan akun tidak valid. Periksa email akun dan teks konfirmasi.',
            retryable: false,
          },
        });
        return;
      }

      const outcome = await supabaseService.verifyEmailAndDeleteUser(
        user.id,
        user.email,
        parsed.data.confirmEmail
      );
      if (!outcome.ok) {
        res.status(outcome.status).json({
          error: {
            code: outcome.code,
            message: outcome.message,
            retryable: outcome.status >= 500,
          },
        });
        return;
      }

      // Immediately purge any cached AI responses belonging to this account
      aiCache?.clearForSubject(`account:${user.id}`);

      res.status(200).json({
        ok: true,
        message: 'Akun dan seluruh data usaha Anda pada MarginGuard telah dihapus permanen.',
      });
    } catch (err) {
      next(err);
    }
  });

  return router;
}
