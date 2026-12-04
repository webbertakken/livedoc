// Print's Blank (docs/specs/035-pdf-documents/files-print-and-sync.md "Printing"): the live changes a blank print bakes,
// every field a person may fill emptied as an Editor's Clear all fields empties it, on a copy, so the document is
// never changed. With Document only, the copy holds nothing but those empty values, and the stored file's own values
// are emptied.
import type * as Y from 'yjs';
import { PdfChange, PdfLiveChanges, type PageField, type PdfEngine } from '@livedoc/pdf-documents';
import { valuesToClear } from './pdf-field-clear';
import { filledValues } from './pdf-field-fill';

/** The origin a blank print's copy is written with: no one's step, never sent. */
const BLANK_ORIGIN = 'pdf-print-blank';

/** Every page's fields, read from the engine. */
export async function fieldsOfPages(
  engine: Pick<PdfEngine, 'fields'>,
  count: number,
): Promise<(readonly PageField[])[]> {
  const pages: (readonly PageField[])[] = [];
  for (let index = 0; index < count; index += 1) pages.push(await engine.fields(index));
  return pages;
}

/** A copy of `doc` (none for Document only) with every fillable field of `pages` emptied. */
export function blankCopy(doc: Y.Doc | null, pages: readonly (readonly PageField[])[]): Y.Doc {
  const copy = PdfLiveChanges.load(doc ? [PdfLiveChanges.encode(doc)] : []);
  const at = Date.now();
  for (const { field, value } of valuesToClear(pages, filledValues(copy), { role: 'edit' }))
    PdfChange.apply(copy, PdfChange.fill({ field: field.name, value, by: '', at }), BLANK_ORIGIN);
  return copy;
}
