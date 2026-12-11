import type { Key, MutatorOptions, SWRResponse } from 'swr';
import type { RateLimitConfig } from './utils';

export type { RateLimitConfig, RateLimitType } from './utils';

export type StateKey = Key;
export type StateMutatorCallback<T> = (currentData: T) => T|Promise<T>;
export type StateMutator<T> = (data: T|StateMutatorCallback<T>, opts?: boolean|MutatorOptions<T>) => void;

/**
 * Object to handle custom cache, it consists of `onSet` and `onGet`.
 * @see https://github.com/gadingnst/swr-global-state#persisted-state
 */
export type StatePersistor<T = any> = {
  /**
   * `onSet` is called with the new state after every change.
   * Example: use this to write the data to `localStorage`.
   * @param {StateKey} key is the store key
   * @param {T} data is the new state
   */
  onSet: (key: StateKey, data: T) => void|Promise<void>;
  /**
   * `onGet` is called once, when the first component reads a store that has no state in the cache yet.
   * Return `null` or `undefined` when nothing is stored: the store then uses `initial`.
   * Example: use this to read the data from `localStorage`.
   * @param {StateKey} key is the store key
   * @returns {T|Promise<T>} the stored state
   */
  onGet: (key: StateKey) => T|Promise<T>;
};

export interface StoreParams<T> {
  key: StateKey;
  initial: T;
  persistor?: StatePersistor<T>;
  onError?: (error: Error) => void;
  retryOnError?: boolean;
  rateLimit?: RateLimitConfig<T>;
  /**
   * Decides whether a new value equals the current one. An equal value does not update the state
   * and is not persisted. Defaults to `Object.is`, then a JSON comparison (Map and Set by entries).
   */
  isEqual?: (a: T, b: T) => boolean;
}

export type StoreResponse<T, E = any> = SWRResponse<T, E> & {
  isLoading: boolean;
  error: E;
  isPersisting: boolean;
};

export type StoreResult<T, E = any> = readonly [T, StateMutator<T>, StoreResponse<T, E>];

