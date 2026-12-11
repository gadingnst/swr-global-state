import { act, renderHook, waitFor } from '@testing-library/react';
import { unstable_serialize, type Cache } from 'swr';
import { describe, expect, it, vi } from 'vitest';
import { createStore, useStore } from '../index';
import { createWrapper, sleep } from './test-utils';

describe('loading the state', () => {
  it('shares the initial value of the first component when there is no persistor', async() => {
    const useCount = createStore<number>({ key: '@test/load-no-persistor', initial: 0 });
    const wrapper = createWrapper();

    renderHook(() => useCount(100), { wrapper });
    await act(() => sleep(20));
    const later = renderHook(() => useCount(), { wrapper });

    expect(later.result.current[0]).toBe(100);
  });

  it('sends an onGet error to onError and to SWR, which retries it', async() => {
    const onError = vi.fn();
    let online: (value: number) => void = () => undefined;
    const onGet = vi.fn()
      .mockRejectedValueOnce(new Error('offline'))
      .mockReturnValueOnce(new Promise<number>(resolve => {
        online = resolve;
      }));

    const { result } = renderHook(
      () => useStore(
        { key: '@test/load-retry', initial: 0, persistor: { onGet, onSet: vi.fn() }, onError },
        { errorRetryInterval: 10 }
      ),
      { wrapper: createWrapper() }
    );

    await waitFor(() => expect(result.current[2].error).toEqual(new Error('offline')));
    expect(result.current[0]).toBe(0);
    expect(onError).toHaveBeenCalledWith(new Error('offline'));

    await waitFor(() => expect(onGet).toHaveBeenCalledTimes(2));
    act(() => online(7));
    await waitFor(() => expect(result.current[0]).toBe(7));
    expect(result.current[2].error).toBeUndefined();
    expect(onGet).toHaveBeenCalledTimes(2);
  });

  it('keeps initial without an error or a retry when retryOnError is false', async() => {
    const onError = vi.fn();
    const onGet = vi.fn().mockRejectedValue(new Error('corrupt'));

    const { result } = renderHook(
      () => useStore(
        { key: '@test/load-no-retry', initial: 0, persistor: { onGet, onSet: vi.fn() }, onError, retryOnError: false },
        { errorRetryInterval: 10 }
      ),
      { wrapper: createWrapper() }
    );

    await waitFor(() => expect(onError).toHaveBeenCalledWith(new Error('corrupt')));
    await act(() => sleep(50));

    expect(result.current[0]).toBe(0);
    expect(result.current[2].error).toBeUndefined();
    expect(onGet).toHaveBeenCalledTimes(1);
  });

  it('keeps a value that reached the cache while a failing onGet ran, when retryOnError is false', async() => {
    const cache: Cache = new Map();
    const cacheKey = unstable_serialize('@test/load-cache-filled');
    const onGet = vi.fn(async() => {
      // a cache provider that fills itself (from IndexedDB, for example) while onGet waits
      cache.set(cacheKey, { data: 9 });
      await sleep(10);
      throw new Error('corrupt');
    });

    const { result } = renderHook(
      () => useStore({
        key: '@test/load-cache-filled',
        initial: 0,
        persistor: { onGet, onSet: vi.fn() },
        onError: vi.fn(),
        retryOnError: false
      }),
      { wrapper: createWrapper(cache) }
    );

    await waitFor(() => expect(result.current[0]).toBe(9));
  });
});
