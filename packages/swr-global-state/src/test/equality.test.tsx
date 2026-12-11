import { act, renderHook, waitFor } from '@testing-library/react';
import { describe, expect, it, vi } from 'vitest';
import { useStore } from '../index';
import { createWrapper } from './test-utils';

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
});
