import React, {
  createContext,
  useCallback,
  useContext,
  useEffect,
  useMemo,
  useState,
} from 'react';
import type { Session } from '@supabase/supabase-js';
import { sanitizeRedirectPath, supabase, supabaseConfig } from '../lib/supabaseClient';
import { apiUrl, setApiAccessToken, unsubscribeBrowserPushOnLogout } from '../services/apiClient';
import { clearServiceWorkerCachesOnLogout } from '../lib/pwa';

export interface AuthUser {
  id: string;
  email: string;
  fullName: string;
  avatarUrl?: string | null;
  provider?: string;
}

export interface AuthActionResult {
  ok: boolean;
  message: string;
}

export interface AuthContextValue {
  user: AuthUser | null;
  session: Session | null;
  accessToken: string | null;
  loading: boolean;
  isAuthenticated: boolean;
  isSupabaseConfigured: boolean;
  supabaseNotice: string | null;
  signInWithGoogle: (nextPath?: string) => Promise<AuthActionResult>;
  signOut: () => Promise<void>;
  updateDisplayName: (fullName: string) => Promise<AuthActionResult>;
  deleteAccount: (input: {
    confirmEmail: string;
    confirmationText: string;
  }) => Promise<AuthActionResult>;
}

const AuthContext = createContext<AuthContextValue | null>(null);

function mapSessionUser(session: Session | null): AuthUser | null {
  const u = session?.user;
  if (!u || !u.id) return null;
  const metaFull =
    typeof u.user_metadata?.full_name === 'string'
      ? u.user_metadata.full_name.trim()
      : typeof u.user_metadata?.name === 'string'
        ? u.user_metadata.name.trim()
        : '';
  const avatarUrl =
    typeof u.user_metadata?.avatar_url === 'string'
      ? u.user_metadata.avatar_url
      : typeof u.user_metadata?.picture === 'string'
        ? u.user_metadata.picture
        : null;
  const provider =
    typeof u.app_metadata?.provider === 'string' ? u.app_metadata.provider : 'google';

  return {
    id: u.id,
    email: u.email ?? '',
    fullName: metaFull || (u.email ? u.email.split('@')[0]! : 'Pemilik Usaha'),
    avatarUrl,
    provider,
  };
}

function mapSupabaseAuthError(rawMsg: string): string {
  const lower = rawMsg.toLowerCase();
  if (lower.includes('provider is not enabled') || lower.includes('unsupported provider')) {
    return 'Login Google belum diaktifkan pada proyek Supabase. Aktifkan Google Provider di Supabase Dashboard terlebih dahulu.';
  }
  if (lower.includes('rate limit') || lower.includes('too many requests')) {
    return 'Terlalu banyak percobaan dalam waktu singkat. Silakan tunggu sebentar lalu coba lagi.';
  }
  if (lower.includes('failed to fetch') || lower.includes('network')) {
    return 'Koneksi ke server autentikasi terputus. Periksa jaringan internet Anda.';
  }
  return 'Permintaan masuk dengan Google tidak dapat diproses saat ini. Silakan coba kembali.';
}

