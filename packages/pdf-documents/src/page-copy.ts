// How a duplicated page's marks and fields are named (docs/specs/035-pdf-documents/organising-pages.md "Moving and
// duplicating", "In the file"): a mark of the page copied is named for the copy and the mark's own name, so the file
// the engine shows and the file a bake writes name it alike whatever other pages they hold; a field copy takes the
// duplicate's number. Pure.
import type { PageName } from './page-name';
import type { PagePlace } from './page-order';

// FNV-1a over UTF-16 code units, 32 bits: short, the same in every runtime, and enough apart for the marks of a page.
const FNV_OFFSET = 0x811c9dc5;
const FNV_PRIME = 0x01000193;

const hashOf = (text: string): string => {
  let hash = FNV_OFFSET;
  for (let at = 0; at < text.length; at += 1) {
    hash ^= text.charCodeAt(at);
    hash = Math.imul(hash, FNV_PRIME) >>> 0;
  }
  return hash.toString(36);
};

/** The first number a duplicate's field copies take: "name#2". */
const FIRST_COPY = 2;

export const PageCopy = {
  /** The name of the copy on `page` of the mark named `source` on the page copied. */
  markName: (page: PageName, source: string): string => `${page}-${hashOf(source)}`,
  /** A field copy's partial name: the field's own, then the duplicate's number. */
  fieldName: (partial: string, copy: number): string => `${partial}#${copy}`,
  /** The number the next duplicate's field copies take: one past any copy's in the document. */
  nextCopy: (places: ReadonlyMap<PageName, PagePlace>): number =>
    [...places.values()].reduce((most, { copy }) => Math.max(most, copy ?? 0), FIRST_COPY - 1) + 1,
  /** Whether a number is one a copy's entry may hold. */
  isCopy: (value: unknown): value is number =>
    typeof value === 'number' && Number.isSafeInteger(value) && value >= FIRST_COPY,
} as const;
