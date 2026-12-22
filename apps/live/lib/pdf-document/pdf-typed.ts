// Making a Text or a Callout (docs/specs/035-pdf-documents/marks.md "Making a mark"): where the box a press or a drag
// opens lies, how it narrows and grows with what is typed and stays on its page, and the mark written in one change.
// The state names its stored file the first time anything is changed (live-editing-and-storage.md "The layout").
import type * as Y from 'yjs';
import type { BlobKey } from '@livedoc/document';
import {
  Mark,
  PDF_TEXT_BOX_WIDTH_PT,
  PDF_TEXT_PADDING_PT,
  PDF_TEXT_SIZE_MAX_PT,
  PDF_TEXT_SIZE_MIN_PT,
  PageReading,
  PageView,
  PdfChange,
  PdfLiveChanges,
  TypedLayout,
  type Box,
  type CalloutLine,
  type PageMatrix,
  type PageName,
  type PagePoint,
  type PdfLimitRefusal,
  type TypedMarkKind,
  type TextMarkLook,
} from '@livedoc/pdf-documents';
import { DRAWING_LOOK } from './pdf-drawing';
import { PDF_LOCAL_ORIGIN } from './pdf-undo';

/** (default) A Text's and a Callout's first look: the Drawing's, strong Red for light paper, opaque. */
export const TYPED_LOOK: TextMarkLook = DRAWING_LOOK;
/** (default) The size a Text's and a Callout's words are set at, in points. */
export const TYPED_SIZE_PT = 12;
/** The font a Text or a Callout is set in until one is chosen, as the Font menu names it (marks.md "Making a mark"). */
export const FIRST_FONT = 'Helvetica';
/** A size taken, held within the range a Text's words may be. */
export const heldTypedSize = (pt: number): number =>
  Math.min(PDF_TEXT_SIZE_MAX_PT, Math.max(PDF_TEXT_SIZE_MIN_PT, pt));

/** The faces a Text's words are shown in on screen: Helvetica, or a face drawn to its widths. */
export const TYPED_FACES = 'Helvetica, Arial, "Liberation Sans", sans-serif';

/** Each kind's name in telemetry (marks.md "Telemetry and observability": `Mark.<Kind>`, `Tool.<Name>`). */
export const TYPED_NAMES = {
  text: 'Text',
  callout: 'Callout',
} as const satisfies Readonly<Record<TypedMarkKind, string>>;

/**
 * A box opened for typing, in page space: the corner it hangs from (its top left, or its top right where `fromRight`),
 * how wide it is while typed in, how high at the least, whether it narrows to its words once typed (a press's), and a
 * Callout's point of what is meant.
 */
export type TypedOpening = {
  readonly kind: TypedMarkKind;
  readonly at: PagePoint;
  readonly fromRight: boolean;
  readonly width: number;
  readonly height: number;
  readonly narrows: boolean;
  readonly tip: PagePoint | null;
  /** The size its words are set at, where it is its own (a fill Text's); absent, the tool's. */
  readonly size?: number;
  /** The Font menu's family its words are set in (a fill Text's); absent, Helvetica. */
  readonly font?: string;
  /** Its comb, where it opens combed in a row of boxes (fields.md "Comb spacing"); absent, not combed. */
  readonly comb?: number;
};

/** The page as the file has it, in page space: the box its view's four corners span, however the view turns it. */
export function pageBoxOf(toView: PageMatrix, shown: { width: number; height: number }): Box {
  const corners = [
    { x: 0, y: 0 },
    { x: shown.width, y: 0 },
    { x: 0, y: shown.height },
    { x: shown.width, y: shown.height },
  ].flatMap((corner) => PageView.toPage(toView, corner) ?? []);
  const xs = corners.map((corner) => corner.x);
  const ys = corners.map((corner) => corner.y);
  // `+ 0`: a corner on an axis may come back as -0.
  return [Math.min(...xs) + 0, Math.min(...ys) + 0, Math.max(...xs) + 0, Math.max(...ys) + 0];
}

/** The narrowest a box is: room for one character at the size and the room inside it. */
const narrowest = (size: number): number => size + 2 * PDF_TEXT_PADDING_PT;

/** The box a press opens: its top left at the press, or its top right where what is meant lies to its right. */
export function openByPress(
  kind: TypedMarkKind,
  at: PagePoint,
  page: Box,
  tip: PagePoint | null = null,
): TypedOpening {
  const [left, , right] = page;
  return {
    kind,
    at,
    fromRight: tip !== null && tip.x > at.x,
    width: Math.min(PDF_TEXT_BOX_WIDTH_PT, right - left),
    height: 0,
    narrows: true,
    tip,
  };
}

