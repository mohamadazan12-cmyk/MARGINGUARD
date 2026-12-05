import type { PersistedAppState } from '../domain/types';

export class StoragePersistenceError extends Error {
  constructor(message: string, public readonly causeError?: unknown) {
    super(message);
    this.name = 'StoragePersistenceError';
  }
}

export class DomainOwnershipError extends Error {
  constructor(message: string) {
    super(message);
    this.name = 'DomainOwnershipError';
  }
}

export interface LoadStateResult {
  state: PersistedAppState;
  quarantinedNotice: string | null;
}

/**
 * Storage repository abstraction (PRD Section 9.3).
 * Decouples business mutations from persistence backend so LocalStorage can later
 * be swapped with Supabase/IndexedDB without changing domain or UI logic.
 */
export interface AppStateRepository {
  load(): LoadStateResult;
  save(nextState: PersistedAppState): void;
  clearQuarantine(): void;
}
