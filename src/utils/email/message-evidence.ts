/** Compare native storage data without serializing/copying large immutable text. */
export function sameMessageEvidence(
  a: unknown,
  b: unknown,
  seen = new WeakMap<object, WeakSet<object>>()
): boolean {
  if (Object.is(a, b)) return true;
  if (!a || !b || typeof a !== 'object' || typeof b !== 'object') return false;
  if (Array.isArray(a) !== Array.isArray(b)) return false;
  if (Array.isArray(a) && Array.isArray(b) && a.length !== b.length) return false;
  if (Object.getPrototypeOf(a) !== Object.getPrototypeOf(b)) return false;
  if (Object.getPrototypeOf(a) !== Object.prototype && !Array.isArray(a)) return false;
  if (seen.get(a)?.has(b)) return true;
  const matches = seen.get(a) || new WeakSet<object>();
  matches.add(b);
  seen.set(a, matches);
  const keys = Object.keys(a);
  const other = Object.keys(b);
  return (
    keys.length === other.length &&
    keys.every(
      (key) =>
        Object.getOwnPropertyDescriptor(b, key) !== undefined &&
        sameMessageEvidence(
          (a as Record<string, unknown>)[key],
          (b as Record<string, unknown>)[key],
          seen
        )
    )
  );
}

/** Copy mutable containers while sharing immutable strings (including raw MIME).
 * Native non-plain values retain their native clone semantics.
 */
export function copyMessageEvidence<T>(value: T, seen = new WeakMap<object, unknown>()): T {
  if (!value || typeof value !== 'object') return value;
  if (seen.has(value)) return seen.get(value) as T;
  if (!Array.isArray(value) && Object.getPrototypeOf(value) !== Object.prototype)
    return structuredClone(value);
  const copy = Array.isArray(value) ? new Array(value.length) : {};
  seen.set(value, copy);
  for (const [key, child] of Object.entries(value)) {
    Object.defineProperty(copy, key, {
      value: copyMessageEvidence(child, seen),
      enumerable: true,
      writable: true,
      configurable: true,
    });
  }
  return copy as T;
}