/** The middle of a box in page space: where Enter places the tool in hand while there is no text caret. */
export function boxCentre([left, bottom, right, top]: Box): PagePoint {
  return { x: (left + right) / 2, y: (bottom + top) / 2 };
}

/**
 * (default) How far up and right of what it points at a Callout placed by Enter opens its box, in points
 * (accessibility.md "Keyboard alone": Placing by keyboard; "Limits"): half an inch clears the point, still near it.
 */
export const PDF_CALLOUT_KEY_REACH_PT = 36;

/** The box Enter opens at `at`: a Text's as a press there; a Callout's pointing at it, its corner up and right of it,
 *  held to the page. */
export function openByKey(kind: TypedMarkKind, at: PagePoint, page: Box): TypedOpening {
  if (kind === 'text') return openByPress('text', at, page);
  const [left, bottom, right, top] = page;
  const corner = {
    x: Math.max(left, Math.min(right, at.x + PDF_CALLOUT_KEY_REACH_PT)),
    y: Math.max(bottom, Math.min(top, at.y + PDF_CALLOUT_KEY_REACH_PT)),
  };
  return openByPress('callout', corner, page, at);
}

/** The box a drag opens: as wide as the drag and at least as high, from its top left. */
export function openByDrag(from: PagePoint, to: PagePoint, size: number): TypedOpening {
  return {
    kind: 'text',
    at: { x: Math.min(from.x, to.x), y: Math.max(from.y, to.y) },
    fromRight: false,
    width: Math.max(narrowest(size), Math.abs(to.x - from.x)),
    height: Math.abs(to.y - from.y),
    narrows: false,
    tip: null,
  };
}

/** A box's width and lines as its words wrap: as wide as opened, or narrowed to its widest line once typed. */
function wrapped(
  opening: TypedOpening,
  words: string,
  size: number,
  typed: boolean,
): { width: number; lines: number } {
  const lines = TypedLayout.lines(words, size, opening.width, opening.font);
  const width =
    typed && opening.narrows
      ? Math.max(narrowest(size), Math.min(opening.width, Math.ceil(TypedLayout.width(lines))))
      : opening.width;
  return { width, lines: lines.length };
}

/** A combed box's width and lines: a cell a letter of its longest paragraph, and one more while typed in. */
function combed(words: string, comb: number, typed: boolean): { width: number; lines: number } {
  const letters = words === '' ? 0 : TypedLayout.cells(words);
  return { width: Math.max(1, letters + (typed ? 0 : 1)) * comb, lines: TypedLayout.rows(words) };
}

/**
 * The box words are set in: as wide as opened while typed in, or, `typed`, narrowed to its widest line where the box
 * narrows; a combed one as wide as its letters' cells, and a cell more for the next while typed in (fields.md "Comb
 * spacing"); as high as its lines need and at least as opened; moved onto the page where it would leave it.
 */
export function typedBox(
  opening: TypedOpening,
  words: string,
  size: number,
  page: Box,
  typed: boolean,
): Box {
  const [pageLeft, pageBottom, pageRight, pageTop] = page;
  const set = opening.size ?? size;
  const { width, lines } = opening.comb
    ? combed(words, opening.comb, typed)
    : wrapped(opening, words, set, typed);
  const height = Math.max(opening.height, TypedLayout.height(lines, set));
  const fromLeft = opening.fromRight ? opening.at.x - width : opening.at.x;
  const left = Math.max(pageLeft, Math.min(fromLeft, pageRight - width));
  const top = Math.min(pageTop, Math.max(opening.at.y, pageBottom + height));
  return [left, top - height, left + width, top];
}

/** What a typed box makes: its kind, box and words, and a Callout's line from what is meant. */
export type Typed = {
  readonly kind: TypedMarkKind;
  readonly rect: Box;
  readonly words: string;
  readonly size: number;
  readonly callout: CalloutLine | null;
  /** The Font menu's family it is set in; absent, Helvetica. */
  readonly font?: string;
  /** Its comb (fields.md "Comb spacing"); absent, not combed. */
  readonly comb?: number;
  /** Its angle, the page's turn where typed on a page the file turns; absent upright. */
  readonly turn?: number;
};

