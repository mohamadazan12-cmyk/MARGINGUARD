import crypto from 'node:crypto';
import type { Request, Response } from 'express';
import { getJakartaDateKey } from './aiCache.js';

export const DEMO_SESSION_COOKIE_NAME = 'mg_demo_sid';
export const DEMO_SESSION_HEADER_NAME = 'x-mg-demo-session';

const SESSION_ID_PATTERN = /^[a-f0-9]{24,48}$/;

function signSessionId(sessionId: string, secret: string): string {
  return crypto.createHmac('sha256', secret).update(sessionId).digest('hex').slice(0, 32);
}

export function createSignedDemoToken(secret: string): { sessionId: string; token: string } {
  const sessionId = crypto.randomBytes(16).toString('hex');
  const sig = signSessionId(sessionId, secret);
  return { sessionId, token: `${sessionId}.${sig}` };
}

export function verifySignedDemoToken(rawToken: string | undefined, secret: string): string | null {
  if (!rawToken) return null;
  const trimmed = rawToken.trim();
  const dot = trimmed.indexOf('.');
  if (dot <= 0) return null;
  const sessionId = trimmed.slice(0, dot);
  const sig = trimmed.slice(dot + 1);
  if (!SESSION_ID_PATTERN.test(sessionId) || !/^[a-f0-9]{32}$/.test(sig)) return null;

  const expected = signSessionId(sessionId, secret);
  const bufA = Buffer.from(sig, 'utf8');
  const bufB = Buffer.from(expected, 'utf8');
  if (bufA.length !== bufB.length) return null;
  return crypto.timingSafeEqual(bufA, bufB) ? sessionId : null;
}

function parseCookieHeader(cookieHeader: string | undefined, name: string): string | undefined {
  if (!cookieHeader) return undefined;
  const parts = cookieHeader.split(';');
  for (const part of parts) {
    const eq = part.indexOf('=');
    if (eq === -1) continue;
    const k = part.slice(0, eq).trim();
    if (k === name) {
      return decodeURIComponent(part.slice(eq + 1).trim());
    }
  }
  return undefined;
}

export function hashIdentifier(raw: string): string {
  return crypto.createHash('sha256').update(raw).digest('hex');
}

export interface ResolvedDemoIdentity {
  sessionId: string;
  sessionHash: string;
  ipHash: string;
  quotaKey: string;
  usedSignedToken: boolean;
}

/**
 * Resolves a server-validated Mode Demo session identity:
 * - Verifies HMAC-signed HttpOnly cookie `mg_demo_sid` or `X-MG-Demo-Session` header.
 * - Issues a signed cookie + header if absent or tampered.
 * - When a client does not send back a signed token (e.g. fresh incognito / raw curl),
 *   keys the session quota safely onto the hashed IP so incognito/cookie-clearing cannot reset quota.
 */
export function resolveAndBindDemoSession(
  req: Request,
  res: Response,
  secret: string
): ResolvedDemoIdentity {
  const ip = (req.ip || req.socket.remoteAddress || 'unknown').trim();
  const ipHash = hashIdentifier(`demo-ip:${ip}`);

  const fromCookie = parseCookieHeader(req.header('cookie'), DEMO_SESSION_COOKIE_NAME);
  const fromHeader = req.header(DEMO_SESSION_HEADER_NAME)?.trim();
  const verifiedFromCookie = verifySignedDemoToken(fromCookie, secret);
  const verifiedFromHeader = verifySignedDemoToken(fromHeader, secret);
  const verifiedId = verifiedFromCookie ?? verifiedFromHeader;

  if (verifiedId) {
    const token = `${verifiedId}.${signSessionId(verifiedId, secret)}`;
    res.setHeader('X-MG-Demo-Session', token);
    return {
      sessionId: verifiedId,
      sessionHash: hashIdentifier(`demo-sess:${verifiedId}`),
      ipHash,
      // Bind to verified server-issued session (survives page refresh & Demo Putra <-> Bu Rani switch)
      quotaKey: `demo-sess:${verifiedId}`,
      usedSignedToken: true,
    };
  }

  // First visit or tampered token: issue signed HttpOnly cookie + header, while keying initial
  // request on IP hash so repeated cookieless / incognito requests STILL share the same 5/day cap!
  const fresh = createSignedDemoToken(secret);
  const isHttps = req.secure || req.header('x-forwarded-proto') === 'https';
  const cookieAttrs = [
    `${DEMO_SESSION_COOKIE_NAME}=${encodeURIComponent(fresh.token)}`,
    'Path=/',
    'HttpOnly',
    'SameSite=Lax',
    'Max-Age=86400',
  ];
  if (isHttps) cookieAttrs.push('Secure');
  res.append('Set-Cookie', cookieAttrs.join('; '));
  res.setHeader('X-MG-Demo-Session', fresh.token);

  return {
    sessionId: fresh.sessionId,
    sessionHash: hashIdentifier(`demo-sess:${fresh.sessionId}`),
    ipHash,
    quotaKey: `demo-sess:${fresh.sessionId}`,
    usedSignedToken: false,
  };
}

/**
 * Sliding-window per-minute rate limiter for Mode Demo AI requests (default 2 RPM/session + IP layer).
 */
