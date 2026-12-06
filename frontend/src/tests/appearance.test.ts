import { describe, expect, it, beforeEach } from 'vitest';
import {
  APPEARANCE_STORAGE_KEY,
  DEFAULT_APPEARANCE,
  PALETTE_CATALOG,
  applyAppearanceToDom,
  loadAppearancePreferences,
  resetAppearancePreferences,
  resolveEffectiveTheme,
  saveAppearancePreferences,
} from '../theme/appearance';

describe('Appearance System (Phase 2)', () => {
  beforeEach(() => {
    window.localStorage.clear();
    document.documentElement.removeAttribute('data-theme');
    document.documentElement.removeAttribute('data-palette');
  });

  it('defaults to Light Mode + Ink & Cobalt when localStorage is empty', () => {
    const prefs = loadAppearancePreferences();
    expect(prefs).toEqual({ mode: 'light', palette: 'ink-cobalt' });
    expect(PALETTE_CATALOG).toHaveLength(10);
    expect(PALETTE_CATALOG[0]?.id).toBe('ink-cobalt');
  });

  it('falls back safely when localStorage contains malformed or unknown values', () => {
    window.localStorage.setItem(APPEARANCE_STORAGE_KEY, '{bad-json');
    expect(loadAppearancePreferences()).toEqual(DEFAULT_APPEARANCE);

    window.localStorage.setItem(
      APPEARANCE_STORAGE_KEY,
      JSON.stringify({ mode: 'neon', palette: 'unknown-theme' })
    );
    expect(loadAppearancePreferences()).toEqual(DEFAULT_APPEARANCE);
  });

  it('resolves Light, Dark, and System modes accurately', () => {
    expect(resolveEffectiveTheme('light', true)).toBe('light');
    expect(resolveEffectiveTheme('dark', false)).toBe('dark');
    expect(resolveEffectiveTheme('system', false)).toBe('light');
    expect(resolveEffectiveTheme('system', true)).toBe('dark');
  });

  it('persists and applies all 10 palettes in both light and dark modes without touching business data', () => {
    window.localStorage.setItem('marginguard:v2:state', '{"untouched":true}');
    for (const palette of PALETTE_CATALOG) {
      for (const mode of ['light', 'dark'] as const) {
        const resolved = saveAppearancePreferences({ mode, palette: palette.id });
        expect(resolved).toBe(mode);
        expect(document.documentElement.dataset.theme).toBe(mode);
        expect(document.documentElement.dataset.palette).toBe(palette.id);
        expect(loadAppearancePreferences()).toEqual({ mode, palette: palette.id });
      }
    }
    expect(window.localStorage.getItem('marginguard:v2:state')).toBe('{"untouched":true}');
  });

  it('resets back to default Light + Ink & Cobalt cleanly', () => {
    saveAppearancePreferences({ mode: 'dark', palette: 'terracotta' });
    const reset = resetAppearancePreferences();
    expect(reset).toEqual(DEFAULT_APPEARANCE);
    expect(document.documentElement.dataset.theme).toBe('light');
    expect(document.documentElement.dataset.palette).toBe('ink-cobalt');
  });

  it('applies system preference directly to DOM attributes', () => {
    applyAppearanceToDom({ mode: 'system', palette: 'midnight' }, true);
    expect(document.documentElement.dataset.theme).toBe('dark');
    expect(document.documentElement.dataset.palette).toBe('midnight');
  });
});
