// Pages kept from a PDF as a new PDF of those pages alone (docs/specs/035-pdf-documents/organising-pages.md "Deleting,
// extracting and replacing": an extracted document; "Splitting"): the other pages leave as a delete takes them, with
// what only they reach, so the fields, marks, links and structure of the pages kept stay theirs; a bookmark to a page
// gone is left out, unless one under it stays. The bytes handed in are never touched.
import { removePages } from './remove-pages';
import { openWriter } from './writer';

/** The new PDF, and how many pages the file it was kept from had. */
export type PagesKept = { readonly bytes: Uint8Array<ArrayBuffer>; readonly of: number };

/**
 * The pages at `indexes` as a new PDF, in the file's own order, everything else of the file as a delete of the other
 * pages leaves it; null where the file cannot be read or a page is not there.
 */
export async function keepPages(
  bytes: Uint8Array,
  indexes: readonly number[],
  password: string | null,
): Promise<PagesKept | null> {
  if (indexes.length === 0) return null;
  const pdf = await openWriter(bytes, password);
  const of = pdf?.getPageCount() ?? 0;
  if (!pdf || indexes.some((index) => !Number.isInteger(index) || index < 0 || index >= of))
    return null;
  const kept = new Set(indexes);
  removePages(
    pdf,
    Array.from({ length: of }, (_, at) => at).filter((at) => !kept.has(at)),
    'left-out',
  );
  return { bytes: (await pdf.save()) as Uint8Array<ArrayBuffer>, of };
}
