# Changelog

Releases before 2.4.0 are described in the [GitHub releases](https://github.com/gadingnst/swr-global-state/releases).

## 2.4.0

No breaking changes: existing stores, persistors and imports work as before.

### Fixed
- Array and object keys: the cache was read with `key.toString()`, which never matched SWR's serialized key, so a revalidation could reset the state to `initial` or run `onGet` again. Keys are now serialized with SWR's `unstable_serialize`.
- `rateLimit`: there is now one limiter per store key and SWR cache, instead of one per component. An inline `rateLimit` object no longer rebuilds it on every render, which used to drop the waiting write. A waiting write is written when the last component using the store unmounts, instead of being dropped.
- `onSet` errors, thrown or rejected, go to `onError` only. With `rateLimit` and `retryOnError: false` they used to become unhandled promise rejections; a synchronous throw used to stop the state update.
- An async updater (`setState(async prev => ...)`) persisted the Promise instead of the resolved value. It now persists the resolved value, and nothing when another change started before it resolved (SWR drops that result from the state too).
- A `setState` kept from before a key change updated the state of the current key but persisted the value under the earlier key. It now persists under the current key, the one SWR's `mutate` writes.
- The equality check before an update threw on `BigInt` and circular values, and treated every `Map` and `Set` as equal to any other, so their updates were dropped.
- JSDoc typos.

### Added
- `isEqual(a, b)` option to decide when a new value equals the current one.
- `persistor.subscribe(key, onChange)`: follows changes made in another tab, window or extension page, without persisting them again. An error it throws goes to `onError`.
- `swr-global-state/persistors`: `createLocalStoragePersistor()` and `createSessionStoragePersistor()`, with `serialize`/`deserialize` options and `subscribe` through the `storage` event.
- `createStore` hooks have `key`, `getState()` and `setState()` for use outside React (on SWR's default cache).
- Exported types: `RateLimitConfig`, `RateLimitType`, `StoreHook`, `StoreResponse`, `StoreResult`.

### Changed
- SWR's `compare` option is `Object.is`. SWR re-renders a component only when `compare` sees a change, and its default in recent swr versions sees none between two `Map`s or two `Set`s: a new one was persisted but not shown. The store keeps the current value when `isEqual` finds no change, so a new reference is a change. A `compare` passed in the SWR options still wins.
- `isPersisting` is `true` while any asynchronous `onSet` runs, in every component using the store. Before, it only covered rate-limited writes, and only in the component that started them.
- The package no longer ships type declarations of its own tests (`dist/test`).
- Development: React 19, swr 2.5, Vite 7, Vitest 4, TypeScript 5.9; the demo app moved to Next.js 15. CI runs on Node 20 and 22, plus one run with React 18, and fails below 100% test coverage of the library code. Peer ranges are unchanged.
- README rewritten: every option documented, examples checked, the dead demo link replaced by the demo app in this repository.
