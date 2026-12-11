import type { Cache, Key, ScopedMutator } from 'swr';
import { defaultIsEqual } from './equality';
import type { StateMutatorCallback, StoreParams } from './types';
import { createRateLimiter, isPromiseLike, type RateLimiter } from './utils';

/**
 * Shared state of one store key in one SWR cache: its rate limiter, the persist
 * writes in flight, the components using it and the persistor subscription.
 */
export type StoreEntry = {
  params?: StoreParams<any>;
  limiter?: RateLimiter<any>;
  /** Changes started on the key, to tell when an async update was replaced by a newer one. */
  changes: number;
  writes: number;
  mounted: number;
  listeners: Set<(isPersisting: boolean) => void>;
  unsubscribe?: () => void;
};

const registry = new WeakMap<Cache, Map<string, StoreEntry>>();

export function getEntry(cache: Cache, cacheKey: string): StoreEntry {
  let entries = registry.get(cache);
  if (!entries) {
    entries = new Map();
    registry.set(cache, entries);
  }
  let entry = entries.get(cacheKey);
  if (!entry) {
    entry = { changes: 0, writes: 0, mounted: 0, listeners: new Set() };
    entries.set(cacheKey, entry);
  }
  return entry;
}

function countWrite(entry: StoreEntry, delta: number) {
  const wasPersisting = entry.writes > 0;
  entry.writes += delta;
  const isPersisting = entry.writes > 0;
  if (wasPersisting !== isPersisting) {
    entry.listeners.forEach(listener => listener(isPersisting));
  }
}

function runPersist<T>(entry: StoreEntry, key: Key, data: T): Promise<void> {
  const { persistor, onError } = entry.params as StoreParams<T>;
  try {
    const result = persistor?.onSet(key, data);
    if (!isPromiseLike(result)) return Promise.resolve();
    countWrite(entry, 1);
    return Promise.resolve(result).then(
      () => countWrite(entry, -1),
      error => {
        countWrite(entry, -1);
        onError?.(error as Error);
      }
    );
  } catch (error) {
    onError?.(error as Error);
    return Promise.resolve();
  }
}

/** Sends `data` to the persistor, through the key's rate limiter when there is one. */
function persist<T>(entry: StoreEntry, params: StoreParams<T>, data: T) {
  if (!params.persistor?.onSet) return;
  entry.params = params;
  if (!params.rateLimit) {
    runPersist(entry, params.key, data);
    return;
  }
  if (!entry.limiter) {
    entry.limiter = createRateLimiter<T>(params.rateLimit, (key, value) => runPersist(entry, key, value));
  }
  entry.limiter.schedule(params.key, data);
}

/**
 * Builds the function passed to SWR's `mutate`: resolves the new value, skips it when it equals
 * the current one, persists it otherwise.
 */
export function createMutator<T>(
  entry: StoreEntry,
  params: StoreParams<T>,
  data: T|StateMutatorCallback<T>,
  fallback: T
) {
  const isEqual = params.isEqual ?? defaultIsEqual;
  const commit = (current: T, next: T): T => {
    if (isEqual(current, next)) return current;
    persist(entry, params, next);
    return next;
  };

  return (currentData: T|undefined): T|Promise<T> => {
    const change = ++entry.changes;
    const current = currentData === undefined ? fallback : currentData;
    const next = typeof data === 'function'
      ? (data as StateMutatorCallback<T>)(current)
      : data;
    if (!isPromiseLike<T>(next)) return commit(current, next);
    // SWR drops the result of an async update when a newer change started meanwhile: do not persist it either.
    return Promise.resolve(next).then(resolved => (change === entry.changes ? commit(current, resolved) : resolved));
  };
}

/**
 * Applies a value from `persistor.subscribe` to the cache without persisting it again.
 * Ignored while a write of this context is pending or running: that write is newer.
 */
function applyExternalChange<T>(
  entry: StoreEntry,
  cache: Cache,
  cacheKey: string,
  mutate: ScopedMutator,
  params: StoreParams<T>,
  value: T|null|undefined
) {
  if (entry.writes > 0 || entry.limiter?.isPending()) return;
  const next = value ?? params.initial;
  const current = cache.get(cacheKey)?.data;
  const isEqual = params.isEqual ?? defaultIsEqual;
  if (current !== undefined && isEqual(current, next)) return;
  entry.changes += 1;
  mutate(params.key, next, { revalidate: false });
}

/**
 * Registers a mounted component; the first one opens the persistor subscription.
 * A `subscribe` that throws (storage blocked in this context) goes to `onError`.
 */
export function retainEntry<T>(
  entry: StoreEntry,
  cache: Cache,
  cacheKey: string,
  mutate: ScopedMutator,
  params: StoreParams<T>
) {
  entry.mounted += 1;
  const { persistor, onError } = params;
  if (entry.mounted > 1 || !cacheKey || !persistor?.subscribe) return;
  try {
    entry.unsubscribe = persistor.subscribe(params.key, value => {
      applyExternalChange(entry, cache, cacheKey, mutate, params, value);
    });
  } catch (error) {
    onError?.(error as Error);
  }
}

/** Unregisters a component; the last one closes the subscription and flushes a pending write. */
export function releaseEntry(entry: StoreEntry) {
  entry.mounted -= 1;
  if (entry.mounted > 0) return;
  entry.unsubscribe?.();
  entry.unsubscribe = undefined;
  entry.limiter?.flush();
}
