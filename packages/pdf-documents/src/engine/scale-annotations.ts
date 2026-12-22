// The marks, fields and links of a page whose content is scaled (docs/specs/035-pdf-documents/organising-pages.md
// "Scaling a page's content"): each one's place, points, line and words scaled with the page, so what it is drawn from
// says the same as what is drawn; its drawing follows its `Rect` by the format's own rule. A comment's note, and what
// the file says does not zoom, keeps its size, its top left corner moved with the page. Values are set anew on the
// annotation, never changed in an object others may share.
import {
  PdfArray,
  PdfDict,
  PdfNumber,
  PdfRef,
  PdfStream,
  PdfString,
  type PDF,
  type PdfObject,
} from '@libpdf/core';
import { PageScale } from '../page-scale';
import { inherited } from './inherited';
import { boxOf } from './page-box-file';

/** The flag of an annotation that keeps its size as the page is zoomed (ISO 32000-1, 12.5.3). */
const NO_ZOOM = 16;
/** Drawn by a reader at a size of its own: a comment's note and its pop-up window. */
const KEEPS_SIZE = new Set(['Text', 'Popup']);
/** The kinds a reader draws with a line one point wide where they say none (12.5.4). */
const LINED = new Set([
  'Link',
  'Square',
  'Circle',
  'Line',
  'Ink',
  'Polygon',
  'PolyLine',
  'FreeText',
]);
/** The entries that hold points, x and y in turn. */
const POINTS = ['QuadPoints', 'Vertices', 'L', 'CL'] as const;
/** The entries that hold lists of such points. */
const PATHS = ['InkList', 'Path'] as const;
/** The entries that hold lengths. */
const LENGTHS = ['RD', 'LL', 'LLE', 'LLO', 'CO'] as const;

/** A number as the file holds it: four places, under any reader's pixel. */
const rounded = (value: number): number => Math.round(value * 1e4) / 1e4;

const numberOf = (value: number): PdfNumber => PdfNumber.of(rounded(value));

const resolved = (pdf: PDF, value: PdfObject | undefined): PdfObject | undefined =>
  value instanceof PdfRef ? (pdf.getObject(value) ?? undefined) : value;

/** The numbers an array holds; null where it is no array of numbers alone. */
export function numbersOf(pdf: PDF, value: PdfObject | undefined): number[] | null {
  const list = resolved(pdf, value);
  if (!(list instanceof PdfArray)) return null;
  const numbers = list.toArray().map((each) => {
    const read = resolved(pdf, each);
    return read instanceof PdfNumber ? read.value : Number.NaN;
  });
  return numbers.every(Number.isFinite) ? numbers : null;
}

export const arrayOf = (numbers: readonly number[]): PdfArray =>
  new PdfArray(numbers.map(numberOf));

/** Points, x and y in turn, where the page's scale puts them. */
const pointsTo = (to: PageScale, points: readonly number[]): number[] =>
  points.map((value, at) => to.scale * value + (at % 2 === 0 ? to.x : to.y));

/** Sets `key` of `dict`, where it holds a box, to the box where the page's scale puts it. */
export function scaleBox(pdf: PDF, dict: PdfDict, key: string, to: PageScale): void {
  const box = boxOf(pdf, dict.get(key));
  if (box) dict.set(key, arrayOf(PageScale.boxTo(to, box)));
}

/** A length under `key`, a number or an array of them, scaled. */
function scaleLength(pdf: PDF, dict: PdfDict, key: string, scale: number): void {
  const value = resolved(pdf, dict.get(key));
  if (value instanceof PdfNumber) dict.set(key, numberOf(value.value * scale));
  const numbers = numbersOf(pdf, value);
  if (numbers) dict.set(key, arrayOf(numbers.map((each) => each * scale)));
}

/** The size a default appearance sets words in, scaled; one of 0 sizes itself. */
const appearanceTo = (words: string, scale: number): string =>
  words.replace(
    /(-?\d*\.?\d+)(\s+Tf\b)/g,
    (_, size: string, rest: string) => `${rounded(Number(size) * scale)}${rest}`,
  );

/** Every length in points a style names, scaled. */
const styleTo = (style: string, scale: number): string =>
  style.replace(/(\d*\.?\d+)pt\b/g, (_, size: string) => `${rounded(Number(size) * scale)}pt`);

/** The styles of rich words, each scaled; the words themselves as they are. */
const richTo = (words: string, scale: number): string =>
  words.replace(
    /(\bstyle\s*=\s*)("[^"]*"|'[^']*')/g,
    (_, name: string, style: string) => name + styleTo(style, scale),
  );

/** The line an annotation is drawn with: its width, and its dashes, in `BS` or in the older `Border`. */
function scaleLine(pdf: PDF, dict: PdfDict, kind: string, scale: number): void {
  // PDFium reads a field's border in whole points, one of less than a point as none.
  const lineTo = (width: number): PdfNumber =>
    kind === 'Widget' && width > 0
      ? PdfNumber.of(Math.max(1, Math.round(width * scale)))
      : numberOf(width * scale);
  const style = resolved(pdf, dict.get('BS'));
  const border = resolved(pdf, dict.get('Border'));
  if (style instanceof PdfDict) {
    const own = style.clone();
    const width = resolved(pdf, own.get('W'));
    own.set('W', lineTo(width instanceof PdfNumber ? width.value : 1));
    scaleLength(pdf, own, 'D', scale);
    dict.set('BS', own);
  }
  if (border instanceof PdfArray) {
    // Two corner radii and a width, then the dashes as an array of their own.
    const parts = border.toArray().map((each, at) => {
      const part = resolved(pdf, each);
      if (part instanceof PdfNumber)
        return at === 2 ? lineTo(part.value) : numberOf(part.value * scale);
      const dashes = numbersOf(pdf, part);
      return dashes ? arrayOf(dashes.map((dash) => dash * scale)) : each;
    });
    dict.set('Border', new PdfArray(parts));
  } else if (!(style instanceof PdfDict) && LINED.has(kind))
    dict.set('BS', PdfDict.of({ W: numberOf(scale) }));
}

