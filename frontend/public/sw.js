/* eslint-disable no-restricted-globals */
/**
 * MarginGuard Service Worker — Phase 3.1
 * Security Invariants:
 * 1. ONLY caches public static shell assets (/offline.html, /manifest.webmanifest, /icons/*, hashed /assets/*).
 * 2. NEVER caches Authorization headers, /api/*, /auth/*, Supabase URLs, POST/PUT/PATCH/DELETE mutations,
 *    or any response marked `private` / `no-store`.
 * 3. Navigation requests are strictly network-first with fallback to /offline.html (never serves stale account HTML).
 * 4. Logout triggers CLEAR_RUNTIME_CACHES to purge runtime caches and close notifications.
 * 5. Push notification click validates relative same-origin target paths only (anti-open-redirect).
 */

const SHELL_CACHE = 'marginguard-public-shell-v1';
const RUNTIME_ASSET_CACHE = 'marginguard-static-assets-v1';

const PRECACHE_PUBLIC_URLS = [
  '/offline.html',
  '/manifest.webmanifest',
  '/favicon.png',
  '/marginguard-logo.png',
];

function isSafeStaticAssetPath(pathname) {
  return (
    pathname.startsWith('/assets/') ||
    pathname.startsWith('/icons/') ||
    pathname === '/favicon.png' ||
    pathname === '/marginguard-logo.png' ||
    pathname === '/manifest.webmanifest' ||
    pathname === '/offline.html'
  );
}

function isSensitiveOrDynamicRequest(request, url) {
  if (request.method !== 'GET') return true;
  if (url.origin !== self.location.origin) return true;
  if (url.pathname.startsWith('/api/')) return true;
  if (url.pathname.startsWith('/auth/')) return true;
  if (url.searchParams.has('code') || url.searchParams.has('access_token')) return true;
  if (request.headers.has('authorization') || request.headers.has('x-mg-client-id')) return true;
  return false;
}

function isCacheablePublicResponse(response) {
  if (!response || !response.ok || response.type !== 'basic') return false;
  const cc = (response.headers.get('cache-control') || '').toLowerCase();
  if (cc.includes('no-store') || cc.includes('private')) return false;
  if (response.headers.has('set-cookie')) return false;
  return true;
}

function sanitizeNotificationTargetUrl(rawUrl) {
  if (typeof rawUrl !== 'string') return '/app/risiko';
  const trimmed = rawUrl.trim();
  if (!trimmed.startsWith('/') || trimmed.startsWith('//') || trimmed.startsWith('/\\')) {
    return '/app/risiko';
  }
  if (!trimmed.startsWith('/app')) return '/app/risiko';
  return trimmed.slice(0, 160);
}

self.addEventListener('install', (event) => {
  event.waitUntil(
    caches
      .open(SHELL_CACHE)
      .then((cache) => cache.addAll(PRECACHE_PUBLIC_URLS))
      .catch(() => {
        // Non-fatal in dev mode when certain assets are served dynamically
      })
  );
});

self.addEventListener('activate', (event) => {
  const validCaches = new Set([SHELL_CACHE, RUNTIME_ASSET_CACHE]);
  event.waitUntil(
    caches
      .keys()
      .then((keys) =>
        Promise.all(keys.filter((k) => !validCaches.has(k)).map((k) => caches.delete(k)))
      )
      .then(() => self.clients.claim())
  );
});

self.addEventListener('message', (event) => {
  const data = event.data;
  if (!data || typeof data !== 'object') return;

  if (data.type === 'SKIP_WAITING') {
    self.skipWaiting();
    return;
  }

  if (data.type === 'CLEAR_RUNTIME_CACHES') {
    event.waitUntil(
      Promise.all([
        caches.delete(RUNTIME_ASSET_CACHE),
        self.registration
          .getNotifications()
          .then((list) => list.forEach((n) => n.close()))
          .catch(() => {}),
      ])
    );
  }
});

self.addEventListener('fetch', (event) => {
  const { request } = event;
  const url = new URL(request.url);

  // Never intercept non-GET, cross-origin (Supabase/PIHPS/Google), /api/*, /auth/*, or authorized requests
  if (isSensitiveOrDynamicRequest(request, url)) {
    return;
  }

  // Navigation requests: Network-First -> /offline.html fallback (never cache authenticated HTML!)
  if (request.mode === 'navigate') {
    event.respondWith(
      fetch(request).catch(async () => {
        const offline = await caches.match('/offline.html');
        return (
          offline ||
          new Response('Anda sedang offline. Periksa koneksi internet Anda.', {
            status: 503,
            headers: { 'Content-Type': 'text/plain; charset=utf-8' },
          })
        );
      })
    );
    return;
  }

  // Public content-hashed static assets ONLY: Cache-First with safe public validation
  if (isSafeStaticAssetPath(url.pathname)) {
    event.respondWith(
      caches.match(request).then(async (cached) => {
        if (cached) return cached;
        const networkRes = await fetch(request);
        if (isCacheablePublicResponse(networkRes)) {
          const clone = networkRes.clone();
          const cache = await caches.open(RUNTIME_ASSET_CACHE);
          void cache.put(request, clone);
        }
        return networkRes;
      })
    );
  }
});

// --- Web Push Notifications (Privacy-Safe Lock Screen) ---
self.addEventListener('push', (event) => {
  let payload = {
    title: 'MarginGuard — Peringatan Harga Bahan',
    body: 'Harga acuan salah satu bahan usaha Anda berubah. Periksa potensi dampaknya di Radar Risiko.',
    url: '/app/risiko',
    tag: 'marginguard-alert',
    category: 'ingredient_price',
  };

  if (event.data) {
    try {
      const parsed = event.data.json();
      if (parsed && typeof parsed === 'object') {
        payload = {
          title:
            typeof parsed.title === 'string' && parsed.title.trim()
              ? parsed.title.trim().slice(0, 120)
              : payload.title,
          body:
            typeof parsed.body === 'string' && parsed.body.trim()
              ? parsed.body.trim().slice(0, 240)
              : payload.body,
          url: sanitizeNotificationTargetUrl(parsed.url),
          tag:
            typeof parsed.tag === 'string' && parsed.tag.trim()
              ? parsed.tag.trim().slice(0, 80)
              : payload.tag,
          category: typeof parsed.category === 'string' ? parsed.category : payload.category,
        };
      }
    } catch {
      // Fall back to safe generic Indonesian alert text
    }
  }

  event.waitUntil(
    self.registration.showNotification(payload.title, {
      body: payload.body,
      icon: '/icons/icon-192.png',
      badge: '/favicon.png',
      tag: payload.tag,
      renotify: false,
      data: {
        url: payload.url,
        category: payload.category,
      },
    })
  );
});

self.addEventListener('notificationclick', (event) => {
  event.notification.close();
  const targetPath = sanitizeNotificationTargetUrl(event.notification?.data?.url);
  const fullTargetUrl = new URL(targetPath, self.location.origin).href;

  event.waitUntil(
    self.clients.matchAll({ type: 'window', includeUncontrolled: true }).then((windowClients) => {
      for (const client of windowClients) {
        if (client.url.startsWith(self.location.origin) && 'focus' in client) {
          return client.focus().then((focused) => {
            if (focused && 'navigate' in focused) {
              return focused.navigate(fullTargetUrl).catch(() => focused);
            }
            return focused;
          });
        }
      }
      if (self.clients.openWindow) {
        return self.clients.openWindow(fullTargetUrl);
      }
      return undefined;
    })
  );
});
