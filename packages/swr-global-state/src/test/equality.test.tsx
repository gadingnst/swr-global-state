import { act, renderHook, waitFor } from '@testing-library/react';
import { describe, expect, it, vi } from 'vitest';
import { useStore } from '../index';
import { createWrapper, sleep } from './test-utils';

type Node = { name: string; self?: Node; };

function circular(name: string): Node {
  const node: Node = { name };
  node.self = node;
  return node;
}

describe('equality check before an update', () => {
  it('updates a BigInt state', async() => {
    const { result } = renderHook(
      () => useStore({ key: '@test/eq-bigint', initial: BigInt(1) }),
      { wrapper: createWrapper() }
    );

    act(() => result.current[1](BigInt(2)));

    await waitFor(() => expect(result.current[0]).toBe(BigInt(2)));
  });

  it('updates a circular object state', async() => {
    const { result } = renderHook(
      () => useStore({ key: '@test/eq-circular', initial: circular('a') }),
      { wrapper: createWrapper() }
    );

    act(() => result.current[1](circular('b')));

    await waitFor(() => expect(result.current[0].name).toBe('b'));
  });

  it('updates a Map state when its entries change', async() => {
    const { result } = renderHook(
      () => useStore({ key: '@test/eq-map', initial: new Map<string, number>() }),
      { wrapper: createWrapper() }
    );

    act(() => result.current[1](new Map([['a', 1]])));

    await waitFor(() => expect(result.current[0].get('a')).toBe(1));
  });

  it('updates a Set state when its values change', async() => {
    const { result } = renderHook(
      () => useStore({ key: '@test/eq-set', initial: new Set<string>() }),
      { wrapper: createWrapper() }
    );

    act(() => result.current[1](new Set(['a'])));

    await waitFor(() => expect(result.current[0].has('a')).toBe(true));
  });

  it('updates a Date state to another time', async() => {
    const { result } = renderHook(
      () => useStore({ key: '@test/eq-date', initial: new Date(0) }),
      { wrapper: createWrapper() }
    );

    act(() => result.current[1](new Date(1000)));

    await waitFor(() => expect(result.current[0].getTime()).toBe(1000));
  });

  it('skips persisting a value that equals the current one', async() => {
    const onSet = vi.fn();
    const { result } = renderHook(
      () => useStore({
        key: '@test/eq-skip',
        initial: { a: 1 },
        persistor: { onSet, onGet: () => ({ a: 1 }) }
      }),
      { wrapper: createWrapper() }
    );
    await waitFor(() => expect(result.current[0]).toEqual({ a: 1 }));

    act(() => result.current[1]({ a: 1 }));
    act(() => result.current[1]({ a: 2 }));

    await waitFor(() => expect(result.current[0]).toEqual({ a: 2 }));
    expect(onSet).toHaveBeenCalledTimes(1);
  });

  it('uses a custom isEqual', async() => {
    const onSet = vi.fn();
    const isEqual = vi.fn((a: { id: number; at: number; }, b: { id: number; at: number; }) => a.id === b.id);
    const { result } = renderHook(
      () => useStore({
        key: '@test/eq-custom',
        initial: { id: 1, at: 0 },
        persistor: { onSet, onGet: () => ({ id: 1, at: 0 }) },
        isEqual
      }),
      { wrapper: createWrapper() }
    );
    await waitFor(() => expect(result.current[0]).toEqual({ id: 1, at: 0 }));

    act(() => result.current[1]({ id: 1, at: 5 }));
    await waitFor(() => expect(isEqual).toHaveBeenCalled());

    expect(result.current[0]).toEqual({ id: 1, at: 0 });
    expect(onSet).not.toHaveBeenCalled();
  });

  it('treats a BigInt or circular value as equal to itself', async() => {
    const onSet = vi.fn();
    const node = circular('a');
    const wrapper = createWrapper();
    const big = renderHook(
      () => useStore({ key: '@test/eq-self-bigint', initial: BigInt(1), persistor: { onSet, onGet: () => BigInt(1) } }),
      { wrapper }
    );
    const tree = renderHook(
      () => useStore({ key: '@test/eq-self-circular', initial: node, persistor: { onSet, onGet: () => node } }),
      { wrapper }
    );
    await waitFor(() => expect(tree.result.current[2].isLoading).toBe(false));

    act(() => big.result.current[1](BigInt(1)));
    act(() => tree.result.current[1](node));
    await act(() => sleep(20));

    expect(onSet).not.toHaveBeenCalled();
    expect(tree.result.current[0]).toBe(node);
  });
});
