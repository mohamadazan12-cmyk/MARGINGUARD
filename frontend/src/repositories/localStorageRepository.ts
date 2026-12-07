import { migrateLegacyRecipesState } from '../domain/hpp';
import { PersistedAppStateSchema } from '../domain/schemas';
import type { PersistedAppState } from '../domain/types';
import { createInitialAppState } from './demoSeeds';
import {
  StoragePersistenceError,
  type AppStateRepository,
  type LoadStateResult,
} from './types';

export const STORAGE_KEY = 'marginguard:v2:state';
export const QUARANTINE_PREFIX = 'marginguard:v2:quarantine:';

export interface StorageLike {
  getItem(key: string): string | null;
  setItem(key: string, value: string): void;
  removeItem(key: string): void;
}

/**
 * Validated LocalStorage implementation with atomic save & corrupt-data quarantine (PRD 9.3, BR25, T41).
 */
export class LocalStorageAppRepository implements AppStateRepository {
  private readonly storage: StorageLike;
  private lastQuarantineKey: string | null = null;

  constructor(storage?: StorageLike) {
    this.storage = storage ?? window.localStorage;
  }

  load(): LoadStateResult {
    let raw: string | null = null;
    try {
      raw = this.storage.getItem(STORAGE_KEY);
    } catch {
      return {
        state: createInitialAppState(),
        quarantinedNotice:
          'Penyimpanan browser tidak dapat diakses. Aplikasi berjalan dengan data sesi sementara.',
      };
    }

    if (!raw) {
      const initial = createInitialAppState();
      try {
        // createInitialAppState() is deterministic and schema-compliant; avoid heavy
        // synchronous Zod re-parsing during first paint on cold mobile visits.
        this.storage.setItem(STORAGE_KEY, JSON.stringify(initial));
      } catch {
        // Non-fatal on first load if storage is restricted
      }
      return { state: initial, quarantinedNotice: null };
    }

    try {
      const parsedJson = JSON.parse(raw) as unknown;
      const validated = PersistedAppStateSchema.safeParse(parsedJson);
      if (validated.success) {
        const migrated = migrateLegacyRecipesState(validated.data as PersistedAppState);
        if (migrated.migratedProductsCount > 0 || migrated.migratedItemsCount > 0) {
          try {
            this.save(migrated.state);
          } catch {
            // Non-fatal if storage is read-only; keep migrated state in memory
          }
        }
        return {
          state: migrated.state,
          quarantinedNotice: null,
        };
      }
      return this.quarantineAndRecover(
        raw,
        'Struktur data tersimpan tidak sesuai versi skema saat ini.'
      );
    } catch {
      return this.quarantineAndRecover(raw, 'Data JSON pada penyimpanan lokal rusak.');
    }
  }

  private quarantineAndRecover(raw: string, reason: string): LoadStateResult {
    const qKey = `${QUARANTINE_PREFIX}${Date.now()}`;
    this.lastQuarantineKey = qKey;
    try {
      this.storage.setItem(qKey, raw);
    } catch {
      // Ignore secondary quota failure during quarantine
    }
    const fresh = createInitialAppState();
    try {
      this.save(fresh);
    } catch {
      // Non-fatal
    }
    return {
      state: fresh,
      quarantinedNotice: `${reason} Salinan mentah diamankan di penyimpanan lokal (${qKey}) dan status awal dipulihkan agar aplikasi tetap dapat digunakan.`,
    };
  }

  /**
   * Validates full state before committing to storage (atomic from user perspective).
   * Throws StoragePersistenceError on quota or serialization failure — NEVER fakes success (BR25, T41).
   */
  save(nextState: PersistedAppState): void {
    const validated = PersistedAppStateSchema.safeParse(nextState);
    if (!validated.success) {
      throw new StoragePersistenceError(
        `Validasi data gagal sebelum disimpan: ${validated.error.issues[0]?.message ?? 'skema tidak valid'}.`
      );
    }

    try {
      const serialized = JSON.stringify(nextState);
      this.storage.setItem(STORAGE_KEY, serialized);
    } catch (err) {
      throw new StoragePersistenceError(
        'Gagal menyimpan perubahan ke penyimpanan lokal browser (kuota penuh atau akses dibatasi). Perubahan belum tersimpan.',
        err
      );
    }
  }

  clearQuarantine(): void {
    if (this.lastQuarantineKey) {
      try {
        this.storage.removeItem(this.lastQuarantineKey);
      } catch {
        // Ignore
      }
      this.lastQuarantineKey = null;
    }
  }
}
