// A file's page labels as the writer reads and writes them (docs/specs/035-pdf-documents/organising-pages.md "Page
// labels", "In the file"): the catalogue's `PageLabels` number tree, each range at the place of its first page. Read as
// the reader reads it: a range of a style the format does not name writes no number, a value that is no range calls
// its pages by their numbers, and a start is read as the whole number it is. Written anew, flat, or taken away where
// none is left.
import {
  PdfArray,
  PdfDict,
  PdfName,
  PdfNumber,
  PdfRef,
  PdfString,
  type PDF,
  type PdfObject,
} from '@libpdf/core';
import { PDF_MAX_TREE_DEPTH, PDF_NAME_MAX_CHARS } from '../limits';
import {
  PageLabels,
  type PageLabelEntry,
  type PageLabelPlace,
  type PageLabelRange,
  type PageLabelStyle,
} from '../page-labels';
import { PageName } from '../page-name';

/** The format's style names (ISO 32000-2, 12.4.2), and LiveDoc's for each. */
const STYLE_OF: Readonly<Record<string, PageLabelStyle>> = {
  D: '1',
  r: 'i',
  R: 'I',
  a: 'a',
  A: 'A',
};
const NAME_OF: Readonly<Record<PageLabelStyle, string | null>> = {
  '1': 'D',
  i: 'r',
  I: 'R',
  a: 'a',
  A: 'A',
  none: null,
};

const direct = (pdf: PDF, value: PdfObject | undefined): PdfObject | undefined =>
  value instanceof PdfRef ? (pdf.getObject(value) ?? undefined) : value;

function rangeOf(pdf: PDF, value: PdfObject | undefined, at: number): PageLabelRange {
  const dict = direct(pdf, value);
  // The reader calls the pages of a value that is no range by their numbers.
  if (!(dict instanceof PdfDict)) return { style: '1', prefix: '', start: at + 1 };
  const resolve = (ref: PdfRef) => pdf.getObject(ref);
  const style = dict.getName('S', resolve)?.value;
  const prefix = dict.getString('P', resolve)?.asString() ?? '';
  const start = dict.getNumber('St', resolve)?.value ?? 1;
  return {
    style: (style !== undefined ? STYLE_OF[style] : undefined) ?? 'none',
    prefix: prefix.slice(0, PDF_NAME_MAX_CHARS),
    start: Number.isFinite(start) ? Math.trunc(start) : 1,
  };
}

/**
 * The file's page label ranges, by the place of each first page, from 0, in order; those at a place the file has no
 * page at left out. The tree is walked no deeper than the depth limit and never through a node twice; where two name
 * one place, the first stands.
 */
export function readPageLabels(pdf: PDF, pages: number): PageLabelPlace[] {
  const resolve = (ref: PdfRef) => pdf.getObject(ref);
  const found = new Map<number, PageLabelRange>();
  const walked = new Set<PdfDict>();
  const walk = (node: PdfObject | undefined, depth: number): void => {
    const dict = direct(pdf, node);
    if (!(dict instanceof PdfDict) || walked.has(dict) || depth >= PDF_MAX_TREE_DEPTH) return;
    walked.add(dict);
    const nums = dict.getArray('Nums', resolve)?.toArray() ?? [];
    for (let at = 0; at + 1 < nums.length && found.size < pages; at += 2) {
      const key = direct(pdf, nums[at]);
      if (!(key instanceof PdfNumber)) continue;
      const place = key.value;
      if (!Number.isInteger(place) || place < 0 || place >= pages || found.has(place)) continue;
      found.set(place, rangeOf(pdf, nums[at + 1], place));
    }
    for (const kid of dict.getArray('Kids', resolve)?.toArray() ?? []) walk(kid, depth + 1);
  };
  walk(pdf.getCatalog().get('PageLabels'), 0);
  return [...found].sort(([a], [b]) => a - b).map(([at, range]) => ({ at, range }));
}

/** The file's page labels written anew as `places`, one flat tree; taken away where there are none. */
export function writePageLabels(pdf: PDF, places: readonly PageLabelPlace[]): void {
  const catalog = pdf.getCatalog();
  if (places.length === 0) {
    catalog.delete('PageLabels');
    return;
  }
  const nums = places.flatMap(({ at, range }) => {
    const style = NAME_OF[range.style];
    return [
      PdfNumber.of(at),
      PdfDict.of({
        ...(style ? { S: PdfName.of(style) } : {}),
        ...(range.prefix ? { P: PdfString.fromString(range.prefix) } : {}),
        ...(range.start !== 1 ? { St: PdfNumber.of(range.start) } : {}),
      }),
    ];
  });
  catalog.set('PageLabels', pdf.register(PdfDict.of({ Nums: PdfArray.of(...nums) })));
}

/**
 * The ranges a bake writes for the pages in `order` (organising-pages.md "In the file"), `own` the writer's pages by
 * name in their places now, the stored file's first: anew where a range was set here, or the pages were moved,
 * inserted or deleted in a file with page labels; null where the file's own stand. Read before any page moves.
 */
export function pageLabelsFor(
  pdf: PDF,
  own: readonly PageName[],
  order: readonly PageName[],
  labels: ReadonlyMap<PageName, PageLabelEntry>,
): PageLabelPlace[] | null {
  const file = readPageLabels(pdf, own.length);
  const arranged =
    order.length !== own.length ||
    order.some((name, at) => name !== own[at]) ||
    own.some((name) => PageName.objectNumber(name) === null);
  if (labels.size === 0 && (file.length === 0 || !arranged)) return null;
  return PageLabels.written(order, PageLabels.starts(PageLabels.fileStarts(own, file), labels));
}
