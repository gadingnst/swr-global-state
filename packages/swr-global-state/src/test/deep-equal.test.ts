import { describe, expect, it } from 'vitest';
import { deepEqual, shallowEqual } from '../index';

type Node = { name: string; next?: Node; };

function ring(...names: string[]): Node {
  const nodes = names.map(name => ({ name }) as Node);
  nodes.forEach((node, index) => {
    node.next = nodes[(index + 1) % nodes.length];
  });
  return nodes[0];
}

class Point {
  constructor(public x: number, public y: number) {}
}

class Empty {}

const shared = { id: 1 };
const one = { n: 1 };
const oneAgain = { n: 1 };
const two = { n: 2 };
const twoAgain = { n: 2 };

describe('deepEqual', () => {
  it.each<[string, unknown, unknown]>([
    ['the same reference', shared, shared],
    ['NaN and NaN', NaN, NaN],
    ['equal BigInts', BigInt(5), BigInt(5)],
    ['nested plain objects', { a: { b: [1, { c: 'x' }] } }, { a: { b: [1, { c: 'x' }] } }],
    ['objects with fields in another order', { a: 1, b: 2 }, { b: 2, a: 1 }],
    ['objects without a prototype', Object.assign(Object.create(null), { a: 1 }), Object.assign(Object.create(null), { a: 1 })],
    ['empty plain objects', {}, {}],
    ['Dates with the same time', new Date(5), new Date(5)],
    ['two invalid Dates', new Date(NaN), new Date(NaN)],
    ['RegExps with the same source and flags', /a+/gi, /a+/gi],
    ['Maps with deep-equal values', new Map([['a', { n: 1 }]]), new Map([['a', { n: 1 }]])],
    ['Maps with deep-equal object keys', new Map([[{ k: 1 }, 'v']]), new Map([[{ k: 1 }, 'v']])],
    ['Sets with deep-equal members', new Set([{ n: 1 }, 2]), new Set([2, { n: 1 }])],
    ['Sets of members equal to each other', new Set([{ n: 1 }, { n: 1 }]), new Set([{ n: 1 }, { n: 1 }])],
    ['typed arrays with the same bytes', new Float64Array([1.5, NaN]), new Float64Array([1.5, NaN])],
    ['DataViews with the same bytes', new DataView(new Uint8Array([1, 2]).buffer), new DataView(new Uint8Array([1, 2]).buffer)],
    ['ArrayBuffers with the same bytes', new Uint8Array([3]).buffer, new Uint8Array([3]).buffer],
    ['class instances with equal fields', new Point(1, 2), new Point(1, 2)],
    ['objects whose toJSON returns the same (URL)', new URL('https://example.com/a'), new URL('https://example.com/a')],
    ['circular objects of the same shape', ring('a', 'b'), ring('a', 'b')]
  ])('treats %s as equal', (_name, a, b) => {
    expect(deepEqual(a, b)).toBe(true);
  });

  it.each<[string, unknown, unknown]>([
    ['0 and -0', 0, -0],
    ['null and an object', null, {}],
    ['an object and null', {}, null],
    ['a number and its string', 1, '1'],
    ['a Date and its ISO string', new Date(0), new Date(0).toISOString()],
    ['objects with another value', { a: 1 }, { a: 2 }],
    ['objects with another number of fields', { a: 1 }, { a: 1, b: 2 }],
    ['objects with other field names', { a: 1, b: undefined }, { a: 1, c: undefined }],
    ['a field set to undefined and a missing field', { a: undefined }, {}],
    ['NaN and null', [NaN], [null]],
    ['Infinity and null', [Infinity], [null]],
    ['different functions', { run: () => 1 }, { run: () => 1 }],
    ['arrays of another length', [1, 2], [1, 2, 3]],
    ['arrays with another item', [1, { a: 1 }], [1, { a: 2 }]],
    ['an array and an object with the same indexes', ['a'], { 0: 'a' }],
    ['a plain object and a class instance', { x: 1, y: 2 }, new Point(1, 2)],
    ['Dates with another time', new Date(1), new Date(2)],
    ['RegExps with other flags', /a/g, /a/i],
    ['RegExps with another source', /a/, /b/],
    ['a Map with fewer entries', new Map(), new Map([['a', 1]])],
    ['Maps with another key', new Map([['a', 1]]), new Map([['b', 1]])],
    ['Maps with another value', new Map([['a', 1]]), new Map([['a', 2]])],
    ['Sets with another member', new Set([{ n: 1 }]), new Set([{ n: 2 }])],
    ['Sets where one member would match twice', new Set([{ n: 1 }, { n: 1 }]), new Set([{ n: 1 }, { n: 2 }])],
    ['typed arrays of another type', new Uint8Array([1]), new Int8Array([1])],
    ['typed arrays of another length', new Uint8Array([1]), new Uint8Array([1, 0])],
    ['typed arrays with another byte', new Uint8Array([1, 2]), new Uint8Array([1, 3])],
    ['class instances with another field', new Point(1, 2), new Point(1, 3)],
    ['objects whose toJSON returns something else (URL)', new URL('https://example.com/a'), new URL('https://example.com/b')],
    ['class instances without own fields', new Empty(), new Empty()],
    ['Errors with the same message', new Error('x'), new Error('x')],
    ['circular objects of another shape', ring('a', 'b'), ring('a', 'c')],
    ['a pair compared again after it failed to match in a Set', { set: new Set([one, two]), item: one }, { set: new Set([twoAgain, oneAgain]), item: twoAgain }]
  ])('treats %s as different', (_name, a, b) => {
    expect(deepEqual(a, b)).toBe(false);
  });
});

describe('shallowEqual', () => {
  it.each<[string, unknown, unknown]>([
    ['the same reference', shared, shared],
    ['objects with the same values', { a: 1, b: shared }, { b: shared, a: 1 }],
    ['arrays with the same items', [1, shared], [1, shared]]
  ])('treats %s as equal', (_name, a, b) => {
    expect(shallowEqual(a, b)).toBe(true);
  });

  it.each<[string, unknown, unknown]>([
    ['nested objects that are equal but not the same', { a: { id: 1 } }, { a: { id: 1 } }],
    ['arrays with another item', [1, 2], [1, 3]],
    ['objects with another number of fields', { a: 1 }, { a: 1, b: 2 }],
    ['objects with other field names', { a: 1, b: undefined }, { a: 1, c: undefined }],
    ['a number and an object', 1, {}],
    ['null and an object', null, {}],
    ['0 and -0', 0, -0]
  ])('treats %s as different', (_name, a, b) => {
    expect(shallowEqual(a, b)).toBe(false);
  });
});
