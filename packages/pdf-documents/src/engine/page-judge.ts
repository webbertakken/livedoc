// One page judged for what it draws and does not show (docs/specs/035-pdf-documents/redaction-and-protection.md "What
// each row reads and removes", "What shows"): each text and picture where it stands, down through the forms the page
// draws, by what it is and by whether the page changes without it (shown-by-drawing.ts); and of a text that shows in
// part, the letters that do not.
import { PdfStream, type PDF, type PdfObject } from '@libpdf/core';
import type { PageMatrix } from '../engine-contract';
import type { HiddenKind } from '../hidden-information';
import { PDF_HIDDEN_TEXT_POINTS } from '../limits';
import type { Box } from '../mark';
import type { Taken } from './drawn-operations';
import { glyphBoxes, glyphsShownBy } from './glyph-places';
import { LAYER_OFF_KEY } from './hidden-layers-file';
import { entriesOf } from './kept-resources';
import { clipBoxOf } from './object-crop';
import { compose, matrixOf } from './object-matrix';
import { resolved } from './page-content';
import { cutTo, type Leaf } from './page-leaves';
import type { ReaderFile } from './reader-file';
import { DrawnPage, NO_PAPER, PAPER, type Placed } from './shown-by-drawing';

/** The rows read from what pages draw. */
export type PageHiddenKind = Extract<
  HiddenKind,
  'hiddenLayers' | 'hiddenText' | 'recognisedText' | 'croppedContent' | 'overlapping'
>;

export const PAGE_HIDDEN_KINDS: readonly PageHiddenKind[] = [
  'hiddenLayers',
  'hiddenText',
  'recognisedText',
  'croppedContent',
  'overlapping',
];

// FPDF_TEXTRENDERMODE_INVISIBLE.
const TEXT_INVISIBLE = 3;
// FPDF_OBJECT_UNKNOWN: a mark's parameter that is not there.
const PARAM_NONE = 0;
const SCRATCH_BYTES = 24;
const SPACE = 0x20;
/** Text with anything to read: more than white space and codes that stand for no character. */
const READS = /[^\s\p{C}]/u;
/** How far, in points, a text's bounds may reach past what clips it before its glyphs are looked at one by one. */
const REACH_POINTS = 0.5;

/** The box of what an object shows; one its clip leaves nothing of; or null where the reader gives no bounds. */
export type ShownOf = Box | 'clipped' | null;

/** Whether an object shows a box: one clipped away, or the reader gave no bounds of, does not. */
export const shows = (box: ShownOf): box is Box => box !== null && box !== 'clipped';

export const overlaps = (a: Box, b: Box): boolean =>
  a[0] < b[2] && b[0] < a[2] && a[1] < b[3] && b[1] < a[3];

/** The box of what an object of a page's own content shows: its bounds cut by its clip. */
export function boxOf(file: ReaderFile, object: number, at: number): ShownOf {
  if (!file.p.FPDFPageObj_GetBounds(object, at, at + 4, at + 8, at + 12)) return null;
  const [left, bottom, right, top] = [0, 4, 8, 12].map((offset) =>
    file.held(file.runtime.getValue(at + offset, 'float')),
  ) as [number, number, number, number];
  return shownOf([left, bottom, right, top], clipBoxOf(file, object));
}

const shownOf = (bounds: Box | null, clip: Box | null): ShownOf => {
  if (!bounds || !clip) return bounds;
  const box = cutTo(bounds, clip);
  return box[2] > box[0] && box[3] > box[1] ? box : 'clipped';
};

/** What one place shows of an object: the row it is, and, of a text only part of which is hidden, that part. */
export type Verdict = { readonly kind: PageHiddenKind; readonly taken: Taken };

