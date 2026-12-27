// What no page draws by itself, laid on pages of its own for the search to see it
// (docs/specs/035-pdf-documents/redaction-and-protection.md "What each row reads and removes"): the drawing of a
// pattern, of a soft mask and of a glyph, each as a form on a page as large as it, at the end of the file. The pages
// are the search's alone, and are gone again before anything is written.
import {
  PdfArray,
  PdfDict,
  PdfName,
  PdfNumber,
  PdfStream,
  type PDF,
  type PdfObject,
} from '@libpdf/core';
import type { Box } from '../mark';
import type { ContentHeld } from './file-walk';
import type { JudgedPage } from './hidden-page-objects';
import { resolved } from './page-content';
import type { Contents } from './page-leaves';

const LAID = 'Laid';
const DRAWN = new TextEncoder().encode(`/${LAID} Do`);
/** The longest side a drawing is laid at, in points; and where one may lie that says no size. */
const LAID_POINTS = 1_440;
const ANY_BOX: Box = [-7_200, -7_200, 7_200, 7_200];
/** What is looked at of a pattern or a mask; of a glyph, which may be a picture itself, only words it is drawn with. */
const LOOKED_AT: ReadonlySet<string> = new Set(['text', 'picture', 'form']);
const LOOKED_AT_IN_GLYPH: ReadonlySet<string> = new Set(['text', 'form']);

/** The numbers of a list; null where it is no list of `length` of them. */
function numbersOf(pdf: PDF, value: PdfObject | undefined, length: number): number[] | null {
  const list = resolved(pdf, value);
  if (!(list instanceof PdfArray) || list.length !== length) return null;
  const numbers = list.toArray().map((each) => {
    const number = resolved(pdf, each);
    return number instanceof PdfNumber ? number.value : NaN;
  });
  return numbers.every(Number.isFinite) ? numbers : null;
}

const listOf = (numbers: readonly number[]): PdfArray =>
  new PdfArray(numbers.map((number) => PdfNumber.of(number)));

/** A box as the file gives it, its sides in order; null where it gives none. */
function boxIn(pdf: PDF, value: PdfObject | undefined): Box | null {
  const sides = numbersOf(pdf, value, 4);
  if (!sides) return null;
  const [a, b, c, d] = sides as [number, number, number, number];
  return [Math.min(a, c), Math.min(b, d), Math.max(a, c), Math.max(b, d)];
}

/** How large a drawing is laid: as large as it is drawn, turned upright, and no larger than a page is looked at. */
function scaleOf(pdf: PDF, drawing: PdfDict, [l, b, r, t]: Box): number {
  const [x = 1, y = 0] = numbersOf(pdf, drawing.get('Matrix'), 6) ?? [];
  const drawn = Math.hypot(x, y) || 1;
  return Math.min(drawn, LAID_POINTS / Math.max(r - l, t - b, 1));
}

/** The pages laid for what patterns, masks and glyphs draw. */
export type Laid = {
  readonly pages: readonly JudgedPage[];
  /** Each drawing by the copy of it that was laid. */
  readonly copies: ReadonlyMap<PdfDict, PdfDict>;
  readonly takeOff: () => void;
};

/** Lays every drawing no page draws by itself on a page of its own, after the file's own pages. */
export function layContents(pdf: PDF, held: readonly ContentHeld[], contents: Contents): Laid {
  const pages: JudgedPage[] = [];
  const copies = new Map<PdfDict, PdfDict>();
  for (const { holder, resources, as, page } of held) {
    if (!(holder instanceof PdfStream)) continue;
    if (!as.has('pattern') && !as.has('mask') && !as.has('glyph')) continue;
    const read = contents.form(holder, resources ?? new PdfDict());
    const asked = as.has('glyph') ? LOOKED_AT_IN_GLYPH : LOOKED_AT;
    if (read && !read.drawn.some(({ kind }) => asked.has(kind))) continue;
    const box = boxIn(pdf, holder.get('BBox')) ?? ANY_BOX;
    const scale = scaleOf(pdf, holder, box);
    const copy = new PdfStream(holder, holder.data);
    copy.set('Subtype', PdfName.of('Form'));
    copy.set('BBox', listOf(box));
    copy.set('Matrix', listOf([scale, 0, 0, scale, 0, 0]));
    if (resources) copy.set('Resources', resources);
    copies.set(copy, holder);
    const laid = pdf.addPage().dict;
    laid.set('MediaBox', listOf(box.map((side) => side * scale)));
    laid.set('Resources', PdfDict.of({ XObject: PdfDict.of({ [LAID]: pdf.register(copy) }) }));
    laid.set('Contents', pdf.register(PdfStream.fromDict({}, DRAWN)));
    pages.push({ holder: laid, page, paper: false });
  }
  return {
    pages,
    copies,
    takeOff: () => {
      for (let gone = pages.length; gone > 0; gone -= 1) pdf.removePage(pdf.getPageCount() - 1);
    },
  };
}
