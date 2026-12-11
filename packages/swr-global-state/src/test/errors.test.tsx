import { act, renderHook, waitFor } from '@testing-library/react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { useStore } from '../index';
import { createWrapper, sleep } from './test-utils';

describe('persist errors', () => {
  const unhandled = vi.fn();

  beforeEach(() => {
    unhandled.mockReset();
    process.on('unhandledRejection', unhandled);
  });

  afterEach(() => {
    process.off('unhandledRejection', unhandled);
  });

  it('sends a rate-limited onSet rejection to onError only', async() => {
    const onError = vi.fn();
    const onSet = vi.fn().mockRejectedValue(new Error('disk full'));
    const params = {
      key: '@test/err-rate-limited',
      initial: 0,
      persistor: { onSet, onGet: () => 0 },
      onError,
      retryOnError: false,
      rateLimit: { type: 'debounce', delay: 10 } as const
    };

    const { result } = renderHook(() => useStore(params), { wrapper: createWrapper() });

    act(() => result.current[1](1));
    await waitFor(() => expect(onError).toHaveBeenCalledWith(expect.objectContaining({ message: 'disk full' })));
    await sleep(20);

    expect(unhandled).not.toHaveBeenCalled();
  });

  it('sends a synchronous onSet throw to onError and still updates the state', async() => {
    const onError = vi.fn();
    const onSet = vi.fn(() => {
      throw new Error('quota exceeded');
    });

    const { result } = renderHook(
      () => useStore({
        key: '@test/err-sync-throw',
        initial: 0,
        persistor: { onSet, onGet: () => 0 },
        onError
      }),
      { wrapper: createWrapper() }
    );

    act(() => result.current[1](1));
    await waitFor(() => expect(onError).toHaveBeenCalledWith(expect.objectContaining({ message: 'quota exceeded' })));
    await sleep(20);

    expect(result.current[0]).toBe(1);
    expect(unhandled).not.toHaveBeenCalled();
  });
});

describe('async updater', () => {
  it('persists the resolved value, not the promise', async() => {
    const onSet = vi.fn();
    const { result } = renderHook(
      () => useStore({
        key: '@test/async-updater',
        initial: 1,
        persistor: { onSet, onGet: () => 1 }
      }),
      { wrapper: createWrapper() }
    );

    act(() => result.current[1](async prev => prev + 1));
    await waitFor(() => expect(result.current[0]).toBe(2));

    expect(onSet).toHaveBeenCalledTimes(1);
    expect(onSet).toHaveBeenCalledWith('@test/async-updater', 2);
  });

  it('does not persist an async update that a newer change replaced', async() => {
    const onSet = vi.fn();
    const { result } = renderHook(
      () => useStore({
        key: '@test/async-replaced',
        initial: 0,
        persistor: { onSet, onGet: () => 0 }
      }),
      { wrapper: createWrapper() }
    );

    act(() => result.current[1](async() => {
      await sleep(20);
      return 5;
    }));
    act(() => result.current[1](2));
    await act(() => sleep(50));

    expect(result.current[0]).toBe(2);
    expect(onSet.mock.calls).toEqual([['@test/async-replaced', 2]]);
  });
});