/** Whether an object is in content marked off: a mark whose layer or membership carries `LAYER_OFF_KEY`. */
function isMarkedOff(file: ReaderFile, object: number): boolean {
  const { p } = file;
  for (let at = p.FPDFPageObj_CountMarks(object) - 1; at >= 0; at -= 1) {
    const mark = p.FPDFPageObj_GetMark(object, at);
    if (mark && p.FPDFPageObjMark_GetParamValueType(mark, LAYER_OFF_KEY) !== PARAM_NONE)
      return true;
  }
  return false;
}

/** The least a matrix makes of a length of one. */
function leastScale([a, b, c, d]: PageMatrix): number {
  const sum = a * a + b * b + c * c + d * d;
  const area = a * d - b * c;
  return Math.sqrt(Math.max(0, (sum - Math.sqrt(Math.max(0, sum * sum - 4 * area * area))) / 2));
}

const shortSide = ([l, b, r, t]: Box): number => Math.min(r - l, t - b);
const longSide = ([l, b, r, t]: Box): number => Math.max(r - l, t - b);

/** What lies over what is drawn before it: a picture or a filled shape, by its place among the page's objects. */
type Cover = { readonly box: Box; readonly at: number };

/** A box's upper, lower, left and right halves. */
const halvesOf = ([l, b, r, t]: Box): Box[] => [
  [l, (b + t) / 2, r, t],
  [l, b, r, (b + t) / 2],
  [l, b, (l + r) / 2, t],
  [(l + r) / 2, b, r, t],
];

/** A glyph's box without its sides, into which its neighbours may reach. */
const middleOf = ([l, b, r, t]: Box): Box => {
  const side = (r - l) * GLYPH_SIDE;
  return [l + side, b, r - side, t];
};
const GLYPH_SIDE = 0.15;

/** One loaded page, its objects judged where it shows them. */
export class PageJudge {
  readonly #file: ReaderFile;
  readonly #page: number;
  readonly #pdf: PDF;
  readonly #leaves: readonly Leaf[];
  readonly #shown: Box;
  readonly #drawn: DrawnPage;
  readonly #matrices = new Map<Leaf, PageMatrix>();
  #texts = 0;

  constructor(
    file: ReaderFile,
    page: number,
    pdf: PDF,
    { leaves, shown, paper }: { leaves: readonly Leaf[]; shown: Box; paper: boolean },
  ) {
    this.#file = file;
    this.#page = page;
    this.#pdf = pdf;
    this.#leaves = leaves;
    this.#shown = shown;
    this.#drawn = new DrawnPage(file, page, shown, paper ? PAPER : NO_PAPER);
  }

