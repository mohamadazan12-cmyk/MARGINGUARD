export interface BeforeInstallPromptEvent extends Event {
  prompt: () => Promise<void>;
  userChoice: Promise<{ outcome: 'accepted' | 'dismissed'; platform: string }>;
}

export interface PwaState {
  swSupported: boolean;
  swRegistered: boolean;
  isStandalone: boolean;
  isIos: boolean;
  isAndroid: boolean;
  canPromptInstall: boolean;
  updateAvailable: boolean;
}

type PwaListener = (state: PwaState) => void;

let deferredInstallPrompt: BeforeInstallPromptEvent | null = null;
let waitingWorker: ServiceWorker | null = null;
let activeRegistration: ServiceWorkerRegistration | null = null;
let initialized = false;
const listeners = new Set<PwaListener>();

function detectPlatform() {
  if (typeof window === 'undefined' || typeof navigator === 'undefined') {
    return { isIos: false, isAndroid: false, isStandalone: false };
  }
  const ua = navigator.userAgent || '';
  const isIos =
    /iPad|iPhone|iPod/i.test(ua) ||
    (navigator.platform === 'MacIntel' && (navigator.maxTouchPoints ?? 0) > 1);
  const isAndroid = /Android/i.test(ua);
  const isStandalone = Boolean(
    window.matchMedia?.('(display-mode: standalone)').matches ||
      (navigator as unknown as { standalone?: boolean }).standalone === true
  );
  return { isIos, isAndroid, isStandalone };
}

export function getPwaState(): PwaState {
  const { isIos, isAndroid, isStandalone } = detectPlatform();
  const swSupported = typeof navigator !== 'undefined' && 'serviceWorker' in navigator;
  return {
    swSupported,
    swRegistered: Boolean(activeRegistration),
    isStandalone,
    isIos,
    isAndroid,
    canPromptInstall: Boolean(deferredInstallPrompt && !isStandalone),
    updateAvailable: Boolean(waitingWorker),
  };
}

function notifyListeners() {
  const snap = getPwaState();
  listeners.forEach((fn) => fn(snap));
}

export function subscribePwaState(listener: PwaListener): () => void {
  listeners.add(listener);
  listener(getPwaState());
  return () => {
    listeners.delete(listener);
  };
}

export function initPwa(): void {
  if (initialized || typeof window === 'undefined') return;
  initialized = true;

  window.addEventListener('beforeinstallprompt', (event) => {
    event.preventDefault();
    deferredInstallPrompt = event as BeforeInstallPromptEvent;
    notifyListeners();
  });

  window.addEventListener('appinstalled', () => {
    deferredInstallPrompt = null;
    notifyListeners();
  });

  if (!('serviceWorker' in navigator)) return;

  // Register Service Worker safely without blocking initial page render
  const register = () => {
    navigator.serviceWorker
      .register('/sw.js', { scope: '/' })
      .then((reg) => {
        activeRegistration = reg;
        if (reg.waiting) {
          waitingWorker = reg.waiting;
        }
        reg.addEventListener('updatefound', () => {
          const installing = reg.installing;
          if (!installing) return;
          installing.addEventListener('statechange', () => {
            if (installing.state === 'installed' && navigator.serviceWorker.controller) {
              waitingWorker = installing;
              notifyListeners();
            }
          });
        });
        notifyListeners();
      })
      .catch(() => {
        // Non-fatal in restricted or insecure contexts
      });
  };

  const scheduleRegister = () => {
    const ric = (window as unknown as { requestIdleCallback?: (cb: () => void, opts?: { timeout: number }) => void })
      .requestIdleCallback;
    if (typeof ric === 'function') {
      ric(register, { timeout: 2500 });
    } else {
      window.setTimeout(register, 1200);
    }
  };

  if (document.readyState === 'complete') {
    scheduleRegister();
  } else {
    window.addEventListener('load', scheduleRegister, { once: true });
  }
}

export async function promptPwaInstall(): Promise<'accepted' | 'dismissed' | 'unavailable'> {
  if (!deferredInstallPrompt) return 'unavailable';
  const evt = deferredInstallPrompt;
  deferredInstallPrompt = null;
  notifyListeners();
  await evt.prompt();
  const choice = await evt.userChoice;
  notifyListeners();
  return choice.outcome;
}

export function applyPwaUpdate(): void {
  if (!waitingWorker) return;
  const onControllerChange = () => {
    window.location.reload();
  };
  navigator.serviceWorker?.addEventListener('controllerchange', onControllerChange, { once: true });
  waitingWorker.postMessage({ type: 'SKIP_WAITING' });
  waitingWorker = null;
  notifyListeners();
}

export async function getActiveSwRegistration(): Promise<ServiceWorkerRegistration | null> {
  if (typeof navigator === 'undefined' || !('serviceWorker' in navigator)) return null;
  if (activeRegistration) return activeRegistration;
  try {
    const existing = await navigator.serviceWorker.getRegistration('/');
    if (existing) {
      activeRegistration = existing;
      return existing;
    }
    const created = await navigator.serviceWorker.register('/sw.js', { scope: '/' });
    activeRegistration = created;
    return created;
  } catch {
    return null;
  }
}

export async function clearServiceWorkerCachesOnLogout(): Promise<void> {
  if (typeof navigator === 'undefined' || !('serviceWorker' in navigator)) return;
  try {
    const reg = await navigator.serviceWorker.getRegistration('/');
    reg?.active?.postMessage({ type: 'CLEAR_RUNTIME_CACHES' });
  } catch {
    // Ignore restricted SW context
  }
}

export function urlBase64ToUint8Array(base64String: string): Uint8Array<ArrayBuffer> {
  const padding = '='.repeat((4 - (base64String.length % 4)) % 4);
  const base64 = (base64String + padding).replace(/-/g, '+').replace(/_/g, '/');
  const rawData = window.atob(base64);
  const buffer = new ArrayBuffer(rawData.length);
  const outputArray = new Uint8Array(buffer);
  for (let i = 0; i < rawData.length; ++i) {
    outputArray[i] = rawData.charCodeAt(i);
  }
  return outputArray;
}