export class DemoAiRpmLimiter {
  private readonly maxPerSessionRpm: number;
  private readonly maxPerIpRpm: number;
  private readonly nowFn: () => number;
  private readonly sessionWindows = new Map<string, number[]>();
  private readonly ipWindows = new Map<string, number[]>();

  constructor(options?: {
    maxPerSessionRpm?: number;
    maxPerIpRpm?: number;
    nowFn?: () => number;
  }) {
    this.maxPerSessionRpm = Math.max(1, options?.maxPerSessionRpm ?? 2);
    // Higher IP ceiling supports shared networks (campus/cafe Wi-Fi) while blocking IP floods
    this.maxPerIpRpm = Math.max(this.maxPerSessionRpm * 3, options?.maxPerIpRpm ?? 6);
    this.nowFn = options?.nowFn ?? (() => Date.now());
  }

  get maxRpm(): number {
    return this.maxPerSessionRpm;
  }

  private prune(map: Map<string, number[]>, key: string, nowMs: number): number[] {
    const cutoff = nowMs - 60_000;
    const prev = map.get(key) ?? [];
    const active = prev.filter((ts) => ts > cutoff);
    if (active.length === 0) {
      map.delete(key);
    } else {
      map.set(key, active);
    }
    return active;
  }

  consume(
    sessionKey: string,
    ipKey: string
  ): { allowed: boolean; scope?: 'demo_session_rpm' | 'demo_ip_rpm'; retryAfterSec?: number } {
    const nowMs = this.nowFn();
    const sessActive = this.prune(this.sessionWindows, sessionKey, nowMs);
    if (sessActive.length >= this.maxPerSessionRpm) {
      const oldest = sessActive[0] ?? nowMs;
      return {
        allowed: false,
        scope: 'demo_session_rpm',
        retryAfterSec: Math.max(1, Math.ceil((oldest + 60_000 - nowMs) / 1000)),
      };
    }

    const ipActive = this.prune(this.ipWindows, ipKey, nowMs);
    if (ipActive.length >= this.maxPerIpRpm) {
      const oldest = ipActive[0] ?? nowMs;
      return {
        allowed: false,
        scope: 'demo_ip_rpm',
        retryAfterSec: Math.max(1, Math.ceil((oldest + 60_000 - nowMs) / 1000)),
      };
    }

    sessActive.push(nowMs);
    ipActive.push(nowMs);
    this.sessionWindows.set(sessionKey, sessActive);
    this.ipWindows.set(ipKey, ipActive);
    return { allowed: true };
  }

  reset(): void {
    this.sessionWindows.clear();
    this.ipWindows.clear();
  }
}

export interface DemoGlobalReservation {
  allowed: boolean;
  used: number;
  limit: number;
  remaining: number;
  dayKey: string;
  commit: () => void;
  release: () => void;
}

/**
 * Atomic global Mode Demo daily quota (default 50 provider requests/day across ALL Mode Demo users,
 * resets 00.00 WIB / Asia/Jakarta). Uses `used + pending < limit` so concurrent requests cannot bypass.
 */
export class DemoGlobalRpdTracker {
  private readonly dailyLimit: number;
  private readonly nowFn: () => number;
  private dayKey: string;
  private used = 0;
  private pending = 0;

  constructor(options?: { dailyLimit?: number; nowFn?: () => number }) {
    this.dailyLimit = Math.max(1, options?.dailyLimit ?? 50);
    this.nowFn = options?.nowFn ?? (() => Date.now());
    this.dayKey = getJakartaDateKey(this.nowFn());
  }

  private rollDay(): void {
    const today = getJakartaDateKey(this.nowFn());
    if (today !== this.dayKey) {
      this.dayKey = today;
      this.used = 0;
      this.pending = 0;
    }
  }

  getSnapshot() {
    this.rollDay();
    return {
      used: this.used,
      pending: this.pending,
      limit: this.dailyLimit,
      remaining: Math.max(0, this.dailyLimit - this.used),
      dayKey: this.dayKey,
    };
  }

  reserve(): DemoGlobalReservation {
    this.rollDay();
    const reservedDay = this.dayKey;

    if (this.used + this.pending >= this.dailyLimit) {
      return {
        allowed: false,
        used: this.used,
        limit: this.dailyLimit,
        remaining: Math.max(0, this.dailyLimit - this.used),
        dayKey: this.dayKey,
        commit: () => {},
        release: () => {},
      };
    }

    this.pending += 1;
    let settled = false;

    return {
      allowed: true,
      used: this.used,
      limit: this.dailyLimit,
      remaining: Math.max(0, this.dailyLimit - this.used),
      dayKey: reservedDay,
      commit: () => {
        if (settled) return;
        settled = true;
        this.rollDay();
        if (this.dayKey === reservedDay) {
          this.pending = Math.max(0, this.pending - 1);
          this.used = Math.min(this.dailyLimit, this.used + 1);
        }
      },
      release: () => {
        if (settled) return;
        settled = true;
        this.rollDay();
        if (this.dayKey === reservedDay) {
          this.pending = Math.max(0, this.pending - 1);
        }
      },
    };
  }

  reset(): void {
    this.dayKey = getJakartaDateKey(this.nowFn());
    this.used = 0;
    this.pending = 0;
  }
}
