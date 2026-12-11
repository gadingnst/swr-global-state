import type { Key, MutatorOptions, SWRResponse } from 'swr';
import type { RateLimitConfig } from './utils';

export type { RateLimitConfig, RateLimitType } from './utils';

export type StateKey = Key;
export type StateMutatorCallback<T> = (currentData: T) => T|Promise<T>;
export type StateMutator<T> = (data: T|StateMutatorCallback<T>, opts?: boolean|MutatorOptions<T>) => void;

/**
 * Object to handle custom cache, it consists of `onSet`, `onGet` and an optional `subscribe`.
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
  /**
   * Optional. Listens for changes made outside this JavaScript context (another tab, another
   * extension page) and returns a function that stops listening. Called once per store key while
   * at least one component uses the store. Call `onChange` with the new value, or with `null` or
   * `undefined` when the value was removed (the store goes back to `initial`). A value received this
   * way updates the state without calling `onSet` again.
   * @param {StateKey} key is the store key
   * @param onChange receives the new value
   * @returns a function that removes the listener
   */
  subscribe?: (key: StateKey, onChange: (data: T|null|undefined) => void) => () => void;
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
   * and is not persisted. Defaults to `deepEqual`; `shallowEqual` and `Object.is` are exported
   * or built in for cheaper checks.
   * @see https://github.com/gadingnst/swr-global-state#equality
   */
  isEqual?: (a: T, b: T) => boolean;
}

export type StoreResponse<T, E = any> = SWRResponse<T, E> & {
  isLoading: boolean;
  error: E;
  isPersisting: boolean;
};

export type StoreResult<T, E = any> = readonly [T, StateMutator<T>, StoreResponse<T, E>];

/**
 * The hook returned by `createStore`, with helpers to use the store outside React.
 * `getState` and `setState` work on SWR's default cache.
 */
export type StoreHook<T, E = any> = ((initial?: T) => StoreResult<T, E>) & {
  key: StateKey;
  /** The current state in SWR's default cache, or `initial`. */
  getState: () => T;
  /** Updates the state in SWR's default cache and persists it, like the hook's setter. */
  setState: (data: T|StateMutatorCallback<T>) => Promise<T|undefined>;
};
