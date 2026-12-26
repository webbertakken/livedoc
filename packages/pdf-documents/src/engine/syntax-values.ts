// Values of PDF syntax set side by side (docs/specs/035-pdf-documents/signing.md "The signed file is checked by the
// room", "What came after a signature is said whole"): the writer's objects as LiveDoc's own reader reads one, and
// whether two values are the same. Pure.
import { type PdfObject } from '@libpdf/core';
import { Refused, type SyntaxDict, type SyntaxValue } from './pdf-syntax-read';

const NESTING_MOST = 32;

/** One of the writer's values as LiveDoc's reader reads one; a stream as its dictionary. Refused past the nesting. */
export function syntaxOf(object: PdfObject, depth = 0): SyntaxValue {
  if (depth > NESTING_MOST) throw new Refused('depth');
  switch (object.type) {
    case 'number':
    case 'bool':
    case 'name':
      return { kind: object.type, value: object.value } as SyntaxValue;
    case 'null':
      return { kind: 'null' };
    case 'string':
      return { kind: 'string', bytes: object.bytes };
    case 'ref':
      return { kind: 'ref', object: object.objectNumber, generation: object.generation };
    case 'array':
      return { kind: 'array', items: object.toArray().map((item) => syntaxOf(item, depth + 1)) };
    case 'dict':
    case 'stream':
      return {
        kind: 'dict',
        entries: new Map(
          [...object].map(([key, value]) => [key.value, syntaxOf(value, depth + 1)]),
        ),
      };
  }
  // The writer's dictionaries say `dict` or `stream` only at run time; nothing else is a value.
  throw new Refused('syntax');
}

/** A number as a writer writes it: five decimals at most. */
const written = (value: number) => (Number.isInteger(value) ? String(value) : value.toFixed(5));

export const sameBytes = (a: Uint8Array, b: Uint8Array): boolean =>
  a.length === b.length && a.every((byte, at) => byte === b[at]);

/** Whether two values are the same; a reference is the object it names, never what stands there. */
export function sameValue(a: SyntaxValue | undefined, b: SyntaxValue | undefined): boolean {
  if (a === undefined || b === undefined) return a === b;
  if (a.kind !== b.kind) return false;
  switch (a.kind) {
    case 'number':
      return written(a.value) === written((b as typeof a).value);
    case 'bool':
    case 'name':
      return a.value === (b as typeof a).value;
    case 'null':
      return true;
    case 'string':
      return sameBytes(a.bytes, (b as typeof a).bytes);
    case 'ref':
      return a.object === (b as typeof a).object && a.generation === (b as typeof a).generation;
    case 'array': {
      const other = (b as typeof a).items;
      return (
        a.items.length === other.length && a.items.every((item, at) => sameValue(item, other[at]))
      );
    }
    case 'dict': {
      const other = (b as typeof a).entries;
      return (
        a.entries.size === other.size &&
        [...a.entries].every(([key, value]) => sameValue(value, other.get(key)))
      );
    }
  }
}

export const dictOf = (value: SyntaxValue | undefined): SyntaxDict | null =>
  value?.kind === 'dict' ? value : null;
export const nameIs = (value: SyntaxValue | undefined, name: string): boolean =>
  value?.kind === 'name' && value.value === name;
export const refOf = (value: SyntaxValue | undefined) => (value?.kind === 'ref' ? value : null);

/** The keys whose values differ between two dictionaries, one holding none counting as a difference. */
export const keysChanged = (old: SyntaxDict, now: SyntaxDict): string[] =>
  [...new Set([...old.entries.keys(), ...now.entries.keys()])].filter(
    (key) => !sameValue(old.entries.get(key), now.entries.get(key)),
  );
