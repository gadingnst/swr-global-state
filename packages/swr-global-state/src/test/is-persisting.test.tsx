import { act, renderHook, waitFor } from '@testing-library/react';
import { describe, expect, it, vi } from 'vitest';
import { createStore } from '../index';
import { createWrapper } from './test-utils';

describe('isPersisting', () => {
  it('is true in every component while an async onSet runs', async() => {
    let finish: () => void = () => undefined;
    const onSet = vi.fn(() => new Promise<void>(resolve => {
      finish = resolve;
    }));
    const useCount = createStore<number>({
      key: '@test/is-persisting',
      initial: 0,
      persistor: { onSet, onGet: () => 0 }
    });
    const wrapper = createWrapper();

    const a = renderHook(() => useCount(), { wrapper });
    const b = renderHook(() => useCount(), { wrapper });
    await waitFor(() => expect(a.result.current[0]).toBe(0));

    act(() => a.result.current[1](1));
    await waitFor(() => expect(b.result.current[2].isPersisting).toBe(true));
    expect(a.result.current[2].isPersisting).toBe(true);

    await act(async() => finish());
    await waitFor(() => expect(a.result.current[2].isPersisting).toBe(false));
    expect(b.result.current[2].isPersisting).toBe(false);
  });

  it('stays true until the last of several overlapping writes finishes', async() => {
    const finishes: Array<() => void> = [];
    const onSet = vi.fn(() => new Promise<void>(resolve => {
      finishes.push(resolve);
    }));
    const useCount = createStore<number>({
      key: '@test/is-persisting-overlap',
      initial: 0,
      persistor: { onSet, onGet: () => 0 }
    });

    const { result } = renderHook(() => useCount(), { wrapper: createWrapper() });
    await waitFor(() => expect(result.current[2].isLoading).toBe(false));

    act(() => result.current[1](1));
    act(() => result.current[1](2));
    await waitFor(() => expect(onSet).toHaveBeenCalledTimes(2));
    expect(result.current[2].isPersisting).toBe(true);

    await act(async() => finishes[0]());
    expect(result.current[2].isPersisting).toBe(true);

    await act(async() => finishes[1]());
    await waitFor(() => expect(result.current[2].isPersisting).toBe(false));
  });
});