  /** Each leaf's verdict, null for one that shows; null where the page is not read to the end. */
  verdicts(): ReadonlyMap<Leaf, Verdict | null> | null {
    const { p } = this.#file;
    const verdicts = new Map<Leaf, Verdict | null>();
    const whole = (kind: PageHiddenKind): Verdict => ({ kind, taken: 'whole' });
    const asked: { leaf: Leaf; placed: Placed }[] = [];
    const covers: Cover[] = [];
    let drawn = 0;
    let pictures = 0;
    const invisible: Leaf[] = [];
    this.#leaves.forEach((leaf, at) => {
      const box = shownOf(leaf.bounds, leaf.clip);
      verdicts.set(leaf, null);
      if (this.#isOff(leaf)) {
        verdicts.set(leaf, whole('hiddenLayers'));
        return;
      }
      if (leaf.kind === 'text' && p.FPDFTextObj_GetTextRenderMode(leaf.object) === TEXT_INVISIBLE) {
        invisible.push(leaf);
        return;
      }
      drawn += 1;
      if (leaf.kind === 'picture') pictures += 1;
      const row: PageHiddenKind = leaf.kind === 'text' ? 'hiddenText' : 'croppedContent';
      if (box === 'clipped' || (box && !overlaps(box, this.#shown))) {
        verdicts.set(leaf, whole(row));
        return;
      }
      if (!box) return;
      if (leaf.kind === 'text' && this.#isTiny(leaf, box)) {
        verdicts.set(leaf, whole(row));
        return;
      }
      if (leaf.kind === 'text' || leaf.kind === 'picture')
        asked.push({ leaf, placed: { object: leaf.object, box: cutTo(box, this.#shown) } });
      if (leaf.kind === 'picture' || (leaf.kind === 'path' && this.#isFilled(leaf)))
        covers.push({ box, at });
    });
    // A scan: the one thing the page draws is a picture, and its text is invisible.
    const isScan = drawn === 1 && pictures === 1;
    for (const leaf of invisible)
      verdicts.set(leaf, whole(isScan ? 'recognisedText' : 'hiddenText'));
    const unseen = this.#drawn.unseen(asked.map(({ placed }) => placed));
    if (!unseen) return null;
    for (const { leaf, placed } of asked) {
      if (!unseen.has(leaf.object)) {
        if (leaf.kind === 'text') verdicts.set(leaf, this.#partly(leaf, placed, covers));
      } else if (this.#hasInk(placed) || this.#isSeeThrough(leaf))
        verdicts.set(leaf, whole(leaf.kind === 'picture' ? 'croppedContent' : 'hiddenText'));
      // One this reader draws nothing of may be seen in another: it is for a person to look at.
      else if (leaf.kind === 'picture' || READS.test(this.wordsOf(leaf)))
        verdicts.set(leaf, whole('overlapping'));
    }
    return verdicts;
  }

  #isOff({ object, forms, content, at, kind }: Leaf): boolean {
    if ([object, ...forms].some((each) => isMarkedOff(this.#file, each))) return true;
    const { name } = content.drawn[at]!;
    const picture =
      kind === 'picture'
        ? entriesOf(this.#pdf, content.resources, 'XObject')?.get(name)
        : undefined;
    return isNamedOff(this.#pdf, content.holder) || isNamedOff(this.#pdf, picture);
  }

  /** Whether a text or a picture is drawn with less than all its colour, by itself or by a form around it. */
  #isSeeThrough({ object, forms }: Leaf): boolean {
    return [object, ...forms].some((each) => this.#file.p.FPDFPageObj_HasTransparency(each));
  }

  #isFilled({ object }: Leaf): boolean {
    const at = this.#file.alloc(8);
    try {
      return (
        this.#file.p.FPDFPath_GetDrawMode(object, at, at + 4) &&
        this.#file.runtime.getValue(at, 'i32') !== 0
      );
    } finally {
      this.#file.free(at);
    }
  }

  /** A text's own matrix, from its space to its content's. */
  matrixOf(leaf: Leaf): PageMatrix | null {
    const held = this.#matrices.get(leaf);
    if (held) return held;
    const at = this.#file.alloc(SCRATCH_BYTES);
    try {
      const matrix = matrixOf(this.#file, leaf.object, at);
      if (matrix) this.#matrices.set(leaf, matrix);
      return matrix;
    } finally {
      this.#file.free(at);
    }
  }

  #sizeOf(object: number): number {
    const at = this.#file.alloc(4);
    try {
      return this.#file.p.FPDFTextObj_GetFontSize(object, at)
        ? Math.abs(this.#file.runtime.getValue(at, 'float'))
        : 0;
    } finally {
      this.#file.free(at);
    }
  }

  /** Whether a text is of next to no size: its size on the page, and what it covers of it. */
  #isTiny(leaf: Leaf, box: Box): boolean {
    if (shortSide(box) >= PDF_HIDDEN_TEXT_POINTS) return false;
    const matrix = this.matrixOf(leaf);
    if (!matrix) return false;
    const size = this.#sizeOf(leaf.object) * leastScale(compose(matrix, leaf.outer));
    if (size >= PDF_HIDDEN_TEXT_POINTS) return false;
    // A font of drawn glyphs has a size of its own reckoning, and no name: its text is what it covers.
    const { p } = this.#file;
    const isNamed = p.FPDFFont_GetBaseFontName(p.FPDFTextObj_GetFont(leaf.object), 0, 0) > 1;
    return isNamed || longSide(box) < PDF_HIDDEN_TEXT_POINTS;
  }

  /** Whether an object draws anything where nothing else does. */
  #hasInk(placed: Placed): boolean {
    const all = this.#leaves.map(({ object }) => object);
    return this.#drawn.alone(placed, all).within(placed.box);
  }

  /** The words of a text, as they read. */
  wordsOf({ object }: Leaf): string {
    const { p, runtime } = this.#file;
    this.#texts ||= p.FPDFText_LoadPage(this.#page);
    if (!this.#texts) return '';
    const size = p.FPDFTextObj_GetText(object, this.#texts, 0, 0);
    if (size <= 0) return '';
    const at = this.#file.alloc(size);
    try {
      p.FPDFTextObj_GetText(object, this.#texts, at, size);
      return runtime.UTF16ToString(at);
    } finally {
      this.#file.free(at);
    }
  }

  /** A text that shows: hidden in part, where something lies over it or it is cut; or only lain over; or neither. */
  #partly(leaf: Leaf, placed: Placed, covers: readonly Cover[]): Verdict | null {
    const place = this.#leaves.indexOf(leaf);
    const over = covers.filter(({ at, box }) => at > place && overlaps(box, placed.box));
    const isCut = leaf.bounds!.some((side, at) => Math.abs(side - placed.box[at]!) > REACH_POINTS);
    if (over.length === 0 && !isCut) return null;
    const all = this.#leaves.map(({ object }) => object);
    const seen = this.#drawn.difference(placed);
    const ink = this.#drawn.alone(placed, all);
    const isHidden = (box: Box, inked = box) => ink.within(inked) && !seen.within(box);
    const glyphs = this.#glyphs(leaf);
    const visible = cutTo(this.#shown, leaf.clip);
    const gone = new Set(
      // Cut away whole, or drawn and not seen.
      glyphs.flatMap(({ box, isBlank }, at) =>
        !isBlank && (!overlaps(box, visible) || isHidden(box, middleOf(box))) ? [at] : [],
      ),
    );
    if (gone.size > 0) return { kind: 'hiddenText', taken: gone };
    const isLainOver =
      over.some(({ box }) => isHidden(cutTo(placed.box, box))) ||
      (over.length > 0 &&
        glyphs.flatMap(({ box }) => halvesOf(box)).some((half) => isHidden(half)));
    return isLainOver ? { kind: 'overlapping', taken: 'whole' } : null;
  }

  /** Where each glyph of a text stands on the page, and whether it is a space; none where its font is not plain. */
  #glyphs(leaf: Leaf): { readonly box: Box; readonly isBlank: boolean }[] {
    const shown = glyphsShownBy(this.#pdf, leaf.content, leaf.at);
    const matrix = this.matrixOf(leaf);
    if (!shown || !matrix) return [];
    const { size } = leaf.content.drawn[leaf.at]!.setting!;
    const codes = shown.items.filter((item) => typeof item !== 'number');
    return glyphBoxes(shown, size, compose(matrix, leaf.outer)).map((box, at) => {
      const { code } = codes[at]!;
      return { box, isBlank: code.length === 1 && code[0] === SPACE };
    });
  }

  close(): void {
    if (this.#texts) this.#file.p.FPDFText_ClosePage(this.#texts);
  }
}

/** Whether a form or picture names a layer or a membership marked off. */
function isNamedOff(pdf: PDF, drawn: PdfObject | undefined): boolean {
  const read = resolved(pdf, drawn);
  if (!(read instanceof PdfStream)) return false;
  const layer = resolved(pdf, read.get('OC'));
  return layer !== undefined && 'has' in layer && layer.has(LAYER_OFF_KEY);
}
