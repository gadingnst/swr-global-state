# AI Usage Rules for swr-global-state

## Overview
`swr-global-state` keeps global React state in the SWR cache. A store is a hook used like `useState` and shared by every component that calls it. Persistence, rate-limited writes and access outside React are optional. Peer dependencies: `react` >= 17, `swr` >= 2.

## Creating and using a store
```typescript
import { createStore } from 'swr-global-state';

export const useCounter = createStore<number>({
  key: '@app/counter', // unique key in the SWR cache; arrays are allowed
  initial: 0
});

function Counter() {
  const [count, setCount, { isLoading, error, isPersisting }] = useCounter();
  return <button onClick={() => setCount(prev => prev + 1)}>{count}</button>;
}
```
- `useCounter(10)` replaces `initial` for that call.
- `useStore(params, swrConfig?)` is the same hook without `createStore`.
- The second argument of `createStore`/`useStore` is passed to `useSWR`. Defaults set by this library: `revalidateOnFocus`, `revalidateOnReconnect`, `refreshWhenHidden`, `refreshWhenOffline` all `false`; `compare` is `Object.is` (`isEqual` is applied before the cache is written).

## Options (`StoreParams<T>`)
- `key` (required): `StateKey` (any SWR key). Array keys are serialized with `unstable_serialize`.
- `initial` (required): `T`.
- `persistor` (optional): `StatePersistor<T>`, see below.
- `onError` (optional): `(error: Error) => void`, receives `onGet`, `onSet` and `subscribe` errors.
- `retryOnError` (optional, default `true`): only for `onGet`. `true` rethrows to SWR (sets `error`, SWR retries); `false` keeps the cached value or `initial`.
- `rateLimit` (optional): `{ type: 'debounce' | 'throttle', delay: number, customFunction?: (write, delay) => (key, data) => void }`.
- `isEqual` (optional): `(a: T, b: T) => boolean`. Equal values do not update the state, do not re-render and are not persisted. Default: `deepEqual` (content: plain objects and arrays, Date, RegExp, Map and Set in any order, typed arrays, circular values; different prototypes differ; class instances by `toJSON` if they have it, else own enumerable fields, else only equal to themselves). Also exported: `shallowEqual` (one level, `Object.is` per field). `Object.is` suits immutable updates.

## Return value
`[state, setState, response]`:
- `setState(value | prev => next | async prev => next, revalidate?: boolean | MutatorOptions)`. Default: no revalidation. Async updaters store and persist the resolved value, unless another change started before it resolved (SWR drops it, nothing is persisted).
- `response`: SWR response plus `isLoading`, `error`, `isPersisting` (true while an async `onSet` runs, in every component of the store).
- `response.mutate` is SWR's own: it changes the cache without calling `onSet`.

## Persistors
```typescript
type StatePersistor<T> = {
  onGet: (key: StateKey) => T | Promise<T>;           // runs when the cache has no value yet; null/undefined => initial
  onSet: (key: StateKey, data: T) => void | Promise<void>; // runs after every non-equal change
  subscribe?: (key: StateKey, onChange: (data: T | null | undefined) => void) => () => void;
};
```
- `subscribe` is called once per key and SWR cache while at least one component uses the store. `onChange(value)` updates the state without calling `onSet`; `null`/`undefined` resets to `initial`. Changes that arrive while this context has a pending or running write are ignored.
- Built-in, from `swr-global-state/persistors`:
  ```typescript
  import { createLocalStoragePersistor, createSessionStoragePersistor } from 'swr-global-state/persistors';

  const useTheme = createStore<string>({
    key: '@app/theme',
    initial: 'light',
    persistor: createLocalStoragePersistor() // options: { serialize, deserialize }, JSON by default
  });
  ```
  They store under the store key, follow other tabs through the `storage` event, and throw where the storage does not exist (service workers).
- Browser extensions: write a persistor on `chrome.storage` (`get`/`set` in `onGet`/`onSet`, `chrome.storage.onChanged` in `subscribe`). The library ships no extension code; the README has a complete example. `chrome.storage` holds JSON-serializable values only.
- React Native: async `onGet`/`onSet` with AsyncStorage.

## Rate limiting
- `debounce`: writes the last value `delay` ms after the last change. `throttle`: at most one write per `delay` ms, the last value at the end of the window.
- One limiter per key and SWR cache, created at the first write; later `rateLimit` values for the same key are not read.
- A waiting write is written when the last component using the store unmounts. Closing a page does not unmount, so a waiting write is lost there: use short delays in popups.
- `customFunction` replaces debounce/throttle; its `write` never rejects; its waiting writes are not written early and do not hold back `subscribe` changes.

## Errors
- `onGet` error: `onError`, then rethrown to SWR if `retryOnError` is `true`.
- `onSet` error (thrown or rejected): `onError` only. The state keeps the new value. Without `onError` it is dropped.
- `subscribe` error (thrown, e.g. storage blocked): `onError` only; the store does not follow outside changes until it mounts again.

## Outside React
`createStore` returns the hook with:
- `key`
- `getState(): T`: the value in SWR's default cache, or `initial`.
- `setState(value | updater): Promise<T | undefined>`: same path as the hook's setter (equality, rate limiter, persistor, `onError`); mounted components re-render.

They use SWR's default cache only (not a custom `SWRConfig` provider), do not call `onGet` and do not subscribe. In a context without mounted components (an extension background worker) the cache starts empty: `getState()` returns `initial` and updaters receive `initial`.

## Rules for generated code
1. Give every store a unique, namespaced key: `@app/feature/name`.
2. Create stores with `createStore` in their own module and import the hook; do not recreate stores inside components.
3. Type the store: `createStore<Profile>({ ... })`.
4. Use the built-in persistors for web storage instead of hand-written `localStorage` code.
5. Use `rateLimit` for state that changes often (typing, scrolling, sliders).
6. Pass `onError` when a persistor can fail (quota, network, permissions).
7. For large state pass a cheaper `isEqual`: `Object.is` with immutable updates, `shallowEqual`, or a revision field (`(a, b) => a.updatedAt === b.updatedAt`).
8. Use `response.mutate` only when a change must not be persisted.
