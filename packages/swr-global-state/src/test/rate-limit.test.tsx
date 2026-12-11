import { act, renderHook, waitFor } from '@testing-library/react';
import { describe, expect, it, vi } from 'vitest';
import { createStore, useStore, type StateKey } from '../index';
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

  describe('customFunction', () => {
    function customDebounce<T>() {
      return vi.fn((write: (key: StateKey, data: T) => Promise<void>, delay: number) => {
        let timer: ReturnType<typeof setTimeout> | undefined;
        return (key: StateKey, data: T) => {
          clearTimeout(timer);
          timer = setTimeout(() => write(key, data), delay);
        };
      });
    }

    it('replaces the built-in limiter and gets the write function and delay', async() => {
      const onSet = vi.fn();
      const customFunction = customDebounce<string>();
      const useText = createStore<string>({
        key: '@test/rl-custom',
        initial: '',
        persistor: { onSet, onGet: () => '' },
        rateLimit: { type: 'throttle', delay: 30, customFunction }
      });

      const { result } = renderHook(() => useText(), { wrapper: createWrapper() });
      act(() => result.current[1]('a'));
      act(() => result.current[1]('ab'));
      await act(() => sleep(80));

      expect(customFunction).toHaveBeenCalledTimes(1);
      expect(customFunction).toHaveBeenCalledWith(expect.any(Function), 30);
      expect(onSet.mock.calls).toEqual([['@test/rl-custom', 'ab']]);
    });

    it('gives a write function that sends onSet errors to onError and never rejects', async() => {
      const onError = vi.fn();
      const outcomes: string[] = [];
      const useText = createStore<string>({
        key: '@test/rl-custom-error',
        initial: '',
        persistor: { onSet: vi.fn().mockRejectedValue(new Error('quota')), onGet: () => '' },
        onError,
        rateLimit: {
          type: 'debounce',
          delay: 0,
          customFunction: write => (key, data) => {
            write(key, data).then(() => outcomes.push('resolved'), () => outcomes.push('rejected'));
          }
        }
      });

      const { result } = renderHook(() => useText(), { wrapper: createWrapper() });
      act(() => result.current[1]('a'));

      await waitFor(() => expect(outcomes).toEqual(['resolved']));
      expect(onError).toHaveBeenCalledWith(new Error('quota'));
    });

    it('does not write a held write early when the last component unmounts', async() => {
      const onSet = vi.fn();
      const useText = createStore<string>({
        key: '@test/rl-custom-unmount',
        initial: '',
        persistor: { onSet, onGet: () => '' },
        rateLimit: { type: 'debounce', delay: 40, customFunction: customDebounce<string>() }
      });

      const { result, unmount } = renderHook(() => useText(), { wrapper: createWrapper() });
      act(() => result.current[1]('a'));
      unmount();
      await sleep(10);
      expect(onSet).not.toHaveBeenCalled();

      await sleep(60);
      expect(onSet).toHaveBeenCalledWith('@test/rl-custom-unmount', 'a');
    });

    it('applies an external change while it holds a write', async() => {
      let onChange: (value: string | null | undefined) => void = () => undefined;
      const useText = createStore<string>({
        key: '@test/rl-custom-external',
        initial: '',
        persistor: {
          onSet: vi.fn(),
          onGet: () => '',
          subscribe: (_key, listener) => {
            onChange = listener;
            return () => undefined;
          }
        },
        rateLimit: { type: 'debounce', delay: 40, customFunction: customDebounce<string>() }
      });

      const { result } = renderHook(() => useText(), { wrapper: createWrapper() });
      await waitFor(() => expect(result.current[2].isLoading).toBe(false));
      act(() => result.current[1]('local'));
      act(() => onChange('other tab'));

      await waitFor(() => expect(result.current[0]).toBe('other tab'));
    });
  });
});
