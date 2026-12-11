import { act, renderHook, waitFor } from '@testing-library/react';
import { describe, expect, it, vi } from 'vitest';
import { createStore, useStore } from '../index';
import { createWrapper, sleep } from './test-utils';

describe('rate-limited persistence', () => {
  it('persists a debounced write when rateLimit is an inline object', async() => {
    const onSet = vi.fn();
    const onGet = vi.fn().mockReturnValue(0);

    const { result } = renderHook(
      () => useStore({
        key: '@test/rl-inline',
        initial: 0,
        persistor: { onSet, onGet },
        rateLimit: { type: 'debounce', delay: 30 }
      }),
      { wrapper: createWrapper() }
    );
    await waitFor(() => expect(onGet).toHaveBeenCalled());

    act(() => result.current[1](1));
    await waitFor(() => expect(result.current[0]).toBe(1));
    await act(() => sleep(80));

    expect(onSet).toHaveBeenCalledTimes(1);
    expect(onSet).toHaveBeenCalledWith('@test/rl-inline', 1);
  });

  it('uses one debouncer per key across components', async() => {
    const onSet = vi.fn();
    const useCounter = createStore<number>({
      key: '@test/rl-shared',
      initial: 0,
      persistor: { onSet, onGet: () => 0 },
      rateLimit: { type: 'debounce', delay: 40 }
    });
    const wrapper = createWrapper();

    const a = renderHook(() => useCounter(), { wrapper });
    const b = renderHook(() => useCounter(), { wrapper });

    act(() => a.result.current[1](1));
    act(() => b.result.current[1](2));
    await waitFor(() => expect(a.result.current[0]).toBe(2));
    await act(() => sleep(100));

    expect(onSet).toHaveBeenCalledTimes(1);
    expect(onSet).toHaveBeenCalledWith('@test/rl-shared', 2);
  });

  it('flushes a pending write when the last component unmounts', async() => {
    const onSet = vi.fn();
    const useCounter = createStore<number>({
      key: '@test/rl-unmount',
      initial: 0,
      persistor: { onSet, onGet: () => 0 },
      rateLimit: { type: 'debounce', delay: 1000 }
    });

    const { result, unmount } = renderHook(() => useCounter(), { wrapper: createWrapper() });
    act(() => result.current[1](7));
    await waitFor(() => expect(result.current[0]).toBe(7));
    unmount();
    await sleep(10);

    expect(onSet).toHaveBeenCalledWith('@test/rl-unmount', 7);
  });

  it('sends the trailing throttled write with the latest value', async() => {
    const onSet = vi.fn();
    const useCounter = createStore<number>({
      key: '@test/rl-throttle',
      initial: 0,
      persistor: { onSet, onGet: () => 0 },
      rateLimit: { type: 'throttle', delay: 40 }
    });

    const { result } = renderHook(() => useCounter(), { wrapper: createWrapper() });
    act(() => result.current[1](1));
    act(() => result.current[1](2));
    act(() => result.current[1](3));
    await waitFor(() => expect(result.current[0]).toBe(3));
    await act(() => sleep(100));

    expect(onSet.mock.calls.map(call => call[1])).toEqual([1, 3]);
  });
});
