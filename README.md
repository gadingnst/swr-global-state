# ♻️ SWR Global State

[![npm](https://img.shields.io/npm/v/swr-global-state.svg)](https://www.npmjs.com/package/swr-global-state)
[![npm](https://img.shields.io/npm/dt/swr-global-state.svg)](https://npm-stat.com/charts.html?package=swr-global-state)
[![GitHub issues](https://img.shields.io/github/issues/gadingnst/swr-global-state.svg)](https://github.com/gadingnst/swr-global-state/issues)

Global state for React components, kept in the [SWR](https://swr.vercel.app) cache. A store is a hook that works like `useState`, shared by every component that uses it. No provider, reducer or dispatcher to set up. Optional: persistence (`localStorage`, `sessionStorage`, `chrome.storage`, AsyncStorage or your own), rate-limited writes, and access from outside React.

Plans for 2.x and 3.0 are in the [roadmap](https://github.com/gadingnst/swr-global-state/blob/main/ROADMAP.md).

# Table of Contents
- [Install](#install)
- [Quick start](#quick-start)
- [API](#api)
  - [createStore](#createstore)
  - [useStore](#usestore)
  - [Options](#options)
  - [The returned tuple](#the-returned-tuple)
  - [setState](#setstate)
- [Persisted state](#persisted-state)
  - [Built-in persistors](#built-in-persistors)
  - [Writing a persistor](#writing-a-persistor)
  - [Asynchronous persistor (React Native)](#asynchronous-persistor-react-native)
  - [Following changes from other tabs and pages](#following-changes-from-other-tabs-and-pages)
  - [chrome.storage persistor (browser extensions)](#chromestorage-persistor-browser-extensions)
- [Rate limiting](#rate-limiting)
- [Errors](#errors)
- [Equality](#equality)
- [Outside React](#outside-react)
- [Custom hooks](#custom-hooks)
- [Demo](#demo)
- [AI/LLM usage](#aillm-usage)
- [FAQ](#faq)
- [Publishing](#publishing)
- [License](#license)
- [Feedbacks and Issues](#feedbacks-and-issues)
- [Support](#support)

# Install
```bash
npm i swr swr-global-state
```
Peer dependencies: `react` 17 or later, `swr` 2 or later.

# Quick start
Create a store once, in its own file:
```ts
// file: stores/counter.ts
import { createStore } from 'swr-global-state';

const useCounter = createStore<number>({
  key: '@app/counter', // unique key of this store in the SWR cache
  initial: 0
});

export default useCounter;
```

Use it in any component, like `useState`. Every component that calls `useCounter()` sees the same value:
```tsx
// file: components/Counter.tsx
import useCounter from '../stores/counter';

export function CounterButtons() {
  const [, setCount] = useCounter();
  return (
    <div>
      <button onClick={() => setCount(prev => prev - 1)}>-1</button>
      <button onClick={() => setCount(prev => prev + 1)}>+1</button>
    </div>
  );
}

export function CounterValue() {
  const [count] = useCounter();
  return <p>Current count: {count}</p>;
}
```

# API
## createStore
```ts
createStore<T, E = any>(params: StoreParams<T>, swrConfig?: SWRConfiguration): StoreHook<T, E>
```
Returns a hook. Calling it (`useCounter()`) returns `[state, setState, response]`. The hook takes an optional argument that replaces `initial` for that call: `useCounter(10)`.

The hook also has `key`, `getState()` and `setState()` for code outside React: see [Outside React](#outside-react).

## useStore
```ts
useStore<T, E = any>(params: StoreParams<T>, swrConfig?: SWRConfiguration)
```
The hook behind `createStore`, for when you want to pass the options yourself. `createStore` is the shorter way: it keeps the options in one place.

`swrConfig` is passed to `useSWR`. This library sets `revalidateOnFocus`, `revalidateOnReconnect`, `refreshWhenHidden` and `refreshWhenOffline` to `false`, and `compare` to `Object.is` (the store keeps the current value when `isEqual` finds no change, so a new value is a new reference); anything you pass overrides them. See [SWR options](https://swr.vercel.app/docs/api#options).

## Options
| Option | Type | Default | What it does |
| --- | --- | --- | --- |
| `key` | `string`, array, or any [SWR key](https://swr.vercel.app/docs/arguments) | required | Identifies the store in the SWR cache. Array and object keys are serialized with SWR's `unstable_serialize`. |
| `initial` | `T` | required | The state before anything is set or loaded. |
| `persistor` | `StatePersistor<T>` | none | Loads and saves the state. See [Persisted state](#persisted-state). |
| `onError` | `(error: Error) => void` | none | Receives errors thrown by `persistor.onGet`, `persistor.onSet` and `persistor.subscribe`. See [Errors](#errors). |
| `retryOnError` | `boolean` | `true` | What happens when `onGet` fails: `true` lets SWR retry and sets `error`; `false` keeps the cached value or `initial`. |
| `rateLimit` | `{ type: 'debounce' \| 'throttle', delay: number, customFunction? }` | none | Limits how often `onSet` runs. See [Rate limiting](#rate-limiting). |
| `isEqual` | `(a: T, b: T) => boolean` | `deepEqual` | A new value equal to the current one does not update the state and is not persisted. See [Equality](#equality). |

## The returned tuple
```ts
const [state, setState, response] = useCounter();
```
- `state`: the current value.
- `setState`: updates it, see below.
- `response`: SWR's [response](https://swr.vercel.app/docs/api#return-values) for the key (`mutate`, `isValidating`, ...) plus:
  - `isLoading`: `true` while the first value is loading (this is where `onGet` runs).
  - `error`: the error of the last failed `onGet` (with `retryOnError: true`).
  - `isPersisting`: `true` while an asynchronous `onSet` is running, in every component that uses the store. It is not `true` during a debounce wait.

`response.mutate` is SWR's own: it changes the cached value without calling `onSet`.

## setState
`setState` takes a value or an updater function. An async updater works too: the resolved value is stored and persisted. If another change starts before it resolves, SWR drops its result and it is not persisted either. The second argument is `true` to revalidate after the update (default `false`), or SWR's [mutator options](https://swr.vercel.app/docs/mutation#parameters) object.
```tsx
// file: components/CounterControls.tsx
import useCounter from '../stores/counter';

async function fetchStep() {
  const response = await fetch('/api/step');
  return (await response.json()) as number;
}

export function CounterControls() {
  const [, setCount] = useCounter();
  return (
    <div>
      <button onClick={() => setCount(42)}>Set to 42</button>
      <button onClick={() => setCount(prev => prev + 1)}>+1</button>
      <button onClick={() => setCount(async prev => prev + await fetchStep())}>+ step from the server</button>
      <button onClick={() => setCount(0, true)}>Reset and revalidate</button>
    </div>
  );
}
```

# Persisted state
A persistor is an object with two functions, and a third optional one:
```ts
type StatePersistor<T> = {
  onGet: (key: StateKey) => T | Promise<T>;
  onSet: (key: StateKey, data: T) => void | Promise<void>;
  subscribe?: (key: StateKey, onChange: (data: T | null | undefined) => void) => () => void;
};
```
- `onGet` runs when a component reads a store that has no value in the SWR cache yet, normally once. Return `null` or `undefined` when nothing is stored: the store then uses `initial`.
- `onSet` runs after every change to the state (changes equal to the current value are skipped).
- `subscribe` is optional, see [Following changes from other tabs and pages](#following-changes-from-other-tabs-and-pages).

## Built-in persistors
`swr-global-state/persistors` has persistors for `localStorage` and `sessionStorage`:
```ts
// file: stores/theme.ts
import { createStore } from 'swr-global-state';
import { createLocalStoragePersistor } from 'swr-global-state/persistors';

const useTheme = createStore<'light' | 'dark'>({
  key: '@app/theme',
  initial: 'light',
  persistor: createLocalStoragePersistor()
});

export default useTheme;
```
- The value is stored under the store key (array keys are serialized with `unstable_serialize`).
- Values are written with `JSON.stringify` and read with `JSON.parse`. Pass `serialize` and `deserialize` for other formats:
  ```ts
  // file: stores/last-visit.ts
  import { createStore } from 'swr-global-state';
  import { createLocalStoragePersistor } from 'swr-global-state/persistors';

  const useLastVisit = createStore<Date>({
    key: '@app/last-visit',
    initial: new Date(0),
    persistor: createLocalStoragePersistor<Date>({
      serialize: date => date.toISOString(),
      deserialize: raw => new Date(raw)
    })
  });

  export default useLastVisit;
  ```
- A stored value that `deserialize` cannot read makes `onGet` throw: it goes to `onError`, see [Errors](#errors).
- `createLocalStoragePersistor` follows changes made in other tabs through the browser's `storage` event. `createSessionStoragePersistor` works the same way with `sessionStorage`, whose `storage` event only reaches other documents of the same tab (iframes).
- Both throw `localStorage is not available in this context` (or `sessionStorage`) where the storage does not exist, such as a service worker. Where the browser blocks the storage (some sandboxed or third-party iframes) it throws a `SecurityError` itself. In a store, both go to `onError`.

## Writing a persistor
Any storage works. A reusable one, in TypeScript:
```ts
// file: persistors/prefixed-storage.ts
import type { StatePersistor } from 'swr-global-state';

export function prefixedStoragePersistor<T>(prefix: string): StatePersistor<T> {
  return {
    onGet(key) {
      const raw = window.localStorage.getItem(prefix + String(key));
      return raw === null ? (undefined as T) : (JSON.parse(raw) as T);
    },
    onSet(key, data) {
      window.localStorage.setItem(prefix + String(key), JSON.stringify(data));
    }
  };
}
```

## Asynchronous persistor (React Native)
`onGet` and `onSet` can return promises. With [Async Storage](https://react-native-async-storage.github.io/async-storage/):
```ts
// file: stores/counter-native.ts
import AsyncStorage from '@react-native-async-storage/async-storage';
import { createStore } from 'swr-global-state';

const useCounter = createStore<number>({
  key: '@app/counter',
  initial: 0,
  persistor: {
    async onGet(key) {
      const value = await AsyncStorage.getItem(String(key));
      return value === null ? 0 : Number(value);
    },
    async onSet(key, data) {
      await AsyncStorage.setItem(String(key), String(data));
    }
  }
});

export default useCounter;
```

## Following changes from other tabs and pages
`subscribe(key, onChange)` listens for changes made in another JavaScript context: another tab, another window, another page of a browser extension. It returns a function that stops listening.
- It is called once per store key, when the first component using the store mounts, and the returned function is called when the last one unmounts.
- A value passed to `onChange` updates the state of every component without calling `onSet` again. `null` or `undefined` means the value was removed: the store goes back to `initial`.
- A change that arrives while this context has a write pending (rate limit) or running is ignored: that write is newer and will overwrite it.

The built-in persistors implement it. For your own storage, see the next example.

## chrome.storage persistor (browser extensions)
In a browser extension the popup, the options page, the side panel and the background service worker are separate JavaScript contexts, each with its own SWR cache. A persistor on `chrome.storage` with `subscribe` keeps the pages in sync. This library ships no extension code; copy this one:
```ts
// file: persistors/chrome-storage.ts
import { unstable_serialize } from 'swr';
import type { StatePersistor } from 'swr-global-state';

type AreaName = 'local' | 'session' | 'sync';

export function createChromeStoragePersistor<T>(areaName: AreaName = 'local'): StatePersistor<T> {
  const area = chrome.storage[areaName];
  return {
    async onGet(key) {
      const name = unstable_serialize(key);
      const items = await area.get(name);
      return items[name] as T;
    },
    async onSet(key, data) {
      await area.set({ [unstable_serialize(key)]: data });
    },
    subscribe(key, onChange) {
      const name = unstable_serialize(key);
      const listener = (changes: Record<string, chrome.storage.StorageChange>, changedArea: string) => {
        if (changedArea === areaName && name in changes) {
          onChange(changes[name].newValue as T | undefined);
        }
      };
      chrome.storage.onChanged.addListener(listener);
      return () => chrome.storage.onChanged.removeListener(listener);
    }
  };
}
```
- `chrome.storage` stores JSON-serializable values: no `Map`, `Set`, `Date` or class instances.
- The page that writes also receives its own change in `onChanged`. It equals the current state, so it is skipped.
- With [WXT](https://wxt.dev), `browser` from `wxt/browser` has the same `storage` API as `chrome`.
- In the background service worker there are no components, so nothing subscribes there. See [Outside React](#outside-react).

# Rate limiting
`rateLimit` limits how often `onSet` runs. The state itself updates at once; only the write is delayed.
```ts
// file: stores/search.ts
import { createStore } from 'swr-global-state';
import { createLocalStoragePersistor } from 'swr-global-state/persistors';

export const useSearchDraft = createStore<string>({
  key: '@app/search-draft',
  initial: '',
  persistor: createLocalStoragePersistor(),
  rateLimit: { type: 'debounce', delay: 500 } // write 500 ms after the last change
});

export const useScrollPosition = createStore<number>({
  key: '@app/scroll-position',
  initial: 0,
  persistor: createLocalStoragePersistor(),
  rateLimit: { type: 'throttle', delay: 1000 } // at most one write per second, the last value at the end
});
```
- `debounce` writes the last value `delay` ms after the last change.
- `throttle` writes at most once per `delay` ms; the last value of a window is written when it ends.
- There is one limiter per store key and SWR cache, shared by every component using the store and by `setState` outside React. It is created at the first write; a different `rateLimit` passed later for the same key is not read.
- A write still waiting when the last component using the store unmounts is written right away. A page that is closed (a tab, an extension popup) does not unmount its components, so a waiting write is lost there: keep `delay` short in such pages.

`customFunction` replaces the built-in debounce and throttle. It receives the write function and `delay`, and returns the function called on every change. The write function never rejects: its errors go to `onError`. A write held by `customFunction` is not written early on unmount. The library cannot see when your function will write, so changes from `persistor.subscribe` are applied even while it holds a write.
```ts
// file: stores/notes.ts
import type { StateKey } from 'swr-global-state';
import { createStore } from 'swr-global-state';
import { createLocalStoragePersistor } from 'swr-global-state/persistors';

// A debounce that still writes at least every `maxWait` ms while changes keep coming.
function debounceWithMaxWait<T>(maxWait: number) {
  return (write: (key: StateKey, data: T) => Promise<void>, delay: number) => {
    let timer: ReturnType<typeof setTimeout> | undefined;
    let burstStart: number | undefined;
    return (key: StateKey, data: T) => {
      const flush = () => {
        timer = undefined;
        burstStart = undefined;
        write(key, data);
      };
      burstStart ??= Date.now();
      clearTimeout(timer);
      if (Date.now() - burstStart >= maxWait) {
        flush();
      } else {
        timer = setTimeout(flush, delay);
      }
    };
  };
}

const useNotes = createStore<string>({
  key: '@app/notes',
  initial: '',
  persistor: createLocalStoragePersistor(),
  rateLimit: { type: 'debounce', delay: 1000, customFunction: debounceWithMaxWait<string>(5000) }
});

export default useNotes;
```

# Errors
- An error from `onGet` goes to `onError`. With `retryOnError: true` (the default) it is also thrown to SWR, which sets `error` in the response and retries with [its error retry](https://swr.vercel.app/docs/error-handling#error-retry). With `retryOnError: false` the store keeps the cached value, or `initial`.
- An error from `onSet`, thrown or rejected, goes to `onError` only, whatever `retryOnError` is. The state keeps the new value.
- An error thrown by `subscribe` goes to `onError`. The store then works without following outside changes, until its components mount again.
- Without `onError`, `onSet` and `subscribe` errors are dropped.
```ts
// file: stores/profile.ts
import { createStore } from 'swr-global-state';
import { createLocalStoragePersistor } from 'swr-global-state/persistors';

type Profile = { name: string; email: string; };

const useProfile = createStore<Profile>({
  key: '@app/profile',
  initial: { name: '', email: '' },
  persistor: createLocalStoragePersistor(),
  onError: error => console.error('profile storage failed', error),
  retryOnError: false
});

export default useProfile;
```

# Equality
Before an update, the new value is compared with the current one. If they are equal, the store keeps the current value: the state does not change, components do not re-render and `onSet` does not run.

The default is `deepEqual`, exported from `swr-global-state`. It compares content and stops at the first difference:
- primitives with `Object.is`: `NaN` equals `NaN`, `0` and `-0` differ;
- plain objects by their own enumerable fields in any order, arrays item by item;
- `Date` by time, `RegExp` by source and flags, `Map` and `Set` by their entries in any order, typed arrays, `DataView` and `ArrayBuffer` by bytes;
- circular values by their shape.

Values with different prototypes differ. A class instance is compared by what its `toJSON` returns when it has one (`URL`, many date and decimal libraries), otherwise by its own enumerable fields. An instance with no own enumerable field (`Error`, `URLSearchParams`, a class with only `#private` fields) is equal only to itself.

A deep comparison costs time on every update, more for a larger state. Pass `isEqual` to choose another one:
- `Object.is`, for state you update immutably, like React state (`setState(prev => ({ ...prev, done: true }))`). A new object is always a change, even with the same content.
- `shallowEqual`, also exported: one level, each field (or array item) compared with `Object.is`, like `React.memo`.
- Your own function, for example for a large value that carries a revision or a timestamp:
```ts
// file: stores/transcript.ts
import { createStore } from 'swr-global-state';

type Transcript = { id: string; updatedAt: number; lines: string[]; };

const useTranscript = createStore<Transcript>({
  key: '@app/transcript',
  initial: { id: '', updatedAt: 0, lines: [] },
  // thousands of lines; updatedAt changes on every edit
  isEqual: (a, b) => a.id === b.id && a.updatedAt === b.updatedAt
});

export default useTranscript;
```
```ts
// file: stores/ui.ts
import { createStore, shallowEqual } from 'swr-global-state';

export const useEditor = createStore({
  key: '@app/editor',
  initial: { text: '', cursor: 0 },
  isEqual: Object.is
});

export const useFilters = createStore({
  key: '@app/filters',
  initial: { query: '', tags: [] as string[] },
  isEqual: shallowEqual
});
```

# Outside React
The hook returned by `createStore` also has:
- `key`: the store key.
- `getState()`: the current state, or `initial` when nothing is set yet.
- `setState(valueOrUpdater)`: updates the state like the hook's setter: same equality check, rate limiter, persistor and `onError`. Mounted components re-render. It returns a promise of the new state.

```ts
// file: services/session.ts
import useCounter from '../stores/counter';

export async function resetCounterAfterLogout() {
  if (useCounter.getState() !== 0) {
    await useCounter.setState(0);
  }
}
```
Things to know:
- They use SWR's default cache. Components under an `<SWRConfig value={{ provider }}>` with their own cache do not see these updates, and `getState()` does not see theirs.
- They do not call `onGet` and do not subscribe. In a context with no mounted component (an extension background service worker) the cache starts empty: `getState()` returns `initial` and an updater gets `initial` as `prev`, until this context sets a value. Read storage directly there when you need the stored value.

# Custom hooks
A store can be wrapped in a hook of your own, to keep related logic in one place:
```ts
// file: stores/account.ts
import { createStore } from 'swr-global-state';
import { createLocalStoragePersistor } from 'swr-global-state/persistors';

type Account = { id: string; name: string; };

const useAccountStore = createStore<Account | null>({
  key: '@app/account',
  initial: null,
  persistor: createLocalStoragePersistor()
});

export function useAccount() {
  const [account, setAccount, { isLoading }] = useAccountStore();

  const login = async(name: string) => {
    const response = await fetch('/api/login', { method: 'POST', body: JSON.stringify({ name }) });
    setAccount(await response.json() as Account);
  };

  const logout = () => setAccount(null);

  return { account, isLoading, login, logout };
}
```

# Demo
The demo is a Next.js app in [`apps/swr-global-state-demo`](https://github.com/gadingnst/swr-global-state/tree/main/apps/swr-global-state-demo): a basic counter, a persisted counter, async storage with loading states, throttled search history and a custom rate limiter. Run it locally:
```bash
git clone https://github.com/gadingnst/swr-global-state.git
cd swr-global-state
npm install
npm run build
npm run dev
```
Then open http://localhost:3000.

# AI/LLM usage
[llm-rules.md](https://raw.githubusercontent.com/gadingnst/swr-global-state/refs/heads/main/llm-rules.md) is a short reference of the API and its rules, written for AI assistants that generate code with this library.

# FAQ
## Why use this?
- You want global state that you use like `useState`, without a provider, reducer or dispatcher.
- You already use SWR and want client-side state in the same cache.
- You need persistence, rate-limited writes or state shared between browser contexts with little code.

## What about async logic, like `redux-thunk` or `redux-saga`?
Use async functions: an async updater (`setState(async prev => ...)`), an async persistor, or a custom hook that awaits and then calls `setState`. For server data, SWR itself or [TanStack Query](https://tanstack.com/query) fit better.

## React Native
SWR [supports React Native](https://swr.vercel.app/docs/advanced/react-native), and so does this library. Use an asynchronous persistor, like the [Async Storage example](#asynchronous-persistor-react-native). Versions before 2 used `localStorage` only and do not work in React Native.

# Publishing
- Before pushing your changes to GitHub, set `version` in the root `package.json` to the new version, then run `npm install` to update `package-lock.json`.
- After the changes are merged into `main`, publish by creating a new release: https://github.com/gadingnst/swr-global-state/releases/new
- Create a new tag with the same name as the `version` in `package.json`.
- Write the release title and notes, or use the generated ones.
- Click `Publish release` and wait for the publish workflow.

# License
`swr-global-state` is freely distributable under the terms of the [MIT license](https://github.com/gadingnst/swr-global-state/blob/main/LICENSE).

# Feedbacks and Issues
Feel free to open issues if you found any feedback or issues on `swr-global-state`. And feel free if you want to contribute too! 😄

# Support
## Global
[![ko-fi](https://www.ko-fi.com/img/githubbutton_sm.svg)](https://ko-fi.com/gadingnst)
## Indonesia
- [Trakteer](https://trakteer.id/gadingnst)
- [Karyakarsa](https://karyakarsa.com/gadingnst)

---

Built with ❤️ by [Sutan Gading Fadhillah Nasution](https://github.com/gadingnst) on 2022
