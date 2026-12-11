type Collection = Map<unknown, unknown> | Set<unknown>;

const hasOwn = Object.prototype.hasOwnProperty;
const missing = {};

function isPlain(proto: unknown) {
  return proto === Object.prototype || proto === null;
}

function bytes(value: ArrayBuffer | ArrayBufferView) {
  return ArrayBuffer.isView(value)
    ? new Uint8Array(value.buffer, value.byteOffset, value.byteLength)
    : new Uint8Array(value);
}

/** The key of `pool` equal to `key` and not matched yet: the same one, or a deep-equal object. */
function matchKey(pool: Collection, key: unknown, used: Set<unknown>, stack: unknown[]) {
  if (pool.has(key) && !used.has(key)) return key;
  if (key !== null && typeof key === 'object') {
    const keys = pool.keys();
    for (let step = keys.next(); !step.done; step = keys.next()) {
      if (!used.has(step.value) && equal(key, step.value, stack)) return step.value;
    }
  }
  return missing;
}

function equalCollections(a: Collection, b: Collection, stack: unknown[]) {
  if (a.size !== b.size) return false;
  const used = new Set<unknown>();
  const entries = a.entries();
  for (let step = entries.next(); !step.done; step = entries.next()) {
    const [key, value] = step.value;
    const match = matchKey(b, key, used, stack);
    if (match === missing) return false;
    used.add(match);
    if (a instanceof Map && !equal(value, (b as Map<unknown, unknown>).get(match), stack)) return false;
  }
  return true;
}

function equalObjects(a: object, b: object, stack: unknown[]): boolean {
  const proto = Object.getPrototypeOf(a);
  if (proto !== Object.getPrototypeOf(b)) return false;
  if (a instanceof Date) return Object.is(a.getTime(), (b as Date).getTime());
  if (a instanceof RegExp) return a.source === (b as RegExp).source && a.flags === (b as RegExp).flags;
  if (a instanceof ArrayBuffer || ArrayBuffer.isView(a)) {
    const x = bytes(a);
    const y = bytes(b as ArrayBuffer);
    if (x.length !== y.length) return false;
    for (let i = 0; i < x.length; i++) if (x[i] !== y[i]) return false;
    return true;
  }
  if (a instanceof Map || a instanceof Set) return equalCollections(a, b as Collection, stack);
  if (Array.isArray(a)) {
    const other = b as unknown[];
    if (a.length !== other.length) return false;
    for (let i = 0; i < a.length; i++) if (!equal(a[i], other[i], stack)) return false;
    return true;
  }
  const record = a as Record<string, unknown>;
  const otherRecord = b as Record<string, unknown>;
  // As JSON did: an object with toJSON (URL, many date and decimal classes) is compared by what it returns.
  if (!isPlain(proto) && typeof record.toJSON === 'function') {
    return equal((record.toJSON as () => unknown)(), (otherRecord.toJSON as () => unknown)(), stack);
  }
  const keys = Object.keys(a);
  if (keys.length !== Object.keys(b).length) return false;
  // A class instance with no own enumerable field (Error, URLSearchParams, private fields) shows nothing to compare.
  if (keys.length === 0) return isPlain(proto);
  for (let i = 0; i < keys.length; i++) {
    const key = keys[i];
    if (!hasOwn.call(b, key) || !equal(record[key], otherRecord[key], stack)) return false;
  }
  return true;
}

function equal(a: unknown, b: unknown, stack: unknown[]): boolean {
  if (Object.is(a, b)) return true;
  if (a === null || b === null || typeof a !== 'object' || typeof b !== 'object') return false;
  // A pair already being compared higher up (a cycle) is taken as equal; the rest of the walk decides.
  for (let i = 0; i < stack.length; i += 2) {
    if (stack[i] === a && stack[i + 1] === b) return true;
  }
  stack.push(a, b);
  const result = equalObjects(a, b, stack);
  stack.length -= 2;
  return result;
}

/**
 * The default `isEqual`. Compares values deeply and stops at the first difference:
 * - primitives with `Object.is` (`NaN` equals `NaN`, `0` differs from `-0`);
 * - plain objects by their own enumerable fields, arrays item by item;
 * - `Date` by time, `RegExp` by source and flags, `Map` and `Set` by entries in any order,
 *   typed arrays, `DataView` and `ArrayBuffer` by bytes;
 * - circular values by their shape.
 * Values with different prototypes are different. A class instance is compared by what its
 * `toJSON` returns when it has one, otherwise by its own enumerable fields; one with none
 * is equal only to itself.
 */
export function deepEqual(a: unknown, b: unknown): boolean {
  return equal(a, b, []);
}

/**
 * One level deep, like `React.memo`: `Object.is` on the values, then the own enumerable
 * fields of objects (and items of arrays) each compared with `Object.is`.
 */
export function shallowEqual(a: unknown, b: unknown): boolean {
  if (Object.is(a, b)) return true;
  if (a === null || b === null || typeof a !== 'object' || typeof b !== 'object') return false;
  const keys = Object.keys(a);
  if (keys.length !== Object.keys(b).length) return false;
  for (let i = 0; i < keys.length; i++) {
    const key = keys[i];
    if (!hasOwn.call(b, key) || !Object.is((a as Record<string, unknown>)[key], (b as Record<string, unknown>)[key])) {
      return false;
    }
  }
  return true;
}