/** The size its words are set in, wherever the annotation says one, or for a field, wherever its form does. */
function scaleWords(pdf: PDF, dict: PdfDict, kind: string, scale: number): void {
  const form = resolved(pdf, pdf.getCatalog().get('AcroForm'));
  const named =
    kind === 'Widget'
      ? (inherited(pdf, dict, 'DA') ?? (form instanceof PdfDict ? form.get('DA') : undefined))
      : dict.get('DA');
  const appearance = resolved(pdf, named);
  if (appearance instanceof PdfString) {
    const words = appearance.asString();
    const scaled = appearanceTo(words, scale);
    if (scaled !== words) dict.set('DA', PdfString.fromString(scaled));
  }
  const style = resolved(pdf, dict.get('DS'));
  if (style instanceof PdfString)
    dict.set('DS', PdfString.fromString(styleTo(style.asString(), scale)));
  const rich = resolved(pdf, dict.get('RC'));
  if (rich instanceof PdfString)
    dict.set('RC', PdfString.fromString(richTo(rich.asString(), scale)));
  else if (rich instanceof PdfStream) {
    const words = new TextDecoder().decode(rich.getDecodedData());
    dict.set(
      'RC',
      pdf.register(new PdfStream(undefined, new TextEncoder().encode(richTo(words, scale)))),
    );
  }
}

/**
 * A measure of a page scaled, so that what is measured on it reads as before: the first conversion of `X` and of `Y`,
 * from the page's units, made by as much larger as the page is smaller (ISO 32000-1, 12.9). Any other kind is as it is.
 */
export function measureTo(pdf: PDF, value: PdfObject | undefined, scale: number): PdfDict | null {
  const measure = resolved(pdf, value);
  if (!(measure instanceof PdfDict)) return null;
  const kind = measure.getName('Subtype')?.value;
  if (kind !== undefined && kind !== 'RL') return null;
  const own = measure.clone();
  for (const key of ['X', 'Y'] as const) {
    const formats = resolved(pdf, measure.get(key));
    const first = formats instanceof PdfArray ? resolved(pdf, formats.at(0)) : undefined;
    if (!(formats instanceof PdfArray) || !(first instanceof PdfDict)) continue;
    const factor = resolved(pdf, first.get('C'));
    if (!(factor instanceof PdfNumber)) continue;
    const format = first.clone();
    format.set('C', PdfNumber.of(factor.value / scale));
    own.set(key, new PdfArray([format, ...formats.toArray().slice(1)]));
  }
  return own;
}

/** One annotation scaled with its page. */
function scaleAnnotation(pdf: PDF, dict: PdfDict, to: PageScale): void {
  const kind = dict.getName('Subtype')?.value ?? '';
  const rect = boxOf(pdf, dict.get('Rect'));
  const flags = resolved(pdf, dict.get('F'));
  if (
    rect &&
    (KEEPS_SIZE.has(kind) || (flags instanceof PdfNumber && (flags.value & NO_ZOOM) !== 0))
  ) {
    const [left, top] = PageScale.point(to, [rect[0], rect[3]]);
    dict.set('Rect', arrayOf([left, top - (rect[3] - rect[1]), left + (rect[2] - rect[0]), top]));
    return;
  }
  scaleBox(pdf, dict, 'Rect', to);
  for (const key of POINTS) {
    const points = numbersOf(pdf, dict.get(key));
    if (points) dict.set(key, arrayOf(pointsTo(to, points)));
  }
  for (const key of PATHS) {
    const paths = resolved(pdf, dict.get(key));
    if (!(paths instanceof PdfArray)) continue;
    const moved = paths.toArray().map((path) => {
      const points = numbersOf(pdf, path);
      return points ? arrayOf(pointsTo(to, points)) : path;
    });
    dict.set(key, new PdfArray(moved));
  }
  for (const key of LENGTHS) scaleLength(pdf, dict, key, to.scale);
  scaleLine(pdf, dict, kind, to.scale);
  scaleWords(pdf, dict, kind, to.scale);
  const measure = measureTo(pdf, dict.get('Measure'), to.scale);
  if (measure) dict.set('Measure', measure);
}

/** Scales every annotation of a page not in `done`, which holds those scaled; answers how many. */
export function scaleAnnotations(
  pdf: PDF,
  page: PdfDict,
  to: PageScale,
  done: Set<PdfObject>,
): number {
  const list = resolved(pdf, page.get('Annots'));
  let count = 0;
  for (const entry of list instanceof PdfArray ? list.toArray() : []) {
    const dict = resolved(pdf, entry);
    if (!(dict instanceof PdfDict) || done.has(dict)) continue;
    done.add(dict);
    scaleAnnotation(pdf, dict, to);
    count += 1;
  }
  return count;
}
