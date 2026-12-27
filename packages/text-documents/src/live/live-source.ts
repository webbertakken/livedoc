// What a file brought around the model, in the live state's `source` map
// (docs/specs/034-text-documents/live-editing-and-storage.md "The layout"): its values as JSON under `json`, with each
// byte array standing in as `{ $bytes: n }` and kept under `bytes:n` as bytes, and each Map as `{ $map: entries }`.
// Written once when a file is opened; replaced only by a conversion.
import * as Y from 'yjs';
import type { OdfSource, OoxmlSource } from '../model/text-document';
import { sameValue } from './live-values';

export type Source = OdfSource | OoxmlSource;

const JSON_KEY = 'json';
const bytesKey = (n: number) => `bytes:${n}`;

type Json = { readonly $bytes?: unknown; readonly name?: unknown; readonly data?: unknown };

/** The number each part's bytes are kept under, by the part's name. */
function numbersIn(map: Y.Map<unknown>): Map<string, number> {
  const numbers = new Map<string, number>();
  const json = map.get(JSON_KEY);
  if (typeof json !== 'string') return numbers;
  JSON.parse(json, (_key, value: Json | null) => {
    const n = (value?.data as Json | undefined)?.$bytes;
    if (typeof value?.name === 'string' && typeof n === 'number') numbers.set(value.name, n);
    return value;
  });
  return numbers;
}

/** The map's values for a source, by key; a part `held` has already stays under its number there. */
export function sourceValues(source: Source, held?: Y.Map<unknown>): Map<string, unknown> {
  const numbers = held ? numbersIn(held) : new Map<string, number>();
  const bytes = new Map<string, unknown>();
  let next = Math.max(-1, ...numbers.values()) + 1;
  const json = JSON.stringify(source, function (this: Json, _key, value: unknown) {
    if (value instanceof Uint8Array) {
      const n = (typeof this.name === 'string' ? numbers.get(this.name) : undefined) ?? next++;
      bytes.set(bytesKey(n), value);
      return { $bytes: n };
    }
    if (value instanceof Map) return { $map: [...value] };
    return value;
  });
  return new Map([[JSON_KEY, json], ...bytes]);
}

export function writeSource(map: Y.Map<unknown>, source: Source | undefined): void {
  map.clear();
  if (source) for (const [key, value] of sourceValues(source)) map.set(key, value);
}

/** Makes the map hold this source by the least change: a part that is there already is not written again. */
export function syncSource(map: Y.Map<unknown>, source: Source | undefined): void {
  const want = source ? sourceValues(source, map) : new Map<string, unknown>();
  for (const [key, value] of want) if (!sameValue(value, map.get(key))) map.set(key, value);
  for (const key of [...map.keys()]) if (!want.has(key)) map.delete(key);
}

export function readSource(map: Y.Map<unknown>): Source | undefined {
  const json = map.get(JSON_KEY);
  if (typeof json !== 'string') return undefined;
  return JSON.parse(json, (_key, value: unknown) => {
    if (value && typeof value === 'object' && !Array.isArray(value)) {
      const v = value as { $bytes?: unknown; $map?: unknown };
      if (typeof v.$bytes === 'number') {
        const b = map.get(bytesKey(v.$bytes));
        return b instanceof Uint8Array ? b : new Uint8Array();
      }
      if (Array.isArray(v.$map)) return new Map(v.$map as [unknown, unknown][]);
    }
    return value;
  }) as Source;
}
