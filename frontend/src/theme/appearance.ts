export type ThemeMode = 'light' | 'dark' | 'system';

export type PaletteId =
  | 'ink-cobalt'
  | 'graphite'
  | 'midnight'
  | 'sandstone'
  | 'burgundy'
  | 'terracotta'
  | 'slate'
  | 'plum'
  | 'copper'
  | 'monochrome';

export interface AppearancePreferences {
  mode: ThemeMode;
  palette: PaletteId;
}

export interface PaletteDefinition {
  id: PaletteId;
  name: string;
  description: string;
  /** Preview swatches matching the Section 6 specification (Text | Accent | Light Wallpaper | Dark Wallpaper) */
  swatches: {
    text: string;
    accent: string;
    lightCanvas: string;
    darkCanvas: string;
  };
}

export const APPEARANCE_STORAGE_KEY = 'marginguard:v2:appearance';

export const DEFAULT_APPEARANCE: AppearancePreferences = {
  mode: 'light',
  palette: 'ink-cobalt',
};

export const PALETTE_CATALOG: readonly PaletteDefinition[] = [
  {
    id: 'ink-cobalt',
    name: 'Ink & Cobalt',
    description: 'Bawaan MarginGuard — netral hangat dengan aksen cobalt tegas.',
    swatches: {
      text: '#18181B',
      accent: '#2453D4',
      lightCanvas: '#F5F5F3',
      darkCanvas: '#0E1117',
    },
  },
  {
    id: 'graphite',
    name: 'Graphite',
    description: 'Abu-abu mineral presisi untuk fokus penuh pada angka.',
    swatches: {
      text: '#27272A',
      accent: '#52525B',
      lightCanvas: '#F4F4F5',
      darkCanvas: '#111113',
    },
  },
  {
    id: 'midnight',
    name: 'Midnight',
    description: 'Biru malam tenang dengan latar dingin yang bersih.',
    swatches: {
      text: '#172033',
      accent: '#42618F',
      lightCanvas: '#E9EDF3',
      darkCanvas: '#0B111E',
    },
  },
  {
    id: 'sandstone',
    name: 'Sandstone',
    description: 'Nuansa kertas batu pasir hangat dan nyaman dibaca lama.',
    swatches: {
      text: '#39332B',
      accent: '#9B7959',
      lightCanvas: '#F4F0E8',
      darkCanvas: '#161310',
    },
  },
  {
    id: 'burgundy',
    name: 'Burgundy',
    description: 'Aksen merah anggur editorial yang elegan dan terkendali.',
    swatches: {
      text: '#302327',
      accent: '#8B3A50',
      lightCanvas: '#F3E9EC',
      darkCanvas: '#150F11',
    },
  },
  {
    id: 'terracotta',
    name: 'Terracotta',
    description: 'Sentuhan tanah liat hangat khas kuliner nusantara.',
    swatches: {
      text: '#3A2925',
      accent: '#AE644B',
      lightCanvas: '#F5EDE8',
      darkCanvas: '#17110F',
    },
  },
  {
    id: 'slate',
    name: 'Slate',
    description: 'Biru baja sejuk dengan kontras bersih untuk tabel data.',
    swatches: {
      text: '#293540',
      accent: '#607D96',
      lightCanvas: '#E8EDF0',
      darkCanvas: '#0F1419',
    },
  },
  {
    id: 'plum',
    name: 'Plum',
    description: 'Ungu gelap lembut yang tenang tanpa efek neon.',
    swatches: {
      text: '#30283B',
      accent: '#78628D',
      lightCanvas: '#F0EBF4',
      darkCanvas: '#141019',
    },
  },
  {
    id: 'copper',
    name: 'Copper',
    description: 'Tembaga hangat berkarakter profesional dan seimbang.',
    swatches: {
      text: '#352C25',
      accent: '#A26C40',
      lightCanvas: '#F3EDE5',
      darkCanvas: '#16120F',
    },
  },
  {
    id: 'monochrome',
    name: 'Monochrome',
    description: 'Hitam-putih minimalis berkontras tinggi tanpa distraksi warna.',
    swatches: {
      text: '#171717',
      accent: '#737373',
      lightCanvas: '#F5F5F5',
      darkCanvas: '#0E0E0E',
    },
  },
] as const;

const VALID_PALETTE_IDS = new Set<string>(PALETTE_CATALOG.map((p) => p.id));

export function isValidThemeMode(value: unknown): value is ThemeMode {
  return value === 'light' || value === 'dark' || value === 'system';
}

