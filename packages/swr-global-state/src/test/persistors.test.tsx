import { act, renderHook, waitFor } from '@testing-library/react';
import { describe, expect, it, vi } from 'vitest';
import { createStore } from '../index';
import { createLocalStoragePersistor, createSessionStoragePersistor } from '../persistors';
import { createWrapper } from './test-utils';

function fireStorage(init: StorageEventInit) {
  window.dispatchEvent(new StorageEvent('storage', { storageArea: window.localStorage, ...init }));
}

describe('createLocalStoragePersistor', () => {
  it('reads and writes JSON under the store key', async() => {
    window.localStorage.setItem('@test/ls-json', JSON.stringify({ count: 2 }));
    const useData = createStore({
      key: '@test/ls-json',
      initial: { count: 0 },
      persistor: createLocalStoragePersistor<{ count: number; }>()
    });

    const { result } = renderHook(() => useData(), { wrapper: createWrapper() });
    await waitFor(() => expect(result.current[0]).toEqual({ count: 2 }));

    act(() => result.current[1]({ count: 3 }));

    await waitFor(() => expect(window.localStorage.getItem('@test/ls-json')).toBe('{"count":3}'));
  });

  it('uses initial when nothing is stored', async() => {
    const useData = createStore({
      key: '@test/ls-empty',
      initial: 'light',
      persistor: createLocalStoragePersistor<string>()
    });

    const { result } = renderHook(() => useData(), { wrapper: createWrapper() });
    await waitFor(() => expect(result.current[2].isLoading).toBe(false));

    expect(result.current[0]).toBe('light');
  });

  it('serializes array keys with unstable_serialize', async() => {
    const useData = createStore({
      key: ['@test/ls-array', 1],
      initial: 0,
      persistor: createLocalStoragePersistor<number>()
    });

    const { result } = renderHook(() => useData(), { wrapper: createWrapper() });
    act(() => result.current[1](4));

    await waitFor(() => expect(window.localStorage.getItem('@"@test/ls-array",1,')).toBe('4'));
  });

  it('uses custom serialize and deserialize', async() => {
    window.localStorage.setItem('@test/ls-custom', '2026-01-02T00:00:00.000Z');
    const useDate = createStore({
      key: '@test/ls-custom',
      initial: new Date(0),
      persistor: createLocalStoragePersistor<Date>({
        serialize: date => date.toISOString(),
        deserialize: raw => new Date(raw)
      })
    });

    const { result } = renderHook(() => useDate(), { wrapper: createWrapper() });
    await waitFor(() => expect(result.current[0].toISOString()).toBe('2026-01-02T00:00:00.000Z'));

    act(() => result.current[1](new Date(Date.UTC(2026, 5, 1))));

    await waitFor(() => expect(window.localStorage.getItem('@test/ls-custom')).toBe('2026-06-01T00:00:00.000Z'));
  });

  it('follows a change from another tab without writing it back', async() => {
    const setItem = vi.spyOn(Storage.prototype, 'setItem');
    const useCount = createStore({
      key: '@test/ls-event',
      initial: 0,
      persistor: createLocalStoragePersistor<number>()
    });

    const { result } = renderHook(() => useCount(), { wrapper: createWrapper() });
    await waitFor(() => expect(result.current[2].isLoading).toBe(false));

    act(() => fireStorage({ key: '@test/ls-other', newValue: '8' }));
    act(() => fireStorage({ key: '@test/ls-event', newValue: '7' }));
    await waitFor(() => expect(result.current[0]).toBe(7));

    act(() => fireStorage({ key: null, newValue: null }));
    await waitFor(() => expect(result.current[0]).toBe(0));

    expect(setItem).not.toHaveBeenCalled();
    setItem.mockRestore();
  });

  it('goes back to initial when another tab removes the key, without deserializing null', async() => {
    window.localStorage.setItem('@test/ls-removed', 'a,b');
    const useTags = createStore<string[]>({
      key: '@test/ls-removed',
      initial: [],
      persistor: createLocalStoragePersistor<string[]>({
        serialize: tags => tags.join(','),
        deserialize: raw => raw.split(',')
      })
    });

    const { result } = renderHook(() => useTags(), { wrapper: createWrapper() });
    await waitFor(() => expect(result.current[0]).toEqual(['a', 'b']));

    act(() => fireStorage({ key: '@test/ls-removed', oldValue: 'a,b', newValue: null }));

    await waitFor(() => expect(result.current[0]).toEqual([]));
  });

  it('ignores storage events from sessionStorage', async() => {
    const useCount = createStore({
      key: '@test/ls-area',
      initial: 0,
      persistor: createLocalStoragePersistor<number>()
    });

    const { result } = renderHook(() => useCount(), { wrapper: createWrapper() });
    await waitFor(() => expect(result.current[2].isLoading).toBe(false));

    act(() => fireStorage({ key: '@test/ls-area', newValue: '5', storageArea: window.sessionStorage }));

    expect(result.current[0]).toBe(0);
  });
});

describe('storage that cannot be used', () => {
  function replaceLocalStorage(get: () => Storage | undefined) {
    const descriptor = Object.getOwnPropertyDescriptor(window, 'localStorage');
    Object.defineProperty(window, 'localStorage', { configurable: true, get });
    return () => Object.defineProperty(window, 'localStorage', descriptor!);
  }

  it('sends a blocked localStorage to onError and keeps initial', async() => {
    const restore = replaceLocalStorage(() => {
      throw new DOMException('The operation is insecure.', 'SecurityError');
    });
    try {
      const onError = vi.fn();
      const useCount = createStore({
        key: '@test/ls-blocked',
        initial: 1,
        persistor: createLocalStoragePersistor<number>(),
        onError,
        retryOnError: false
      });

      const { result } = renderHook(() => useCount(), { wrapper: createWrapper() });
      await waitFor(() => expect(result.current[2].isLoading).toBe(false));

      expect(result.current[0]).toBe(1);
      expect(onError).toHaveBeenCalledWith(expect.objectContaining({ name: 'SecurityError' }));
    } finally {
      restore();
    }
  });

  it('names the missing storage in the error', async() => {
    const restore = replaceLocalStorage(() => undefined);
    try {
      const onError = vi.fn();
      const useCount = createStore({
        key: '@test/ls-missing',
        initial: 1,
        persistor: createLocalStoragePersistor<number>(),
        onError,
        retryOnError: false
      });

      const { result } = renderHook(() => useCount(), { wrapper: createWrapper() });
      await waitFor(() => expect(result.current[2].isLoading).toBe(false));
      act(() => result.current[1](2));

      await waitFor(() => expect(result.current[0]).toBe(2));
      // subscribe, onGet and onSet each report it
      expect(onError.mock.calls.map(([error]) => error.message)).toEqual(
        Array(3).fill('swr-global-state: localStorage is not available in this context')
      );
    } finally {
      restore();
    }
  });
});

describe('createSessionStoragePersistor', () => {
  it('writes to sessionStorage', async() => {
    const useCount = createStore({
      key: '@test/ss-write',
      initial: 0,
      persistor: createSessionStoragePersistor<number>()
    });

    const { result } = renderHook(() => useCount(), { wrapper: createWrapper() });
    act(() => result.current[1](6));

    await waitFor(() => expect(window.sessionStorage.getItem('@test/ss-write')).toBe('6'));
    expect(window.localStorage.getItem('@test/ss-write')).toBeNull();
  });
});
