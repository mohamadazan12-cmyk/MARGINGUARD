interface CacheEntry<T> {
  value: T;
  fetchedAt: number;
  expiresAt: number;
}

/**
 * Bounded in-memory cache with stale-snapshot preservation and request coalescing.
 * Never overwrites a last-known valid entry on upstream failure.
 */
export class BoundedCoalescingCache<T> {
  private readonly store = new Map<string, CacheEntry<T>>();
  private readonly inflight = new Map<string, Promise<T>>();

  constructor(private readonly maxEntries = 200) {}

  getFresh(key: string, now = Date.now()): T | undefined {
    const entry = this.store.get(key);
    if (!entry) return undefined;
    if (now <= entry.expiresAt) {
      return entry.value;
    }
    return undefined;
  }

  getLastValid(key: string): { value: T; fetchedAt: number } | undefined {
    const entry = this.store.get(key);
    if (!entry) return undefined;
    return { value: entry.value, fetchedAt: entry.fetchedAt };
  }

  set(key: string, value: T, ttlMs: number, now = Date.now()): void {
    if (this.store.has(key)) {
      this.store.delete(key);
    } else if (this.store.size >= this.maxEntries) {
      const oldestKey = this.store.keys().next().value;
      if (oldestKey !== undefined) {
        this.store.delete(oldestKey);
      }
    }
    this.store.set(key, {
      value,
      fetchedAt: now,
      expiresAt: now + ttlMs,
    });
  }

  /**
   * Coalesce concurrent upstream fetches for the exact same cache key.
   */
  coalesce(key: string, fetcher: () => Promise<T>): Promise<T> {
    const existing = this.inflight.get(key);
    if (existing) {
      return existing;
    }
    const promise = fetcher().finally(() => {
      this.inflight.delete(key);
    });
    this.inflight.set(key, promise);
    return promise;
  }

  clear(): void {
    this.store.clear();
    this.inflight.clear();
  }
}
