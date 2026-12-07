import crypto from 'node:crypto';
import { createRequire } from 'node:module';
import net from 'node:net';
import type webpushTypes from 'web-push';

const require = createRequire(import.meta.url);
const webpush = require('web-push') as typeof webpushTypes;

/**
 * Strict allowlist of trusted browser Web Push service hostnames.
 * Prevents SSRF attacks where a malicious client registers an internal/cloud-metadata URL
 * (e.g. http://169.254.169.254/latest/meta-data or https://internal.corp/) as a push endpoint.
 */
const ALLOWED_PUSH_EXACT_HOSTS = new Set([
  'fcm.googleapis.com',
  'android.googleapis.com',
  'updates.push.services.mozilla.com',
  'web.push.apple.com',
]);

const ALLOWED_PUSH_HOST_SUFFIXES = [
  '.push.services.mozilla.com',
  '.push.apple.com',
  '.notify.windows.com',
  '.push.samsungosp.com',
];

export type PushEndpointValidationResult =
  | { ok: true; url: string; endpointHash: string; host: string }
  | { ok: false; reason: string };

export function hashPushEndpoint(endpoint: string): string {
  return crypto.createHash('sha256').update(endpoint).digest('hex');
}

export function validatePushEndpointUrl(raw: string): PushEndpointValidationResult {
  const trimmed = raw.trim();
  if (trimmed.length < 20 || trimmed.length > 2048) {
    return { ok: false, reason: 'Panjang URL endpoint notifikasi tidak valid.' };
  }

  let parsed: URL;
  try {
    parsed = new URL(trimmed);
  } catch {
    return { ok: false, reason: 'Format URL endpoint notifikasi tidak valid.' };
  }

  if (parsed.protocol !== 'https:') {
    return { ok: false, reason: 'Endpoint Web Push wajib menggunakan HTTPS.' };
  }

  if (parsed.username || parsed.password) {
    return { ok: false, reason: 'Endpoint Web Push tidak boleh mengandung kredensial URL.' };
  }

  if (parsed.port && parsed.port !== '443') {
    return { ok: false, reason: 'Port kustom pada endpoint Web Push tidak diizinkan.' };
  }

  const host = parsed.hostname.toLowerCase();
  if (
    host === 'localhost' ||
    host.endsWith('.local') ||
    host.endsWith('.internal') ||
    net.isIP(host) !== 0
  ) {
    return { ok: false, reason: 'Endpoint Web Push mengarah ke alamat lokal/IP yang tidak diizinkan.' };
  }

  const isTrustedProvider =
    ALLOWED_PUSH_EXACT_HOSTS.has(host) ||
    ALLOWED_PUSH_HOST_SUFFIXES.some((suffix) => host.endsWith(suffix) && host.length > suffix.length);

  if (!isTrustedProvider) {
    return {
      ok: false,
      reason: 'Penyedia endpoint Web Push tidak berada dalam daftar layanan browser tepercaya.',
    };
  }

  return {
    ok: true,
    url: parsed.href,
    endpointHash: hashPushEndpoint(parsed.href),
    host,
  };
}

export interface PrivacySafePushPayload {
  title: string;
  body: string;
  url: string;
  tag: string;
  category: 'ingredient_price' | 'hpp_risk' | 'margin_risk' | 'test' | 'system';
}

const SENSITIVE_AMOUNT_OR_PII = [
  /\bRp\.?\s*[\d.,]+/gi,
  /\b[A-Za-z0-9._%+-]+@[A-Za-z0-9.-]+\.[A-Za-z]{2,}\b/g,
  /\beyJ[A-Za-z0-9_-]{10,}\.[A-Za-z0-9_-]{10,}\.[A-Za-z0-9_-]{10,}\b/g,
];

/**
 * Strips any accidental sensitive currency figures, emails, or tokens from push payloads
 * so lock-screen notifications remain strictly privacy-safe by default (Section 4.1).
 */
