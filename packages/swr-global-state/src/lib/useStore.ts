import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import useSWR, { unstable_serialize, useSWRConfig } from 'swr';
import type { MutatorOptions, SWRConfiguration } from 'swr';
import { createMutator, getEntry, releaseEntry, retainEntry } from './registry';
import type {
  StateMutator,
  StateMutatorCallback,
  StoreParams,
  StoreResponse,
  StoreResult
} from './types';

export type {
  RateLimitConfig,
  RateLimitType,
  StateKey,
  StateMutator,
  StateMutatorCallback,
  StatePersistor,
  StoreHook,
  StoreParams,
  StoreResponse,
  StoreResult
} from './types';

/**
 * Using global state with SWR helpers
 * @param {StoreParams<T>} data state that to be shared or cached
 * @see https://github.com/gadingnst/swr-global-state#custom-hooks for example custom hooks usage
 */
export function useStore<T, E = any>(
  data: StoreParams<T>,
  swrConfig?: SWRConfiguration
): StoreResult<T, E> {
  const {
    key,
    initial,
    persistor,
    onError,
    retryOnError = true
  } = data;

  const { cache, mutate: cacheMutate } = useSWRConfig();
  const cacheKey = unstable_serialize(key);
  const entry = getEntry(cache, cacheKey);
  const [isPersisting, setIsPersisting] = useState(() => entry.writes > 0);

  const swrFetcher = async() => {
    try {
      const currentCacheData = cache.get(cacheKey)?.data;

      if (persistor?.onGet) {
        if (currentCacheData === undefined) {
          const persistedData = await Promise.resolve(persistor.onGet(key));
          return persistedData ?? initial;
        }
        return currentCacheData;
      }
      return currentCacheData ?? initial;
    } catch (error) {
      onError?.(error as Error);
      if (retryOnError) {
        throw error;
      }
      return cache.get(cacheKey)?.data ?? initial;
    }
  };

  const swrResponse = useSWR<T, E>(key, swrFetcher, {
    fallbackData: initial,
    revalidateOnFocus: false,
    revalidateOnReconnect: false,
    refreshWhenHidden: false,
    refreshWhenOffline: false,
    // The store keeps the current value when `isEqual` finds no change, so a new reference is a change.
    // SWR's own default can miss one (it sees no difference between two Maps, for example).
    compare: Object.is,
    ...swrConfig
  });

  const { data: state, mutate, error, isLoading } = swrResponse;
  // SWR's bound `mutate` writes the hook's current key, so a kept `setState` uses that key's entry too.
  const latest = useRef({ data, state, entry });
  latest.current = { data, state, entry };

  const setState: StateMutator<T> = useCallback(
    (value: T | StateMutatorCallback<T>, opts?: boolean | MutatorOptions<T>) => {
      const { data: params, state: renderedState, entry: current } = latest.current;
      const mutateOpts = typeof opts === 'boolean'
        ? { revalidate: opts }
        : opts ? { ...opts } : { revalidate: false };

      mutate(createMutator(current, params, value, renderedState as T), mutateOpts);
    },
    [mutate]
  );

  useEffect(() => {
    entry.listeners.add(setIsPersisting);
    setIsPersisting(entry.writes > 0);
    retainEntry(entry, cache, cacheKey, cacheMutate, latest.current.data);
    return () => {
      entry.listeners.delete(setIsPersisting);
      releaseEntry(entry);
    };
  }, [entry, cache, cacheKey, cacheMutate]);

  const returnObject = useMemo(() => ({
    ...swrResponse,
    isLoading,
    error,
    isPersisting
  }), [swrResponse, isLoading, error, isPersisting]);

  return [
    state as T,
    setState,
    returnObject as StoreResponse<T, E>
  ] as const;
}

export default useStore;