export function isValidPaletteId(value: unknown): value is PaletteId {
  return typeof value === 'string' && VALID_PALETTE_IDS.has(value);
}

export function getSystemPrefersDark(): boolean {
  if (typeof window === 'undefined' || typeof window.matchMedia !== 'function') {
    return false;
  }
  return window.matchMedia('(prefers-color-scheme: dark)').matches;
}

export function resolveEffectiveTheme(
  mode: ThemeMode,
  systemPrefersDark: boolean = getSystemPrefersDark()
): 'light' | 'dark' {
  if (mode === 'system') {
    return systemPrefersDark ? 'dark' : 'light';
  }
  return mode;
}

export function loadAppearancePreferences(
  storage: Pick<Storage, 'getItem'> | null = typeof window !== 'undefined' ? window.localStorage : null
): AppearancePreferences {
  if (!storage) return { ...DEFAULT_APPEARANCE };
  try {
    const raw = storage.getItem(APPEARANCE_STORAGE_KEY);
    if (!raw) return { ...DEFAULT_APPEARANCE };
    const parsed: unknown = JSON.parse(raw);
    if (!parsed || typeof parsed !== 'object') return { ...DEFAULT_APPEARANCE };
    const candidate = parsed as Record<string, unknown>;
    return {
      mode: isValidThemeMode(candidate.mode) ? candidate.mode : DEFAULT_APPEARANCE.mode,
      palette: isValidPaletteId(candidate.palette)
        ? candidate.palette
        : DEFAULT_APPEARANCE.palette,
    };
  } catch {
    return { ...DEFAULT_APPEARANCE };
  }
}

export function applyAppearanceToDom(
  prefs: AppearancePreferences,
  systemPrefersDark?: boolean
): 'light' | 'dark' {
  const resolved = resolveEffectiveTheme(prefs.mode, systemPrefersDark);
  if (typeof document !== 'undefined') {
    const root = document.documentElement;
    root.dataset.theme = resolved;
    root.dataset.palette = prefs.palette;
    root.style.colorScheme = resolved;
  }
  return resolved;
}

export function saveAppearancePreferences(
  prefs: AppearancePreferences,
  storage: Pick<Storage, 'setItem'> | null = typeof window !== 'undefined' ? window.localStorage : null
): 'light' | 'dark' {
  const sanitized: AppearancePreferences = {
    mode: isValidThemeMode(prefs.mode) ? prefs.mode : DEFAULT_APPEARANCE.mode,
    palette: isValidPaletteId(prefs.palette) ? prefs.palette : DEFAULT_APPEARANCE.palette,
  };
  try {
    storage?.setItem(APPEARANCE_STORAGE_KEY, JSON.stringify(sanitized));
  } catch {
    // Ignore storage quota/privacy mode failures; DOM theme still applies smoothly
  }
  const resolved = applyAppearanceToDom(sanitized);
  if (typeof window !== 'undefined') {
    window.dispatchEvent(new CustomEvent('marginguard:appearance-change', { detail: sanitized }));
  }
  return resolved;
}

export function resetAppearancePreferences(): AppearancePreferences {
  saveAppearancePreferences(DEFAULT_APPEARANCE);
  return { ...DEFAULT_APPEARANCE };
}

/**
 * Listens for OS dark/light mode changes when mode === 'system', and storage changes across tabs.
 * Never triggers a React re-render of the app tree; only mutates <html> data-theme/data-palette attributes.
 */
export function subscribeAppearanceSync(): () => void {
  if (typeof window === 'undefined') return () => {};

  const syncFromStorage = () => {
    const prefs = loadAppearancePreferences();
    applyAppearanceToDom(prefs);
  };

  syncFromStorage();

  const mediaQuery =
    typeof window.matchMedia === 'function'
      ? window.matchMedia('(prefers-color-scheme: dark)')
      : null;

  const handleMediaChange = (event: MediaQueryListEvent) => {
    const prefs = loadAppearancePreferences();
    if (prefs.mode === 'system') {
      applyAppearanceToDom(prefs, event.matches);
    }
  };

  const handleStorage = (event: StorageEvent) => {
    if (event.key === APPEARANCE_STORAGE_KEY) {
      syncFromStorage();
    }
  };

  mediaQuery?.addEventListener('change', handleMediaChange);
  window.addEventListener('storage', handleStorage);

  return () => {
    mediaQuery?.removeEventListener('change', handleMediaChange);
    window.removeEventListener('storage', handleStorage);
  };
}
