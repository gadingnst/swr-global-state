# Roadmap

What is planned after 2.4.0. Nothing here is released, and every item can still change.

## 2.x (no breaking changes)

These can ship in a 2.x minor release because existing code keeps working.

### `hydrate()` for use outside React

`useX.getState()` and `useX.setState()` read SWR's default cache only. Where no component has mounted
the store yet (a browser extension's background script, a test, a server action), the cache is empty
and `getState()` returns `initial`, even when the persistor holds a value.

Plan: `useX.hydrate(): Promise<T>` calls `persistor.onGet` once, fills the cache, and returns the
state. With `persistor.subscribe`, `hydrate()` also keeps the cache in sync and returns an unsubscribe
function through a separate `useX.subscribe()`.

### `flush()` for pending rate-limited writes

A write waiting in `rateLimit` is written when the last component using the store unmounts. Some
contexts end without unmounting: an extension popup closing, a tab closing, `pagehide` on mobile. The
waiting write is then lost.

Plan: `useX.flush(): Promise<void>` writes the waiting value now. The README shows calling it from
`pagehide` and from an extension popup's `unload`.

## 3.0 (breaking)

### Default `isEqual` becomes `Object.is`

2.4.x compares values by their content by default (a deep comparison), so
`setState({ ...sameValues })` neither updates nor persists. React, `useSyncExternalStore`, Zustand and
Redux compare by reference (`Object.is`) and expect immutable updates instead. Content comparison
costs time on every write, and it grows with the size of the state.

In 3.0 the default becomes `Object.is`, the same rule as React's `useState`. The deep comparison stays
exported, so 2.x behaviour is one option away:

```ts
import { createStore, deepEqual } from 'swr-global-state';

const useSession = createStore({ key: 'session', initial, isEqual: deepEqual });
```

What breaks: code that sets a new object with the same content. In 3.0 that is a state update and an
`onSet` call; in 2.x it was skipped.

### An `exports` map in `package.json`

The package is resolved through `main`, `module` and a `persistors/package.json` stub. In Node test
runners such as Vitest, the library can load swr's CommonJS build while the test file loads swr's ESM
build. The two builds have separate contexts, so an `<SWRConfig provider>` in the test is ignored and
the store uses SWR's default cache.

An `exports` map with `import`, `require` and `types` conditions for `.` and `./persistors` fixes this.
It also closes every path that is not listed, so deep imports such as
`swr-global-state/packages/swr-global-state/dist/...` stop resolving. That is the breaking part.

### Package layout

The published `package.json` is the monorepo root, and `dist` sits under `packages/swr-global-state`.
With the `exports` map in place, publish from `packages/swr-global-state` instead, so the package
contains only its own `dist`, `README.md`, `LICENSE` and `CHANGELOG.md`.

### Supported versions

To be decided from download numbers per React version on npm before 3.0:

- React: keep `>=17`, or move to `>=18` and read the store with `useSyncExternalStore`.
- swr: keep `>=2`, or raise the floor to the oldest 2.x still in common use.
- Node (development and CI only): `>=20`. Node 18 is end of life.

## Not planned

### Structural sharing

TanStack Query keeps the references of unchanged parts of new data, so a component that reads only an
unchanged part does not re-render. It pays off when many components read different parts of one large
object. This library is used as one store per key, where each component reads a whole store, so the
gain is small for the code it adds. Revisit if issues show stores holding large shared objects.
