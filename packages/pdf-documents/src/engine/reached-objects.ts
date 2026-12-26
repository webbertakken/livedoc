// Everything a file's objects lead to, each once.
import { PdfArray, PdfDict, PdfRef, type PDF, type PdfObject } from '@libpdf/core';
import { resolved } from './page-content';

/** Every value reached from `roots`, references followed, each once; `into`: whether to go on into one. */
export function* reachedFrom(
  pdf: PDF,
  root: PdfObject | undefined,
  into: (value: PdfObject, key: string | null) => boolean = () => true,
): Generator<PdfObject> {
  const seen = new Set<PdfObject>();
  const refs = new Set<string>();
  const waiting: PdfObject[] = root ? [root] : [];
  while (waiting.length > 0) {
    const entry = waiting.pop()!;
    if (entry instanceof PdfRef) {
      const key = `${entry.objectNumber}:${entry.generation}`;
      if (refs.has(key)) continue;
      refs.add(key);
    }
    const value = resolved(pdf, entry);
    if (!value || seen.has(value)) continue;
    seen.add(value);
    yield value;
    if (value instanceof PdfArray) {
      for (const each of value) if (into(each, null)) waiting.push(each);
    } else if (value instanceof PdfDict)
      for (const [key, each] of value) if (into(each, key.value)) waiting.push(each);
  }
}
