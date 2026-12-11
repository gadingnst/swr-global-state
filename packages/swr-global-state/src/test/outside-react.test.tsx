import { act, renderHook, waitFor } from '@testing-library/react';
import { describe, expect, it, vi } from 'vitest';
import { createStore } from '../index';
import { sleep } from './test-utils';

// These tests use SWR's default cache on purpose: no SWRConfig wrapper.
describe('createStore outside React', () => {
  it('exposes the key', () => {
    const useCount = createStore({ key: '@test/out-key', initial: 0 });

    expect(useCount.key).toBe('@test/out-key');
  });

  it('returns initial before anything was set', () => {
    const useCount = createStore({ key: '@test/out-initial', initial: 4 });

    expect(useCount.getState()).toBe(4);
  });

  it('reads a value set by a component', async() => {
    const useCount = createStore({ key: '@test/out-read', initial: 0 });
    const { result } = renderHook(() => useCount());

    act(() => result.current[1](3));
    await waitFor(() => expect(result.current[0]).toBe(3));

    expect(useCount.getState()).toBe(3);
  });

  it('updates mounted components and persists through onSet', async() => {
    const onSet = vi.fn();
    const useCount = createStore({
      key: '@test/out-write',
      initial: 0,
      persistor: { onSet, onGet: () => 0 }
    });
    const { result } = renderHook(() => useCount());
    await waitFor(() => expect(result.current[2].isLoading).toBe(false));

    await act(() => useCount.setState(prev => prev + 2));

    await waitFor(() => expect(result.current[0]).toBe(2));
    expect(useCount.getState()).toBe(2);
    expect(onSet).toHaveBeenCalledWith('@test/out-write', 2);
  });

  it('works with no component mounted', async() => {
    const onSet = vi.fn();
    const useCount = createStore({
      key: '@test/out-headless',
      initial: 1,
      persistor: { onSet, onGet: () => 1 }
    });

    await expect(useCount.setState(prev => prev * 10)).resolves.toBe(10);

    expect(useCount.getState()).toBe(10);
    expect(onSet).toHaveBeenCalledWith('@test/out-headless', 10);
  });

  it('shares the rate limiter with components', async() => {
    const onSet = vi.fn();
    const useCount = createStore({
      key: '@test/out-rate-limit',
      initial: 0,
      persistor: { onSet, onGet: () => 0 },
      rateLimit: { type: 'debounce', delay: 30 }
    });
    const { result } = renderHook(() => useCount());
    await waitFor(() => expect(result.current[2].isLoading).toBe(false));

    act(() => result.current[1](1));
    await act(() => useCount.setState(2));
    await act(() => sleep(70));

    expect(onSet).toHaveBeenCalledTimes(1);
    expect(onSet).toHaveBeenCalledWith('@test/out-rate-limit', 2);
  });
});