/**
 * What was typed on the page as it reads, placed on the page (marks.md "On a page the file turns"): its box standing
 * at the page's turn, a Callout's line's points where they fall on the page; what was typed on a page not turned.
 */
export function typedOnPage(reading: PageReading, typed: Typed): Typed {
  if (!reading.turn) return typed;
  const { rect, turn } = PageReading.placed(reading, typed.rect);
  const callout = typed.callout
    ? ([0, 2, 4].flatMap((at) => {
        const { x, y } = PageReading.toPage(reading, {
          x: typed.callout![at]!,
          y: typed.callout![at + 1]!,
        });
        return [x, y];
      }) as unknown as CalloutLine)
    : null;
  return { ...typed, rect, callout, ...(turn ? { turn } : {}) };
}

/** What an opened box makes once typed in: null where nothing but spaces was typed. */
export function typedOf(
  opening: TypedOpening,
  words: string,
  size: number,
  page: Box,
): Typed | null {
  if (!/\S/.test(words)) return null;
  const rect = typedBox(opening, words, size, page, true);
  const callout =
    opening.kind === 'callout' && opening.tip ? TypedLayout.calloutLine(opening.tip, rect) : null;
  return {
    kind: opening.kind,
    rect,
    words,
    size: opening.size ?? size,
    callout,
    ...(opening.font ? { font: opening.font } : {}),
    ...(opening.comb && opening.kind === 'text' ? { comb: opening.comb } : {}),
  };
}

export type TypedMade =
  { ok: true; mark: Mark } | { ok: false; reason: PdfLimitRefusal | 'no_words' };

/** A Text or a Callout made on a page, in the look given, as one change. */
export function addTyped(
  doc: Y.Doc,
  where: { page: PageName; stored: { blob: BlobKey; pages: number } },
  typed: Typed,
  by: { author: string; authorKey?: string | null; now: number; id: string; look: TextMarkLook },
): TypedMade {
  const base = {
    id: by.id,
    page: where.page,
    ...by.look,
    author: by.author,
    ...Mark.keyed(by.authorKey),
    createdAt: by.now,
    rect: typed.rect,
    words: typed.words,
    size: typed.size,
    ...(typed.font ? { font: typed.font } : {}),
    ...(typed.turn ? { turn: typed.turn } : {}),
  };
  const mark =
    typed.kind === 'callout' && typed.callout
      ? Mark.callout({ ...base, callout: typed.callout })
      : typed.kind === 'text'
        ? Mark.text({ ...base, ...(typed.comb ? { comb: typed.comb } : {}) })
        : null;
  if (!mark) return { ok: false, reason: 'no_words' };
  let refusal: PdfLimitRefusal | null = null;
  doc.transact(() => {
    if (!PdfLiveChanges.stored(doc)) PdfLiveChanges.setStored(doc, where.stored, PDF_LOCAL_ORIGIN);
    refusal = PdfLiveChanges.addMark(doc, mark, PDF_LOCAL_ORIGIN);
  }, PDF_LOCAL_ORIGIN);
  return refusal ? { ok: false, reason: refusal } : { ok: true, mark };
}

/** The words, the box and a Callout's line of a mark being typed, changed as the person types. */
export function changeTyped(doc: Y.Doc, id: string, typed: Typed): void {
  PdfChange.apply(
    doc,
    PdfChange.changeMark(id, {
      words: typed.words,
      rect: typed.rect,
      ...(typed.callout ? { callout: typed.callout } : {}),
    }),
    PDF_LOCAL_ORIGIN,
  );
}

/**
 * How a combed box's letters are spaced while typed in, in points (fields.md "Comb spacing": spaced to its comb on
 * average): the room after each letter, the comb less its letters' mean width, and the room before the first, half
 * that, so each letter falls near the middle of its cell; null for a box not combed.
 */
export function combSpacing(
  opening: TypedOpening,
  words: string,
  size: number,
): { readonly after: number; readonly before: number } | null {
  if (!opening.comb) return null;
  const set = opening.size ?? size;
  const letters = TypedLayout.place({
    rect: [0, 0, 0, 0],
    words: words === '' ? 'n' : words,
    size: set,
    comb: opening.comb,
    ...(opening.font ? { font: opening.font } : {}),
  }).filter((letter) => letter.text.trim() !== '');
  const mean =
    letters.length === 0
      ? set / 2
      : letters.reduce((sum, letter) => sum + letter.width, 0) / letters.length;
  const after = Math.max(0, opening.comb - mean);
  return { after, before: after / 2 };
}