export function AuthProvider({
  children,
  initialAuthOverride,
}: {
  children: React.ReactNode;
  /** Optional override for isolated unit/component testing without a live Supabase project */
  initialAuthOverride?: Partial<AuthContextValue>;
}) {
  const [session, setSession] = useState<Session | null>(null);
  const [loading, setLoading] = useState<boolean>(Boolean(supabase) && !initialAuthOverride);
  const [overrideUser, setOverrideUser] = useState<AuthUser | null>(
    initialAuthOverride?.user ?? null
  );

  useEffect(() => {
    if (initialAuthOverride) {
      setOverrideUser(initialAuthOverride.user ?? null);
      setApiAccessToken(initialAuthOverride.accessToken ?? null);
      return;
    }
    if (!supabase) {
      setLoading(false);
      setApiAccessToken(null);
      return;
    }

    let mounted = true;
    supabase.auth
      .getSession()
      .then(({ data }) => {
        if (!mounted) return;
        setSession(data.session ?? null);
        setApiAccessToken(data.session?.access_token ?? null);
      })
      .catch(() => {
        if (!mounted) return;
        setSession(null);
        setApiAccessToken(null);
      })
      .finally(() => {
        if (mounted) setLoading(false);
      });

    const { data: sub } = supabase.auth.onAuthStateChange((_event, nextSession) => {
      if (!mounted) return;
      setSession(nextSession ?? null);
      setApiAccessToken(nextSession?.access_token ?? null);
      setLoading(false);
    });

    return () => {
      mounted = false;
      sub.subscription.unsubscribe();
    };
  }, [initialAuthOverride]);

  const user = useMemo(
    () => (initialAuthOverride ? overrideUser : mapSessionUser(session)),
    [initialAuthOverride, overrideUser, session]
  );

  const accessToken = initialAuthOverride
    ? (initialAuthOverride.accessToken ?? null)
    : (session?.access_token ?? null);

  const signInWithGoogle = useCallback(
    async (nextPath?: string): Promise<AuthActionResult> => {
      if (initialAuthOverride?.signInWithGoogle) {
        return initialAuthOverride.signInWithGoogle(nextPath);
      }
      if (!supabase) {
        return {
          ok: false,
          message:
            supabaseConfig.notice ??
            'Layanan akun Supabase belum dikonfigurasi. Anda dapat mencoba Mode Demo terlebih dahulu.',
        };
      }
      const safeNext = sanitizeRedirectPath(nextPath ?? null, '/app');
      const redirectTo = `${window.location.origin}/auth/callback?next=${encodeURIComponent(safeNext)}`;
      const { error } = await supabase.auth.signInWithOAuth({
        provider: 'google',
        options: {
          redirectTo,
          queryParams: {
            prompt: 'select_account',
          },
        },
      });
      if (error) {
        return { ok: false, message: mapSupabaseAuthError(error.message) };
      }
      return { ok: true, message: 'Mengarahkan ke halaman pemilihan akun Google...' };
    },
    [initialAuthOverride]
  );

  const signOut = useCallback(async () => {
    await unsubscribeBrowserPushOnLogout();
    void clearServiceWorkerCachesOnLogout();
    if (initialAuthOverride?.signOut) {
      await initialAuthOverride.signOut();
      setOverrideUser(null);
      setApiAccessToken(null);
      return;
    }
    if (supabase) {
      await supabase.auth.signOut();
    }
    setSession(null);
    setApiAccessToken(null);
  }, [initialAuthOverride]);

  const updateDisplayName = useCallback(
    async (fullName: string): Promise<AuthActionResult> => {
      const cleaned = fullName.trim();
      if (!cleaned) {
        return { ok: false, message: 'Nama pengguna tidak boleh kosong.' };
      }
      if (initialAuthOverride?.updateDisplayName) {
        const res = await initialAuthOverride.updateDisplayName(cleaned);
        if (res.ok && overrideUser) setOverrideUser({ ...overrideUser, fullName: cleaned });
        return res;
      }
      if (!supabase || !session?.user) {
        return { ok: false, message: 'Anda harus masuk ke akun terlebih dahulu.' };
      }
      const { error } = await supabase.auth.updateUser({ data: { full_name: cleaned } });
      if (error) {
        return { ok: false, message: mapSupabaseAuthError(error.message) };
      }
      await supabase.from('profiles').update({ full_name: cleaned }).eq('id', session.user.id);
      return { ok: true, message: 'Nama profil akun berhasil diperbarui.' };
    },
    [initialAuthOverride, overrideUser, session]
  );

  const deleteAccount = useCallback(
    async (input: { confirmEmail: string; confirmationText: string }): Promise<AuthActionResult> => {
      if (initialAuthOverride?.deleteAccount) {
        return initialAuthOverride.deleteAccount(input);
      }
      if (!accessToken) {
        return {
          ok: false,
          message: 'Sesi masuk tidak ditemukan. Silakan masuk ulang dengan Google terlebih dahulu.',
        };
      }
      try {
        const res = await fetch(apiUrl('/api/account/delete'), {
          method: 'POST',
          headers: {
            'Content-Type': 'application/json',
            Authorization: `Bearer ${accessToken}`,
          },
          body: JSON.stringify(input),
        });
        const body = (await res.json().catch(() => null)) as
          | { ok?: boolean; message?: string; error?: { message?: string } }
          | null;

        if (!res.ok || !body?.ok) {
          return {
            ok: false,
            message:
              body?.error?.message ??
              'Gagal menghapus akun. Periksa kembali email akun Google dan teks konfirmasi Anda.',
          };
        }

        await signOut();
        return {
          ok: true,
          message: body.message ?? 'Akun dan seluruh data usaha Anda berhasil dihapus permanen.',
        };
      } catch {
        return {
          ok: false,
          message: 'Koneksi ke server terputus. Penghapusan akun belum diproses.',
        };
      }
    },
    [accessToken, initialAuthOverride, signOut]
  );

  const value = useMemo<AuthContextValue>(
    () => ({
      user,
      session,
      accessToken,
      loading: initialAuthOverride?.loading ?? loading,
      isAuthenticated: Boolean(user),
      isSupabaseConfigured: initialAuthOverride?.isSupabaseConfigured ?? supabaseConfig.configured,
      supabaseNotice: initialAuthOverride?.supabaseNotice ?? supabaseConfig.notice,
      signInWithGoogle,
      signOut,
      updateDisplayName,
      deleteAccount,
    }),
    [
      user,
      session,
      accessToken,
      loading,
      initialAuthOverride,
      signInWithGoogle,
      signOut,
      updateDisplayName,
      deleteAccount,
    ]
  );

  return <AuthContext.Provider value={value}>{children}</AuthContext.Provider>;
}

// eslint-disable-next-line react-refresh/only-export-components
export function useAuth(): AuthContextValue {
  const ctx = useContext(AuthContext);
  if (!ctx) {
    throw new Error('useAuth must be used inside <AuthProvider>');
  }
  return ctx;
}

// eslint-disable-next-line react-refresh/only-export-components
export function useOptionalAuth(): AuthContextValue | null {
  return useContext(AuthContext);
}
