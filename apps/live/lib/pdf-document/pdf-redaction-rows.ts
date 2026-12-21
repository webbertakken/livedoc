// The Redactions list's rows (docs/specs/035-pdf-documents/redaction-and-protection.md "A redaction mark"): each
// redaction mark on a page of this PDF, in page order and down each page, then across; its page's number from 1 and
// the text it will remove, quoted. Pure.
import { Mark, type PageInfo, type RedactionMark } from '@livedoc/pdf-documents';
import { quoted } from './pdf-comment-rows';

export type RedactionRow = {
  readonly id: string;
  /** Its page's number, from 1. */
  readonly page: number;
  /** Its page's index, from 0. */
  readonly index: number;
  /** The text it will remove, quoted; empty where it removes none. */
  readonly text: string;
};

/** What a row says: "Page 3", then the text it will remove in quotes, or "An area" where it removes none. */
export const redactionRowLabel = (row: RedactionRow): string =>
  `Page ${row.page}: ${row.text ? `‘${row.text}’` : 'An area'}`;

/** The redaction marks among `marks` on the pages shown, in page order, then from each page's top down, then left. */
export function redactionRows(
  marks: ReadonlyMap<string, Mark>,
  pages: readonly PageInfo[],
): RedactionRow[] {
  const indexOf = new Map(pages.map((page, index) => [page.name, index]));
  const placed: { row: RedactionRow; top: number; left: number }[] = [];
  for (const mark of marks.values()) {
    if (mark.kind !== 'redaction') continue;
    const index = indexOf.get(mark.page);
    if (index === undefined) continue;
    const [left, , , top] = Mark.bounds(mark);
    placed.push({ row: rowOf(mark, index), top, left });
  }
  return placed
    .sort((a, b) => a.row.index - b.row.index || b.top - a.top || a.left - b.left)
    .map(({ row }) => row);
}

const rowOf = (mark: RedactionMark, index: number): RedactionRow => ({
  id: mark.id,
  page: index + 1,
  index,
  text: quoted(mark.text),
});
