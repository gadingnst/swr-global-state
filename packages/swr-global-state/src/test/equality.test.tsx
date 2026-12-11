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

  it('shows a new Map or Set once one is stored, as it persists it', async() => {
    const onSet = vi.fn();
    const wrapper = createWrapper();
    const map = renderHook(
      () => useStore({ key: '@test/eq-map-stored', initial: new Map([['a', 1]]), persistor: { onSet, onGet: () => new Map([['a', 1]]) } }),
      { wrapper }
    );
    const set = renderHook(
      () => useStore({ key: '@test/eq-set-stored', initial: new Set([1]), persistor: { onSet, onGet: () => new Set([1]) } }),
      { wrapper }
    );
    await waitFor(() => expect(set.result.current[2].isLoading).toBe(false));
    expect(map.result.current[2].isLoading).toBe(false);

    const nextMap = new Map([['a', 2]]);
    const nextSet = new Set([2]);
    act(() => map.result.current[1](nextMap));
    act(() => set.result.current[1](nextSet));

    await waitFor(() => expect(map.result.current[0]).toBe(nextMap));
    await waitFor(() => expect(set.result.current[0]).toBe(nextSet));
    expect(onSet).toHaveBeenCalledWith('@test/eq-map-stored', nextMap);
    expect(onSet).toHaveBeenCalledWith('@test/eq-set-stored', nextSet);
  });

  it('lets a compare passed in the SWR options decide re-renders', async() => {
    const { result } = renderHook(
      () => useStore(
        { key: '@test/eq-swr-compare', initial: { n: 0 }, persistor: { onSet: vi.fn(), onGet: () => ({ n: 0 }) } },
        // objects always equal, anything else by ===
        { compare: (a, b) => (typeof a === 'object' && typeof b === 'object') || a === b }
      ),
      { wrapper: createWrapper() }
    );
    await waitFor(() => expect(result.current[2].isLoading).toBe(false));
    const before = result.current[0];

    act(() => result.current[1]({ n: 1 }));
    await act(() => sleep(10));

    expect(result.current[0]).toBe(before);
  });
});

class Point {
  constructor(public x: number) {}
}

let changeId = 0;

/** Sets `next` on a store holding `initial`; tells whether `onSet` ran and what the state became. */
async function update<T>(initial: T, next: T) {
  const onSet = vi.fn();
  const key = `@test/eq-change-${++changeId}`;
  const { result } = renderHook(
    () => useStore({ key, initial, persistor: { onSet, onGet: () => initial } }),
    { wrapper: createWrapper() }
  );
  await waitFor(() => expect(result.current[2].isLoading).toBe(false));
  act(() => result.current[1](next));
  await act(() => sleep(10));
  return { written: onSet.mock.calls.length > 0, state: result.current[0] };
}

describe('default isEqual compared with the JSON comparison before 2.4.0', () => {
  it.each([
    ['a RegExp', /a/, /b/],
    ['an ArrayBuffer', new Uint8Array([1]).buffer, new Uint8Array([2]).buffer],
    ['a DataView', new DataView(new Uint8Array([1]).buffer), new DataView(new Uint8Array([2]).buffer)],
    ['an object with no own enumerable fields', new URLSearchParams('a=1'), new URLSearchParams('a=2')],
    ['a function inside an object', { run: () => 1 }, { run: () => 2 }],
    ['NaN where null was', [null], [NaN]],
    ['-0 where 0 was', 0, -0],
    ['a field set to undefined', {}, { a: undefined }],
    ['a class instance with the fields of a plain object', { x: 1 }, new Point(1)],
    ['another typed array type with the same numbers', new Uint8Array([1]), new Float32Array([1])]
  ])('now writes %s', async(_name, initial: unknown, next: unknown) => {
    const { written, state } = await update(initial, next);

    expect(written).toBe(true);
    expect(state).toBe(next);
  });

  it.each([
    ['the same fields in another order', { a: 1, b: 2 }, { b: 2, a: 1 }],
    ['a Set with the same values in another order', new Set([1, 2]), new Set([2, 1])],
    ['a Map with the same entries in another order', new Map([['a', 1], ['b', 2]]), new Map([['b', 2], ['a', 1]])],
    ['an equal BigInt inside an object', { n: BigInt(1) }, { n: BigInt(1) }],
    ['an equal circular object', circular('a'), circular('a')]
  ])('no longer writes %s', async(_name, initial: unknown, next: unknown) => {
    const { written, state } = await update(initial, next);

    expect(written).toBe(false);
    expect(state).toBe(initial);
  });

  it('still compares objects with toJSON by its result', async() => {
    const same = await update(new URL('https://example.com/a'), new URL('https://example.com/a'));
    const other = await update(new URL('https://example.com/a'), new URL('https://example.com/b'));

    expect(same.written).toBe(false);
    expect(other.written).toBe(true);
  });
});
