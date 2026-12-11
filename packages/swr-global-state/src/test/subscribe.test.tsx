import { act, renderHook, waitFor } from '@testing-library/react';
import { describe, expect, it, vi } from 'vitest';
import { createStore, type StatePersistor } from '../index';
import { createWrapper, sleep } from './test-utils';

function subscribablePersistor(stored: number) {
  const unsubscribe = vi.fn();
  let onChange: (value: number | null | undefined) => void = () => undefined;
  const persistor = {
    onGet: vi.fn(() => stored),
    onSet: vi.fn(),
    subscribe: vi.fn((_key, listener) => {
      onChange = listener;
      return unsubscribe;
    })
  } satisfies StatePersistor<number>;
  return { persistor, unsubscribe, change: (value: number | null | undefined) => onChange(value) };
}

describe('persistor.subscribe', () => {
  it('subscribes once per key and unsubscribes after the last component unmounts', async() => {
    const { persistor, unsubscribe } = subscribablePersistor(0);
    const useCount = createStore<number>({ key: '@test/sub-once', initial: 0, persistor });
    const wrapper = createWrapper();

    const a = renderHook(() => useCount(), { wrapper });
    const b = renderHook(() => useCount(), { wrapper });
    await waitFor(() => expect(persistor.onGet).toHaveBeenCalled());

    expect(persistor.subscribe).toHaveBeenCalledTimes(1);
    expect(persistor.subscribe).toHaveBeenCalledWith('@test/sub-once', expect.any(Function));

    a.unmount();
    expect(unsubscribe).not.toHaveBeenCalled();
    b.unmount();
    expect(unsubscribe).toHaveBeenCalledTimes(1);
  });

  it('applies an external change to every component without persisting it again', async() => {
    const { persistor, change } = subscribablePersistor(1);
    const useCount = createStore<number>({ key: '@test/sub-apply', initial: 0, persistor });
    const wrapper = createWrapper();

    const a = renderHook(() => useCount(), { wrapper });
    const b = renderHook(() => useCount(), { wrapper });
    await waitFor(() => expect(a.result.current[0]).toBe(1));

    act(() => change(5));

    await waitFor(() => expect(a.result.current[0]).toBe(5));
    expect(b.result.current[0]).toBe(5);
    expect(persistor.onSet).not.toHaveBeenCalled();
  });

  it('goes back to initial when the stored value is removed', async() => {
    const { persistor, change } = subscribablePersistor(3);
    const useCount = createStore<number>({ key: '@test/sub-removed', initial: 0, persistor });

    const { result } = renderHook(() => useCount(), { wrapper: createWrapper() });
    await waitFor(() => expect(result.current[0]).toBe(3));

    act(() => change(null));

    await waitFor(() => expect(result.current[0]).toBe(0));
  });

  it('ignores an external change while a local write is pending', async() => {
    const { persistor, change } = subscribablePersistor(0);
    const useCount = createStore<number>({
      key: '@test/sub-pending',
      initial: 0,
      persistor,
      rateLimit: { type: 'debounce', delay: 40 }
    });

    const { result } = renderHook(() => useCount(), { wrapper: createWrapper() });
    await waitFor(() => expect(persistor.onGet).toHaveBeenCalled());

    act(() => result.current[1](1));
    await waitFor(() => expect(result.current[0]).toBe(1));
    act(() => change(9));
    await act(() => sleep(80));

    expect(result.current[0]).toBe(1);
    expect(persistor.onSet).toHaveBeenCalledWith('@test/sub-pending', 1);
  });

  it('drops an async update that an external change replaced', async() => {
    const { persistor, change } = subscribablePersistor(0);
    const useCount = createStore<number>({ key: '@test/sub-async', initial: 0, persistor });

    const { result } = renderHook(() => useCount(), { wrapper: createWrapper() });
    await waitFor(() => expect(persistor.onGet).toHaveBeenCalled());

    act(() => result.current[1](async() => {
      await sleep(20);
      return 5;
    }));
    act(() => change(9));
    await act(() => sleep(50));

    expect(result.current[0]).toBe(9);
    expect(persistor.onSet).not.toHaveBeenCalled();
  });

  it('sends a subscribe error to onError instead of crashing the component', async() => {
    const onError = vi.fn();
    const useCount = createStore<number>({
      key: '@test/sub-throws',
      initial: 0,
      persistor: {
        onGet: () => 2,
        onSet: vi.fn(),
        subscribe: () => {
          throw new Error('storage blocked');
        }
      },
      onError
    });

    const { result } = renderHook(() => useCount(), { wrapper: createWrapper() });

    await waitFor(() => expect(result.current[0]).toBe(2));
    expect(onError).toHaveBeenCalledWith(expect.objectContaining({ message: 'storage blocked' }));
    act(() => result.current[1](3));
    await waitFor(() => expect(result.current[0]).toBe(3));
  });

  it('lets an async update finish when an external value equals the current one', async() => {
    const { persistor, change } = subscribablePersistor(1);
    const useCount = createStore<number>({ key: '@test/sub-equal-echo', initial: 0, persistor });

    const { result } = renderHook(() => useCount(), { wrapper: createWrapper() });
    await waitFor(() => expect(result.current[0]).toBe(1));

    act(() => result.current[1](async() => {
      await sleep(20);
      return 5;
    }));
    act(() => change(1));
    await act(() => sleep(50));

    expect(result.current[0]).toBe(5);
    expect(persistor.onSet).toHaveBeenCalledWith('@test/sub-equal-echo', 5);
  });
});