export function sanitizeLockScreenPushPayload(
  input: PrivacySafePushPayload
): PrivacySafePushPayload {
  const cleanText = (raw: string, maxLen: number) => {
    let out = raw.trim().replace(/\s+/g, ' ');
    for (const rx of SENSITIVE_AMOUNT_OR_PII) {
      rx.lastIndex = 0;
      out = out.replace(rx, '[terlindungi]');
    }
    return out.slice(0, maxLen);
  };

  const rawUrl = input.url.trim();
  const safeUrl =
    rawUrl.startsWith('/app') && !rawUrl.startsWith('//') && !rawUrl.includes('\\')
      ? rawUrl.slice(0, 160)
      : '/app/risiko';

  return {
    title: cleanText(input.title, 110) || 'MarginGuard — Peringatan Usaha',
    body:
      cleanText(input.body, 220) ||
      'Periksa potensi dampak perubahan harga bahan pada Radar Risiko Anda.',
    url: safeUrl,
    tag: input.tag.trim().slice(0, 80) || `mg-${input.category}`,
    category: input.category,
  };
}

export interface PushSendTarget {
  id: string;
  endpoint: string;
  p256dh: string;
  authSecret: string;
}

export interface PushDispatchResult {
  status: 'sent' | 'expired' | 'failed' | 'skipped';
  httpStatus?: number;
  errorCode?: string;
}

export interface WebPushDispatcher {
  readonly configured: boolean;
  readonly publicKey: string;
  send(target: PushSendTarget, payload: PrivacySafePushPayload): Promise<PushDispatchResult>;
}

export type PushSendOverrideFn = (
  target: PushSendTarget,
  payload: PrivacySafePushPayload
) => Promise<PushDispatchResult>;

export function createWebPushDispatcher(options: {
  publicKey: string;
  privateKey: string;
  subject: string;
  sendOverride?: PushSendOverrideFn;
}): WebPushDispatcher {
  const configured = Boolean(
    options.sendOverride || (options.publicKey && options.privateKey && options.subject)
  );

  if (!options.sendOverride && options.publicKey && options.privateKey && options.subject) {
    try {
      webpush.setVapidDetails(options.subject, options.publicKey, options.privateKey);
    } catch {
      // Handled safely via configured flag on send
    }
  }

  return {
    configured,
    publicKey: options.publicKey,

    async send(target: PushSendTarget, rawPayload: PrivacySafePushPayload): Promise<PushDispatchResult> {
      const endpointCheck = validatePushEndpointUrl(target.endpoint);
      if (!endpointCheck.ok) {
        return { status: 'failed', httpStatus: 400, errorCode: 'INVALID_ENDPOINT_SSRF_BLOCKED' };
      }

      if (!configured) {
        return { status: 'skipped', errorCode: 'VAPID_NOT_CONFIGURED' };
      }

      const safePayload = sanitizeLockScreenPushPayload(rawPayload);

      if (options.sendOverride) {
        return options.sendOverride(target, safePayload);
      }

      try {
        const res = await webpush.sendNotification(
          {
            endpoint: endpointCheck.url,
            keys: {
              p256dh: target.p256dh,
              auth: target.authSecret,
            },
          },
          JSON.stringify(safePayload),
          {
            TTL: 12 * 60 * 60, // 12 hours
            timeout: 10_000,
          }
        );
        return {
          status: 'sent',
          httpStatus: res.statusCode,
        };
      } catch (err: unknown) {
        const statusCode =
          typeof err === 'object' && err !== null && 'statusCode' in err
            ? Number((err as { statusCode?: unknown }).statusCode)
            : undefined;
        if (statusCode === 404 || statusCode === 410) {
          return {
            status: 'expired',
            httpStatus: statusCode,
            errorCode: `SUBSCRIPTION_EXPIRED_${statusCode}`,
          };
        }
        return {
          status: 'failed',
          httpStatus: Number.isFinite(statusCode) ? statusCode : undefined,
          errorCode: statusCode ? `PUSH_HTTP_${statusCode}` : 'PUSH_NETWORK_ERROR',
        };
      }
    },
  };
}
