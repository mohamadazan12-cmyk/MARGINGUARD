import type { Ingredient, IngredientPriceEntry } from './types';

export function getJakartaToday(): string {
  return new Intl.DateTimeFormat('en-CA', {
    timeZone: 'Asia/Jakarta',
    year: 'numeric',
    month: '2-digit',
    day: '2-digit',
  }).format(new Date());
}

export function calendarDaysDiff(olderDate: string, newerDate: string): number {
  const olderMs = Date.parse(`${olderDate}T00:00:00Z`);
  const newerMs = Date.parse(`${newerDate}T00:00:00Z`);
  if (!Number.isFinite(olderMs) || !Number.isFinite(newerMs)) return Number.NaN;
  return Math.floor((newerMs - olderMs) / (24 * 60 * 60 * 1000));
}

/**
 * BR12: Latest actual/quoted unit price is determined by actualDate DESC,
 * tie-broken deterministically by recordedAt DESC, then id DESC.
 * Backdated entries never overwrite newer prices.
 */
export function sortPriceEntriesLatestFirst(
  entries: IngredientPriceEntry[]
): IngredientPriceEntry[] {
  return [...entries]
    .filter((e) => !e.deletedAt)
    .sort((a, b) => {
      const dateCmp = b.actualDate.localeCompare(a.actualDate);
      if (dateCmp !== 0) return dateCmp;
      const recCmp = b.recordedAt.localeCompare(a.recordedAt);
      if (recCmp !== 0) return recCmp;
      return b.id.localeCompare(a.id);
    });
}

export function getLatestPriceEntry(
  entries: IngredientPriceEntry[],
  ingredientId: string,
  businessId: string,
  asOfDate?: string
): IngredientPriceEntry | null {
  const filtered = entries.filter(
    (e) =>
      !e.deletedAt &&
      e.businessId === businessId &&
      e.ingredientId === ingredientId &&
      (!asOfDate || e.actualDate <= asOfDate)
  );
  if (filtered.length === 0) return null;
  return sortPriceEntriesLatestFirst(filtered)[0] ?? null;
}

export function getIngredientPriceHistory(
  entries: IngredientPriceEntry[],
  ingredientId: string,
  businessId: string
): IngredientPriceEntry[] {
  const filtered = entries.filter(
    (e) => !e.deletedAt && e.businessId === businessId && e.ingredientId === ingredientId
  );
  return sortPriceEntriesLatestFirst(filtered);
}

/**
 * F02.8: Manual ingredient price staleness heuristic (default 14 days).
 */
export function isManualPriceStale(
  ingredient: Ingredient,
  latestEntry: IngredientPriceEntry | null,
  todayJakarta: string,
  staleThresholdDays = 14
): { isStale: boolean; ageDays: number | null } {
  if (!latestEntry) {
    return { isStale: ingredient.mappingType === 'manual', ageDays: null };
  }
  const ageDays = calendarDaysDiff(latestEntry.actualDate, todayJakarta);
  if (!Number.isFinite(ageDays)) {
    return { isStale: false, ageDays: null };
  }
  const isStale = ingredient.mappingType === 'manual' && ageDays > staleThresholdDays;
  return { isStale, ageDays };
}

export function buildLatestPriceMap(
  ingredients: Ingredient[],
  entries: IngredientPriceEntry[],
  businessId: string,
  asOfDate?: string
): Record<string, IngredientPriceEntry | null> {
  const map: Record<string, IngredientPriceEntry | null> = {};
  for (const ing of ingredients) {
    if (ing.businessId !== businessId) continue;
    map[ing.id] = getLatestPriceEntry(entries, ing.id, businessId, asOfDate);
  }
  return map;
}
