// What leaves a file is named by nothing in it: the writer writes what the file still leads to, words and all
// (docs/specs/035-pdf-documents/files-print-and-sync.md "Taken out of the file"). Shared by the pages deleted from a
// file and the annotations taken out of one.
import { PdfArray, PdfDict, PdfNull, type PDF, type PdfObject } from '@libpdf/core';
import { resolved } from './page-content';

/** The lists of a name tree and a number tree (ISO 32000-2, 7.9.6 and 7.9.7): each name before its value. */
const PAIRS: ReadonlySet<string> = new Set(['Names', 'Nums']);

/** How a list is read: item by item; a name before each value; or by the place an item has in it. */
type ListRead = 'items' | 'pairs' | 'places';

/** Whether a dictionary is the action that shows and hides what its `T` names (ISO 32000-2, 12.6.4.11). */
const isHide = (dict: PdfDict): boolean => dict.getName('S')?.value === 'Hide';

function forgetInList(list: PdfArray, as: ListRead, isGone: (value: PdfObject) => boolean): number {
  let forgotten = 0;
  for (let at = list.length - 1; at >= 0; at -= 1) {
    if (!isGone(list.at(at)!)) continue;
    forgotten += 1;
    if (as === 'places') list.set(at, PdfNull.instance);
    else list.remove(at);
    if (as !== 'pairs' || at % 2 === 0) continue;
    at -= 1;
    list.remove(at);
  }
  return forgotten;
}

function forgetInDictionary(dict: PdfDict, isGone: (value: PdfObject) => boolean): number {
  let forgotten = 0;
  for (const [key, value] of [...dict]) {
    if (!isGone(value)) continue;
    forgotten += 1;
    // The action stays, and what follows it: it shows and hides nothing.
    if (key.value === 'T' && isHide(dict)) dict.set(key, new PdfArray([]));
    else dict.delete(key);
  }
  return forgotten;
}

/** Takes every way to what `isGone` tells out of all `pdf` leads to; answers how many there were. */
export function forgetObjects(pdf: PDF, isGone: (value: PdfObject) => boolean): number {
  const seen = new Set<PdfObject>();
  const waiting: { readonly value: PdfObject; readonly as: ListRead }[] = [
    { value: pdf.context.info.trailer, as: 'items' },
    { value: pdf.getCatalog(), as: 'items' },
  ];
  let forgotten = 0;
  while (waiting.length > 0) {
    const { value, as } = waiting.pop()!;
    const read = resolved(pdf, value);
    if (!read || seen.has(read)) continue;
    seen.add(read);
    if (read instanceof PdfArray) {
      forgotten += forgetInList(read, as, isGone);
      // A number tree's list is of places: the tags of a page, by the numbers its content is marked with.
      for (const item of read)
        waiting.push({ value: item, as: as === 'pairs' ? 'places' : 'items' });
    } else if (read instanceof PdfDict) {
      forgotten += forgetInDictionary(read, isGone);
      for (const [key, item] of read)
        waiting.push({ value: item, as: PAIRS.has(key.value) ? 'pairs' : 'items' });
    }
  }
  return forgotten;
}
