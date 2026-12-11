import { unstable_serialize } from 'swr';
import type { StatePersistor } from './lib/types';

export type StoragePersistorOptions<T> = {
  /** Turns the state into the stored string. Default: `JSON.stringify`. */
  serialize?: (data: T) => string;
  /** Turns the stored string back into the state. Default: `JSON.parse`. */
  deserialize?: (raw: string) => T;
};

type WebStorageName = 'localStorage' | 'sessionStorage';

function createWebStoragePersistor<T>(
  name: WebStorageName,
  options: StoragePersistorOptions<T> = {}
): StatePersistor<T> {
  const { serialize = JSON.stringify, deserialize = JSON.parse } = options;

  const getStorage = (): Storage => {
    const storage = (globalThis as Partial<Record<WebStorageName, Storage>>)[name];
    if (!storage) {
      throw new Error(`swr-global-state: ${name} is not available in this context`);
    }
    return storage;
  };

  return {
    onGet(key) {
      const raw = getStorage().getItem(unstable_serialize(key));
      return (raw === null ? undefined : deserialize(raw)) as T;
    },
    onSet(key, data) {
      getStorage().setItem(unstable_serialize(key), serialize(data));
    },
    subscribe(key, onChange) {
      const storage = getStorage();
      const storageKey = unstable_serialize(key);
      const onStorage = (event: StorageEvent) => {
        if (event.storageArea !== storage) return;
        if (event.key === null) {
          onChange(undefined);
        } else if (event.key === storageKey) {
          onChange(event.newValue === null ? undefined : deserialize(event.newValue));
        }
      };
      window.addEventListener('storage', onStorage);
      return () => window.removeEventListener('storage', onStorage);
    }
  };
}

/**
 * Persists a store in `localStorage` under its key, and follows changes made in other tabs
 * through the `storage` event.
 */
export function createLocalStoragePersistor<T = any>(options?: StoragePersistorOptions<T>): StatePersistor<T> {
  return createWebStoragePersistor<T>('localStorage', options);
}

/**
 * Persists a store in `sessionStorage` under its key. The `storage` event for `sessionStorage`
 * only reaches other documents of the same tab (iframes).
 */
export function createSessionStoragePersistor<T = any>(options?: StoragePersistorOptions<T>): StatePersistor<T> {
  return createWebStoragePersistor<T>('sessionStorage', options);
}
