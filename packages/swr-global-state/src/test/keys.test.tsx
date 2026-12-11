import { act, renderHook, waitFor } from '@testing-library/react';
import { describe, expect, it, vi } from 'vitest';
import { useStore } from '../index';
import { createWrapper, sleep } from './test-utils';

describe('non-string keys', () => {
  it('keeps the state of an array key when another component mounts', async() => {
    const wrapper = createWrapper();
    const params = { key: ['@test/array-key', 1], initial: 0 };
    const swrConfig = { dedupingInterval: 0 };

    const first = renderHook(() => useStore(params, swrConfig), { wrapper });
    act(() => first.result.current[1](5));
    await waitFor(() => expect(first.result.current[0]).toBe(5));

    const second = renderHook(() => useStore(params, swrConfig), { wrapper });
    await waitFor(() => expect(second.result.current[1]).toBeTypeOf('function'));
    await act(() => new Promise(resolve => setTimeout(resolve, 20)));

    expect(first.result.current[0]).toBe(5);
    expect(second.result.current[0]).toBe(5);
  });

  it('reads the persisted value of an array key only once', async() => {
    const wrapper = createWrapper();
    const onGet = vi.fn().mockResolvedValue(3);
    const params = {
      key: ['@test/array-key-persisted', 'a'],
      initial: 0,
      persistor: { onGet, onSet: vi.fn() }
    };
    const swrConfig = { dedupingInterval: 0 };

    const first = renderHook(() => useStore(params, swrConfig), { wrapper });
    await waitFor(() => expect(first.result.current[0]).toBe(3));

    renderHook(() => useStore(params, swrConfig), { wrapper });
    await act(() => new Promise(resolve => setTimeout(resolve, 20)));

    expect(onGet).toHaveBeenCalledTimes(1);
  });

  it('sends a setState kept from an earlier key to the current key, like SWR mutate', async() => {
    const onSet = vi.fn();
    const persistor = { onGet: () => 0, onSet };
    const { result, rerender } = renderHook(
      ({ id }) => useStore({ key: ['@test/draft', id], initial: 0, persistor }),
      { wrapper: createWrapper(), initialProps: { id: 'a' } }
    );
    const setKept = result.current[1];

    rerender({ id: 'b' });
    act(() => setKept(5));

    await waitFor(() => expect(result.current[0]).toBe(5));
    expect(onSet).toHaveBeenCalledTimes(1);
    expect(onSet).toHaveBeenCalledWith(['@test/draft', 'b'], 5);
  });

  it('keeps the pending write of the earlier key when a kept setState writes the current key', async() => {
    const onSet = vi.fn();
    const params = (id: string) => ({
      key: ['@test/draft-rl', id],
      initial: 0,
      persistor: { onGet: () => 0, onSet },
      rateLimit: { type: 'debounce', delay: 30 } as const
    });
    const wrapper = createWrapper();
    renderHook(() => useStore(params('a')), { wrapper });
    const { result, rerender } = renderHook(({ id }) => useStore(params(id)), { wrapper, initialProps: { id: 'a' } });
    const setKept = result.current[1];

    act(() => setKept(1));
    rerender({ id: 'b' });
    act(() => setKept(2));
    await act(() => sleep(80));

    expect(onSet).toHaveBeenCalledTimes(2);
    expect(onSet).toHaveBeenCalledWith(['@test/draft-rl', 'a'], 1);
    expect(onSet).toHaveBeenCalledWith(['@test/draft-rl', 'b'], 2);
  });
});
