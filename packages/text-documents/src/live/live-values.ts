// The values the live state holds (docs/specs/034-text-documents/live-editing-and-storage.md "The layout"): what is an
// object to look into, and whether two are the same, compared where they stand. Kept parts and pictures run to
// megabytes, and spelt out as text they are ten times that.

/** Whether a value is an object of keys and values: bytes, a Map, a date and a Yjs type are values of their own. */
export const isObject = (value: unknown): value is Record<string, unknown> => {
  if (typeof value !== 'object' || value === null) return false;
  const prototype: unknown = Object.getPrototypeOf(value);
  // Another realm's plain object (a worker's, a test page's) has that realm's prototype, itself without one.
  return prototype === null || Object.getPrototypeOf(prototype) === null;
};

const sameBytes = (a: Uint8Array, b: Uint8Array): boolean =>
  a === b || (a.length === b.length && a.every((byte, i) => byte === b[i]));

/** Whether two values are the same: bytes by their bytes, objects whatever the order of their keys. */
export function sameValue(a: unknown, b: unknown): boolean {
  if (Object.is(a, b)) return true;
  if (a instanceof Uint8Array && b instanceof Uint8Array) return sameBytes(a, b);
  if (Array.isArray(a) && Array.isArray(b))
    return a.length === b.length && a.every((item, i) => sameValue(item, b[i]));
  if (!isObject(a) || !isObject(b)) return a === b;
  // A key without a value reads as none, as in the JSON a file and a message carry.
  const keys = (o: Record<string, unknown>) => Object.keys(o).filter((k) => o[k] !== undefined);
  const named = keys(a);
  return named.length === keys(b).length && named.every((key) => sameValue(a[key], b[key]));
}
