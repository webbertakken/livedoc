// Left-out functions (docs/specs/029-sheets/formulas.md "Left-out functions", D578): the functions LiveDoc never runs
// (Google's own services and assistant, C3; OpenFormula's DDE, no live source), and a formula's cached value: the
// value a file last showed for a formula calling one, stored with the formula and shown in place of working it out.
import type { CachedValue } from '../sheet';
import type { FileValue } from '../files/workbook-file';
import { callsOf, type Node } from './ast';
import { ERROR_CODES, err, type ErrorCode, type Scalar } from './values';

export const LEFT_OUT_FUNCTIONS: ReadonlySet<string> = new Set([
  'AI',
  'DDE',
  'DETECTLANGUAGE',
  'GOOGLEFINANCE',
  'GOOGLETRANSLATE',
]);

/** Why a left-out function's cell without a cached value is #NAME?. */
export const leftOutWhy = (name: string): string => `${name} isn’t available in LiveDoc.`;

/** The left-out functions a formula calls, each once, in name order. */
export function leftOutCalls(ast: Node): string[] {
  return [...callsOf(ast)].filter((name) => LEFT_OUT_FUNCTIONS.has(name)).sort();
}

const isObject = (v: unknown): v is Record<string, unknown> =>
  typeof v === 'object' && v !== null && !Array.isArray(v);

/** A cached value from the wire or the room, or null when it is not one (its length is the cell's limit's to check). */
export function readCachedValue(raw: unknown): CachedValue | null {
  if (!isObject(raw) || Object.keys(raw).length !== 1) return null;
  if ('n' in raw) return typeof raw.n === 'number' && Number.isFinite(raw.n) ? { n: raw.n } : null;
  if ('s' in raw) return typeof raw.s === 'string' ? { s: raw.s } : null;
  if ('b' in raw) return typeof raw.b === 'boolean' ? { b: raw.b } : null;
  if ('e' in raw)
    return (ERROR_CODES as readonly unknown[]).includes(raw.e) ? { e: raw.e as ErrorCode } : null;
  return null;
}

/** A file's value as a formula's cached value. */
export function cachedValueOf(value: FileValue): CachedValue {
  switch (value.k) {
    case 'n':
      return { n: value.v };
    case 's':
      return { s: value.v };
    case 'b':
      return { b: value.v };
    case 'e':
      return { e: value.v };
  }
}

/** What a cell with a cached value shows. */
export function cachedScalar(c: CachedValue): Scalar {
  if ('n' in c) return c.n;
  if ('s' in c) return c.s;
  if ('b' in c) return c.b;
  return err(c.e);
}
