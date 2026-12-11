import { SWRConfig, unstable_serialize, type SWRConfiguration } from 'swr';
import { createMutator, getEntry } from './lib/registry';
import type { StateMutatorCallback, StoreHook, StoreParams } from './lib/types';
import { useStore } from './lib/useStore';

/**
 * Create a hook for one store. The hook also has `key`, `getState()` and `setState()`
 * to read and update the store outside React (on SWR's default cache).
 * @param {StoreParams<T>} data state that to be shared or cached
 * @see https://github.com/gadingnst/swr-global-state#creating-a-store
 */
export function createStore<T, E = any>(data: StoreParams<T>, swrConfig?: SWRConfiguration): StoreHook<T, E> {
  const { cache, mutate } = SWRConfig.defaultValue;
  const cacheKey = unstable_serialize(data.key);

  const useBoundStore = (initial?: T) => useStore<T, E>({
    ...data,
    initial: initial ?? data.initial
  }, swrConfig);

  return Object.assign(useBoundStore, {
    key: data.key,
    getState: (): T => {
      const current = cache.get(cacheKey)?.data;
      return current === undefined ? data.initial : current;
    },
    setState: (value: T | StateMutatorCallback<T>) => mutate<T>(
      data.key,
      createMutator(getEntry(cache, cacheKey), data, value, data.initial),
      { revalidate: false }
    )
  });
}

export * from './lib/useStore';
export { deepEqual, shallowEqual } from './lib/equality';

const sgs = {
  createStore,
  useStore
};

export default sgs;
