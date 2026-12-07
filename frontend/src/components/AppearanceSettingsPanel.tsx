import { useEffect, useState } from 'react';
import { Check, Monitor, Moon, RotateCcw, Sun } from 'lucide-react';
import {
  DEFAULT_APPEARANCE,
  PALETTE_CATALOG,
  loadAppearancePreferences,
  resetAppearancePreferences,
  resolveEffectiveTheme,
  saveAppearancePreferences,
  type AppearancePreferences,
  type PaletteId,
  type ThemeMode,
} from '../theme/appearance';
import { Button, Card, StatusBadge } from './ui';

const MODE_OPTIONS: Array<{
  id: ThemeMode;
  label: string;
  desc: string;
  icon: typeof Sun;
}> = [
  { id: 'light', label: 'Terang', desc: 'Tampilan cerah untuk pemakaian siang hari.', icon: Sun },
  { id: 'dark', label: 'Gelap', desc: 'Mengurangi silau di ruangan redup.', icon: Moon },
  {
    id: 'system',
    label: 'Ikuti Perangkat',
    desc: 'Otomatis menyesuaikan mode sistem perangkat Anda.',
    icon: Monitor,
  },
];

export function AppearanceSettingsPanel({
  onFeedback,
}: {
  onFeedback?: (message: string) => void;
} = {}) {
  const [prefs, setPrefs] = useState<AppearancePreferences>(() => loadAppearancePreferences());
  const [effectiveTheme, setEffectiveTheme] = useState<'light' | 'dark'>(() =>
    resolveEffectiveTheme(loadAppearancePreferences().mode)
  );

  useEffect(() => {
    const media =
      typeof window !== 'undefined' && typeof window.matchMedia === 'function'
        ? window.matchMedia('(prefers-color-scheme: dark)')
        : null;

    const handleMedia = (e: MediaQueryListEvent) => {
      if (prefs.mode === 'system') {
        setEffectiveTheme(e.matches ? 'dark' : 'light');
      }
    };
    media?.addEventListener('change', handleMedia);
    return () => media?.removeEventListener('change', handleMedia);
  }, [prefs.mode]);

  const handleModeChange = (mode: ThemeMode) => {
    const next: AppearancePreferences = { ...prefs, mode };
    setPrefs(next);
    const resolved = saveAppearancePreferences(next);
    setEffectiveTheme(resolved);
    const label = MODE_OPTIONS.find((m) => m.id === mode)?.label ?? mode;
    onFeedback?.(`Mode tema diubah ke "${label}".`);
  };

  const handlePaletteChange = (palette: PaletteId) => {
    const next: AppearancePreferences = { ...prefs, palette };
    setPrefs(next);
    const resolved = saveAppearancePreferences(next);
    setEffectiveTheme(resolved);
    const palName = PALETTE_CATALOG.find((p) => p.id === palette)?.name ?? palette;
    onFeedback?.(`Palet warna "${palName}" diterapkan.`);
  };

  const handleReset = () => {
    const reset = resetAppearancePreferences();
    setPrefs(reset);
    setEffectiveTheme('light');
    onFeedback?.('Tampilan dikembalikan ke pengaturan bawaan.');
  };

  const isDefault =
    prefs.mode === DEFAULT_APPEARANCE.mode && prefs.palette === DEFAULT_APPEARANCE.palette;

  return (
    <Card className="space-y-5" >
      <div
        className="flex flex-wrap items-start justify-between gap-3 border-b border-[var(--border-subtle)] pb-4"
        data-testid="appearance-settings"
      >
        <div>
          <div className="flex flex-wrap items-center gap-2">
            <h2 className="text-base font-semibold text-[var(--foreground)]">Tampilan</h2>
            <StatusBadge tone="accent">
              {effectiveTheme === 'dark' ? 'Mode Gelap Aktif' : 'Mode Terang Aktif'}
            </StatusBadge>
          </div>
          <p className="mt-1 text-xs leading-relaxed text-[var(--foreground-muted)]">
            Atur mode warna dan palet aplikasi sesuai kenyamanan mata Anda. Perubahan diterapkan langsung secara lokal tanpa memengaruhi data usaha atau transaksi.
          </p>
        </div>
        <Button
          size="sm"
          variant="secondary"
          disabled={isDefault}
          onClick={handleReset}
          data-testid="btn-reset-appearance"
        >
          <RotateCcw className="h-3.5 w-3.5" aria-hidden="true" />
          Kembali ke Tampilan Bawaan
        </Button>
      </div>

      {/* Mode Selector: Terang / Gelap / Ikuti Perangkat */}
      <div className="space-y-2.5">
        <p className="text-xs font-semibold text-[var(--foreground-secondary)]">Mode Tema</p>
        <div className="grid gap-2.5 sm:grid-cols-3" role="radiogroup" aria-label="Pilih mode tema">
          {MODE_OPTIONS.map((opt) => {
            const Icon = opt.icon;
            const active = prefs.mode === opt.id;
            return (
              <button
                key={opt.id}
                type="button"
                role="radio"
                aria-checked={active}
                data-testid={`theme-mode-${opt.id}`}
                onClick={() => handleModeChange(opt.id)}
                className={`flex min-h-[44px] cursor-pointer items-start gap-3 rounded-[16px] border p-3.5 text-left transition-colors duration-150 ${
                  active
                    ? 'border-[var(--primary)] bg-[var(--primary-soft)] text-[var(--foreground)] ring-1 ring-[var(--primary)]'
                    : 'border-[var(--border)] bg-[var(--surface)] text-[var(--foreground-secondary)] hover:bg-[var(--surface-muted)]'
                }`}
              >
                <span
                  className={`mt-0.5 flex h-8 w-8 shrink-0 items-center justify-center rounded-[10px] border ${
                    active
                      ? 'border-[var(--primary-soft-border)] bg-[var(--primary)] text-[var(--primary-foreground)]'
                      : 'border-[var(--border)] bg-[var(--surface-muted)] text-[var(--foreground-muted)]'
                  }`}
                >
                  <Icon className="h-4 w-4" aria-hidden="true" />
                </span>
                <span className="min-w-0 flex-1">
                  <span className="flex items-center justify-between gap-1 text-sm font-semibold text-[var(--foreground)]">
                    {opt.label}
                    {active && (
                      <Check className="h-4 w-4 shrink-0 text-[var(--primary-text)]" aria-hidden="true" />
                    )}
                  </span>
                  <span className="mt-0.5 block text-xs leading-snug text-[var(--foreground-muted)]">
                    {opt.desc}
                  </span>
                </span>
              </button>
            );
          })}
        </div>
      </div>

      {/* 10 Color Palettes & Wallpaper Grid */}
      <div className="space-y-2.5">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <p className="text-xs font-semibold text-[var(--foreground-secondary)]">
            Palet Warna &amp; Latar (10 Pilihan)
          </p>
          <span className="text-[11px] text-[var(--foreground-muted)]">
            Warna semantik status (untung, peringatan, risiko) tetap konsisten di semua palet.
          </span>
        </div>

        <div
          className="grid gap-2.5 sm:grid-cols-2 lg:grid-cols-5"
          role="radiogroup"
          aria-label="Pilih palet warna MarginGuard"
        >
          {PALETTE_CATALOG.map((pal) => {
            const active = prefs.palette === pal.id;
            const canvasPreview =
              effectiveTheme === 'dark' ? pal.swatches.darkCanvas : pal.swatches.lightCanvas;
            return (
              <button
                key={pal.id}
                type="button"
                role="radio"
                aria-checked={active}
                data-testid={`palette-card-${pal.id}`}
                onClick={() => handlePaletteChange(pal.id)}
                className={`group flex cursor-pointer flex-col justify-between rounded-[16px] border p-3 text-left transition-colors duration-150 ${
                  active
                    ? 'border-[var(--primary)] bg-[var(--primary-soft)] ring-1 ring-[var(--primary)]'
                    : 'border-[var(--border)] bg-[var(--surface)] hover:border-[var(--border-strong)] hover:bg-[var(--surface-muted)]'
                }`}
              >
                {/* Mini preview bento showing wallpaper + active ink pill + Oritics tick accent */}
                <div
                  className={`mb-2.5 flex h-12 w-full items-center justify-between gap-2 rounded-[11px] border px-2.5 ${
                    effectiveTheme === 'dark' ? 'border-white/12' : 'border-black/10'
                  }`}
                  style={{ backgroundColor: canvasPreview }}
                  aria-hidden="true"
                >
                  <div className="flex items-center gap-1.5">
                    <span
                      className={`h-5 w-7 rounded-full border ${
                        effectiveTheme === 'dark' ? 'border-white/15' : 'border-black/10'
                      }`}
                      style={{ backgroundColor: pal.swatches.text }}
                    />
                    <span
                      className={`h-5 w-5 rounded-full border ${
                        effectiveTheme === 'dark' ? 'border-white/15' : 'border-black/10'
                      }`}
                      style={{ backgroundColor: pal.swatches.accent }}
                    />
                  </div>
                  <div className="flex items-center gap-[2px]">
                    {[1, 1, 1, 0.35, 0.35].map((op, i) => (
                      <span
                        key={i}
                        className="h-3.5 w-[3px] rounded-full"
                        style={{ backgroundColor: pal.swatches.accent, opacity: op }}
                      />
                    ))}
                  </div>
                </div>

                <div>
                  <div className="flex items-center justify-between gap-1">
                    <span className="text-xs font-semibold text-[var(--foreground)]">
                      {pal.name}
                    </span>
                    {active && (
                      <span
                        className="inline-flex h-4 w-4 items-center justify-center rounded-full bg-[var(--primary)] text-[var(--primary-foreground)]"
                        aria-label="Palet aktif"
                      >
                        <Check className="h-2.5 w-2.5" aria-hidden="true" />
                      </span>
                    )}
                  </div>
                  <p className="mt-1 line-clamp-2 text-[11px] leading-snug text-[var(--foreground-muted)]">
                    {pal.description}
                  </p>
                </div>
              </button>
            );
          })}
        </div>
      </div>
    </Card>
  );
}
