// What leads to a page whose content is scaled, and what its structure says of it (docs/specs/035-pdf-documents/
// organising-pages.md "Scaling a page's content"): every destination in the file that names a spot on the page, wherever
// it stands (a bookmark's, a link's, a named place, the open action), led to where the spot now is; and the boxes and
// lengths the structure's layout attributes give of what lies on it.
import {
  PdfArray,
  PdfDict,
  PdfName,
  PdfNumber,
  PdfRef,
  type PDF,
  type PdfObject,
} from '@libpdf/core';
import { PDF_MAX_TREE_DEPTH } from '../limits';
import { PageScale } from '../page-scale';
import { arrayOf, numbersOf, scaleBox } from './scale-annotations';

/** How the pages are scaled, by their object number. */
export type PageScales = ReadonlyMap<number, PageScale>;

const resolved = (pdf: PDF, value: PdfObject | undefined): PdfObject | undefined =>
  value instanceof PdfRef ? (pdf.getObject(value) ?? undefined) : value;

/** What each number after a destination's kind is: across the page, or up it (ISO 32000-1, 12.3.2.2). */
const SPOTS: Readonly<Record<string, readonly ('x' | 'y')[]>> = {
  XYZ: ['x', 'y'],
  FitH: ['y'],
  FitV: ['x'],
  FitR: ['x', 'y', 'x', 'y'],
  FitBH: ['y'],
  FitBV: ['x'],
};

/** A destination that names a spot on a page scaled, led to where the spot now is; false for any other array. */
function leadTo(pdf: PDF, list: PdfArray, scales: PageScales): boolean {
  const page = list.at(0);
  const to = page instanceof PdfRef ? scales.get(page.objectNumber) : undefined;
  const kind = to ? resolved(pdf, list.at(1)) : undefined;
  const spots = kind instanceof PdfName ? SPOTS[kind.value] : undefined;
  if (!to || !spots) return false;
  spots.forEach((axis, at) => {
    const value = resolved(pdf, list.at(at + 2));
    // A place left out keeps where the reader stands: it stays left out.
    if (value instanceof PdfNumber)
      list.set(at + 2, PdfNumber.of(+(to.scale * value.value + to[axis]).toFixed(4)));
  });
  return true;
}

/** Leads every destination in the file to a spot on a page scaled to where the spot now is; answers how many. */
export function scaleDestinations(pdf: PDF, scales: PageScales): number {
  const seen = new Set<PdfObject>();
  // Walked without recursion: a list of bookmarks is as long as it is, each naming the next.
  const waiting: (PdfObject | undefined)[] = [pdf.getCatalog(), pdf.context.info.trailer];
  let count = 0;
  while (waiting.length > 0) {
    const value = resolved(pdf, waiting.pop());
    if (!value || seen.has(value)) continue;
    if (value instanceof PdfArray) {
      seen.add(value);
      if (leadTo(pdf, value, scales)) count += 1;
      else for (const each of value) waiting.push(each);
    } else if (value instanceof PdfDict) {
      seen.add(value);
      for (const [, each] of value) waiting.push(each);
    }
  }
  return count;
}

/** The layout attributes that are lengths of the page (ISO 32000-1, 14.8.5.4). */
const LAYOUT_LENGTHS = [
  'Width',
  'Height',
  'SpaceBefore',
  'SpaceAfter',
  'StartIndent',
  'EndIndent',
  'TextIndent',
  'LineHeight',
  'BaselineShift',
  'BorderThickness',
  'Padding',
  'ColumnGap',
  'ColumnWidths',
] as const;

/** Layout attributes standing where the page's scale puts what they describe; null for another owner's. */
function layoutTo(pdf: PDF, value: PdfObject | undefined, to: PageScale): PdfDict | null {
  const attributes = resolved(pdf, value);
  if (!(attributes instanceof PdfDict) || attributes.getName('O')?.value !== 'Layout') return null;
  const own = attributes.clone();
  scaleBox(pdf, own, 'BBox', to);
  for (const key of LAYOUT_LENGTHS) {
    const length = resolved(pdf, own.get(key));
    if (length instanceof PdfNumber) own.set(key, arrayOf([length.value * to.scale]).at(0)!);
    const lengths = numbersOf(pdf, length);
    if (lengths) own.set(key, arrayOf(lengths.map((each) => each * to.scale)));
  }
  return own;
}

/** Scales the layout attributes of every structure element that lies on a page scaled; answers how many. */
export function scaleStructure(pdf: PDF, scales: PageScales): number {
  const seen = new Set<PdfDict>();
  let count = 0;
  const pageOf = (dict: PdfDict): number | null => {
    const page = dict.get('Pg');
    return page instanceof PdfRef ? page.objectNumber : null;
  };
  const attribute = (element: PdfDict, to: PageScale): void => {
    const held = resolved(pdf, element.get('A'));
    // One owner's attributes, or a list of them, each with its revision after it.
    const list = held instanceof PdfArray ? held.toArray() : [element.get('A')];
    const scaled = list.map((each) => layoutTo(pdf, each, to));
    if (!scaled.some((each) => each !== null)) return;
    const own = list.map((each, at) => scaled[at] ?? each!);
    element.set('A', held instanceof PdfArray ? new PdfArray(own) : own[0]!);
    count += 1;
  };
  /** Walks what `value` holds; answers the page it lies on: its own, else the first its kids name. */
  const walk = (
    value: PdfObject | undefined,
    above: number | null,
    depth: number,
  ): number | null => {
    const read = resolved(pdf, value);
    if (read instanceof PdfArray) {
      let first: number | null = null;
      for (const kid of read) first = walk(kid, above, depth) ?? first;
      return first;
    }
    if (!(read instanceof PdfDict) || seen.has(read) || depth >= PDF_MAX_TREE_DEPTH) return null;
    seen.add(read);
    const own = pageOf(read);
    const kids = walk(read.get('K'), own ?? above, depth + 1);
    const page = own ?? kids;
    const to = scales.get(page ?? above ?? -1);
    if (to) attribute(read, to);
    return page;
  };
  walk(pdf.getCatalog().get('StructTreeRoot'), null, 0);
  return count;
}
