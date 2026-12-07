export function formatRp(value: number | null | undefined, options?: { showSign?: boolean }): string {
  if (value === null || value === undefined || !Number.isFinite(value)) {
    return 'Belum dapat dihitung';
  }
  const rounded = Math.round(value);
  const abs = Math.abs(rounded);
  const formatted = new Intl.NumberFormat('id-ID').format(abs);
  if (rounded < 0) return `-Rp${formatted}`;
  if (options?.showSign && rounded > 0) return `+Rp${formatted}`;
  return `Rp${formatted}`;
}

export function formatPct(
  value: number | null | undefined,
  options?: { suffix?: string; showSign?: boolean }
): string {
  if (value === null || value === undefined || !Number.isFinite(value)) {
    return 'Belum dapat dihitung';
  }
  const suffix = options?.suffix ?? '%';
  const sign = options?.showSign && value > 0 ? '+' : value < 0 ? '-' : '';
  const absFormatted = Math.abs(value).toFixed(2).replace('.', ',');
  return `${sign}${absFormatted}${suffix}`;
}

export function formatNumberId(value: number | null | undefined): string {
  if (value === null || value === undefined || !Number.isFinite(value)) {
    return 'Belum dapat dihitung';
  }
  return new Intl.NumberFormat('id-ID', { maximumFractionDigits: 4 }).format(value);
}

export function formatDateId(dateStr: string | null | undefined): string {
  if (!dateStr) return '—';
  const parsed = new Date(`${dateStr}T00:00:00+07:00`);
  if (Number.isNaN(parsed.getTime())) return dateStr;
  return new Intl.DateTimeFormat('id-ID', {
    day: 'numeric',
    month: 'short',
    year: 'numeric',
    timeZone: 'Asia/Jakarta',
  }).format(parsed);
}

export function generateId(prefix: string): string {
  if (typeof crypto !== 'undefined' && typeof crypto.randomUUID === 'function') {
    return `${prefix}-${crypto.randomUUID().slice(0, 12)}`;
  }
  return `${prefix}-${Date.now()}-${Math.random().toString(36).slice(2, 8)}`;
}
