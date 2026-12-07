import { createClient, type SupabaseClient } from '@supabase/supabase-js';

export interface SupabaseClientConfig {
  url: string;
  publishableKey: string;
  configured: boolean;
  notice: string | null;
}

function readSupabaseClientConfig(): SupabaseClientConfig {
  const url = String(import.meta.env.VITE_SUPABASE_URL ?? '').trim().replace(/\/+$/, '');
  const key = String(
    import.meta.env.VITE_SUPABASE_PUBLISHABLE_KEY ?? import.meta.env.VITE_SUPABASE_ANON_KEY ?? ''
  ).trim();

  // Fail-closed guard: never allow a backend secret key in the browser bundle
  if (key.startsWith('sb_secret_')) {
    return {
      url: '',
      publishableKey: '',
      configured: false,
      notice:
        'Kunci rahasia (secret key) terdeteksi pada konfigurasi frontend dan diblokir demi keamanan. Gunakan hanya VITE_SUPABASE_PUBLISHABLE_KEY.',
    };
  }

  if (!url || !key) {
    return {
      url: '',
      publishableKey: '',
      configured: false,
      notice:
        'Konfigurasi cloud Supabase belum diisi (VITE_SUPABASE_URL / VITE_SUPABASE_PUBLISHABLE_KEY). Anda tetap dapat menggunakan Mode Demo atau penyimpanan lokal.',
    };
  }

  try {
    const parsed = new URL(url);
    if (parsed.protocol !== 'https:' && parsed.protocol !== 'http:') {
      throw new Error('Invalid protocol');
    }
  } catch {
    return {
      url: '',
      publishableKey: '',
      configured: false,
      notice: 'Format VITE_SUPABASE_URL tidak valid. Periksa file .env.local frontend.',
    };
  }

  return {
    url,
    publishableKey: key,
    configured: true,
    notice: null,
  };
}

export const supabaseConfig: SupabaseClientConfig = readSupabaseClientConfig();

export const supabase: SupabaseClient | null = supabaseConfig.configured
  ? createClient(supabaseConfig.url, supabaseConfig.publishableKey, {
      auth: {
        persistSession: true,
        autoRefreshToken: true,
        detectSessionInUrl: true,
      },
    })
  : null;

/**
 * Validates post-authentication redirect targets to strictly prevent open-redirect attacks.
 * Allows ONLY relative internal application paths starting with a single '/'.
 */
export function sanitizeRedirectPath(
  raw: string | null | undefined,
  fallback = '/app'
): string {
  if (!raw) return fallback;
  const trimmed = raw.trim();
  if (!trimmed.startsWith('/')) return fallback;
  if (trimmed.startsWith('//') || trimmed.startsWith('/\\')) return fallback;
  if (/[\r\n]/.test(trimmed)) return fallback;
  const blocked = ['/masuk', '/daftar', '/lupa-password', '/reset-password', '/auth/callback'];
  if (blocked.some((p) => trimmed === p || trimmed.startsWith(`${p}?`))) {
    return fallback;
  }
  return trimmed;
}
