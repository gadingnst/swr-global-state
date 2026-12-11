import type { Cache, Key } from 'swr';
import { defaultIsEqual } from './equality';
import type { StateMutatorCallback, StoreParams } from './types';
import { createRateLimiter, isPromiseLike, type RateLimiter } from './utils';

/**
 * Shared state of one store key in one SWR cache: its rate limiter, the persist
 * writes in flight and the components using it.
 */
export type StoreEntry = {
  params?: StoreParams<any>;
  limiter?: RateLimiter<any>;
  writes: number;
  mounted: number;
  listeners: Set<(isPersisting: boolean) => void>;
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
    entry = { writes: 0, mounted: 0, listeners: new Set() };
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
    const current = currentData === undefined ? fallback : currentData;
    const next = typeof data === 'function'
      ? (data as StateMutatorCallback<T>)(current)
      : data;
    return isPromiseLike<T>(next)
      ? Promise.resolve(next).then(resolved => commit(current, resolved))
      : commit(current, next);
  };
}

/** Registers a mounted component. */
export function retainEntry(entry: StoreEntry) {
  entry.mounted += 1;
}

/** Unregisters a component; the last one flushes a pending write. */
export function releaseEntry(entry: StoreEntry) {
  entry.mounted -= 1;
  if (entry.mounted > 0) return;
  entry.limiter?.flush();
}
