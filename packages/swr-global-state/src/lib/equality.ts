function replacer(_key: string, value: unknown) {
  if (value instanceof Map) return { $map: Array.from(value) };
  if (value instanceof Set) return { $set: Array.from(value) };
  return value;
}

/**
 * Default `isEqual`: the same value by `Object.is`, or the same JSON
 * (Map and Set compared by their entries). A value JSON cannot encode
 * (BigInt, a circular object) is equal only to itself.
 */
export function defaultIsEqual(a: unknown, b: unknown): boolean {
  if (Object.is(a, b)) return true;
  try {
    return JSON.stringify(a, replacer) === JSON.stringify(b, replacer);
  } catch {
    return false;
  }
}
