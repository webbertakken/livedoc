// A mark (docs/specs/035-pdf-documents/marks.md): something placed on top of a PDF page that leaves its page content
// alone. A value object: made and checked here, held in the live changes one property a whole value, written into the
// file as one annotation by the bake. The kinds join as they are built: the four that mark text, named by the file's
// own word for each (`Highlight`, `Underline`, `StrikeOut`, `Squiggly`); the Drawing (`Ink`); the Line and the Arrow
// (`Line`); the Rectangle and the Ellipse (`Square`, `Circle`); the Text and the Callout (`FreeText`); the stamp
// (`Stamp`); the Note (`Text`); the Insert text (`Caret`); the Pinned file (`FileAttachment`); and the redaction mark
// (`Redact`, redaction-and-protection.md "A redaction mark"), Editing's.
import { isBlobKey, type BlobKey } from '@livedoc/document';
import { CustomStamp, isSigningKind, type SigningKind, type StampPicture } from './custom-stamp';
import { EmbeddedFile } from './embedded-file';
import {
  PDF_DRAWING_MAX_POINTS,
  PDF_FILL_BOX_MAX_PT,
  PDF_POLYGON_MAX_CORNERS,
  PDF_MARK_MAX_QUADS,
  PDF_MARK_SUBJECT_MAX_CHARS,
  PDF_MARK_TEXT_MAX_CHARS,
  PDF_MARK_WIDTH_MAX_PT,
  PDF_MARK_WIDTH_MIN_PT,
  PDF_MAX_COORDINATE,
  PDF_PINNED_FILE_MAX_BYTES,
  PDF_STAMP_LINE_MAX_CHARS,
  PDF_TEXT_SIZE_MAX_PT,
  PDF_TEXT_SIZE_MIN_PT,
} from './limits';
import { PageName } from './page-name';
import { RedactionLook } from './redaction-look';
import { MarkFonts } from './mark-fonts';
import { turnedBounds } from './turn-geometry';

/** One quadrilateral in page space, as the standard's QuadPoints order them: upper left, upper right, lower left,
 *  lower right, each an x and a y. */
export type Quad = readonly [number, number, number, number, number, number, number, number];

/** One stroke of a Drawing in page space: the points it passed, each an x and a y, flat as the file's InkList. */
export type Stroke = readonly number[];

/** A Line's or an Arrow's two ends, the file's `L`: `[x1, y1, x2, y2]`, an Arrow's head at the second. */
export type Segment = readonly [number, number, number, number];

/** An upright box in page space: `[left, bottom, right, top]`. */
export type Box = readonly [number, number, number, number];

/** A Callout's line, the file's `CL`: what is meant (the arrowhead's tip), the knee, and the end on the box's side. */
export type CalloutLine = readonly [number, number, number, number, number, number];

export const TEXT_MARK_KINDS = ['highlight', 'underline', 'strikeout', 'squiggly'] as const;
export const LINE_MARK_KINDS = ['line', 'arrow'] as const;
export const SHAPE_MARK_KINDS = ['rectangle', 'ellipse'] as const;
/** The kinds made a corner a press (marks.md "Making a mark"): Polygon, Cloud and Connected lines. */
export const POLY_MARK_KINDS = ['polygon', 'cloud', 'polyline'] as const;
export const TYPED_MARK_KINDS = ['text', 'callout'] as const;
export const MARK_KINDS = [
  ...TEXT_MARK_KINDS,
  'drawing',
  ...LINE_MARK_KINDS,
  ...SHAPE_MARK_KINDS,
  'area',
  ...POLY_MARK_KINDS,
  ...TYPED_MARK_KINDS,
  'stamp',
  'note',
  'insert',
  'pinned',
  'redaction',
] as const;
export type MarkKind = (typeof MARK_KINDS)[number];

/** A Note's glyphs (marks.md "Changing a mark"), the standard's own; Comment until another is chosen. */
export const NOTE_GLYPHS = [
  'comment',
  'note',
  'help',
  'key',
  'insert',
  'paragraph',
  'new-paragraph',
] as const;
export type NoteGlyph = (typeof NOTE_GLYPHS)[number];

/** A line's style (marks.md "Changing a mark": Format > Line style); Solid is held as no style at all. */
export const LINE_STYLES = ['solid', 'dashed', 'dotted', 'dash-dot', 'long-dashes'] as const;
export type LineStyle = (typeof LINE_STYLES)[number];

/** A Line's or an Arrow's second end (marks.md "Changing a mark": Format > Line ends). */
export const LINE_ENDS = [
  'none',
  'arrow',
  'open-arrow',
  'circle',
  'square',
  'diamond',
  'bar',
] as const;
export type LineEnd = (typeof LINE_ENDS)[number];

/** A Text's or a Callout's alignment once chosen (marks.md "Changing a mark": Format > Align text). */
export const TEXT_ALIGNS = ['left', 'centre', 'right', 'justified'] as const;
export type TextAlign = (typeof TEXT_ALIGNS)[number];

/** Each line kind's end until changed: a Line's bare, an Arrow's an open head. */
const FIRST_ENDS = { line: 'none', arrow: 'open-arrow' } as const satisfies Record<string, LineEnd>;

/** The kinds made by selecting text (marks.md "Kinds"): each is the glyphs it covers. */
export type TextMarkKind = (typeof TEXT_MARK_KINDS)[number];
/** The kinds made by a drag from one end to the other. */
export type LineMarkKind = (typeof LINE_MARK_KINDS)[number];
/** The kinds made by a drag across a box. */
export type ShapeMarkKind = (typeof SHAPE_MARK_KINDS)[number];
/** The kinds made a corner a press. */
export type PolyMarkKind = (typeof POLY_MARK_KINDS)[number];
/** The kinds whose words are typed straight onto the page. */
export type TypedMarkKind = (typeof TYPED_MARK_KINDS)[number];

/** Each kind's name as a person reads it (marks.md "Keyboard and accessibility"), and a mark's subject until changed. */
export const MARK_KIND_LABELS = {
  highlight: 'Highlight',
  underline: 'Underline',
  strikeout: 'Strikethrough',
  squiggly: 'Squiggly underline',
  drawing: 'Drawing',
  line: 'Line',
  arrow: 'Arrow',
  rectangle: 'Rectangle',
  ellipse: 'Ellipse',
  area: 'Area highlight',
  polygon: 'Polygon',
  cloud: 'Cloud',
  polyline: 'Connected lines',
  text: 'Text',
  callout: 'Callout',
  stamp: 'Stamp',
  note: 'Note',
  insert: 'Insert text',
  pinned: 'Pinned file',
  redaction: 'Redaction',
} as const satisfies Readonly<Record<MarkKind, string>>;

/** What a mark drawn as a line holds of its line's look past its width. */
type Lined = {
  /** Its line's style; absent for Solid. */
  readonly lineStyle?: Exclude<LineStyle, 'solid'>;
};

type MarkBase = {
  readonly id: string;
  readonly page: PageName;
  /** `#rrggbb`, as the file will hold it. */
  readonly colour: string;
  /** 0.1 to 1. */
  readonly opacity: number;
  /** The display name of who made it: the file's `T`. */
  readonly author: string;
  /**
   * The adder key of who made it here, on this document (marks.md "Share roles"): what makes it a person's own. Kept in
   * the live changes alone, never in the file; absent on a file's own mark and on one made with no key.
   */
  readonly authorKey?: string;
  /** The group it is one of (marks.md "Changing a mark"): the marks of its page sharing it move and answer as one. */
  readonly group?: string;
  /** Its subject (marks.md "Changing a mark": Properties), the file's `Subj`; absent for its kind's name. */
  readonly subject?: string;
  /** Locked (marks.md "Changing a mark": Lock): not moved, changed or deleted until unlocked; absent unlocked. */
  readonly locked?: true;
  /** Its rank among its page's marks (marks.md "Changing a mark": Arrange), kept in the live changes alone; absent
   *  where it stands at its own. */
  readonly order?: number;
  /** Milliseconds since the epoch: the file's `CreationDate` and `M`. */
  readonly createdAt: number;
  readonly modifiedAt: number;
};

export type TextMark = MarkBase & {
  readonly kind: TextMarkKind;
  /** The glyphs covered, so the mark is drawn exactly over slanted lines and split columns. */
  readonly quads: readonly Quad[];
  /** The text covered. */
  readonly text: string;
};

export type DrawingMark = MarkBase &
  Lined & {
    readonly kind: 'drawing';
    readonly strokes: readonly Stroke[];
    /** The line's width in points. */
    readonly width: number;
  };

export type LineMark = MarkBase &
  Lined & {
    readonly kind: LineMarkKind;
    /** Its second end's look; absent for its kind's own (Mark.firstEnd). */
    readonly lineEnd?: LineEnd;
    readonly line: Segment;
    /** The line's width in points. */
    readonly width: number;
  };

export type ShapeMark = MarkBase &
  Lined & {
    readonly kind: ShapeMarkKind;
    /** What fills it inside its line, `#rrggbb`; absent for no fill. */
    readonly fill?: string;
    /** The box the line runs along: its middle, so half the line falls outside it; upright, before its turn. */
    readonly rect: Box;
    /** The line's width in points. */
    readonly width: number;
    /** Its angle (`MarkTurnDegrees`); absent upright. */
    readonly turn?: number;
  };

/** An Area highlight (marks.md "Kinds"): the highlight's colour over a box where there is no text to mark. */
export type AreaMark = MarkBase & {
  readonly kind: 'area';
  /** The box it covers. */
  readonly rect: Box;
};

export type PolyMark = MarkBase &
  Lined & {
    readonly kind: PolyMarkKind;
    /** Its corners in order, flat `x, y` pairs: a Polygon's and a Cloud's closed back to the first. */
    readonly corners: Stroke;
    /** The line's width in points. */
    readonly width: number;
    /** A Polygon's or a Cloud's fill, `#rrggbb`; absent for no fill, and on Connected lines. */
    readonly fill?: string;
    /** Connected lines' last end; absent for None, and on a Polygon or a Cloud. */
    readonly lineEnd?: LineEnd;
  };

type TypedBase = MarkBase & {
  /** The box the words are set in. */
  readonly rect: Box;
  /** What was typed: never only spaces. */
  readonly words: string;
  /** The words' size in points. */
  readonly size: number;
  /** How its lines sit in the box; absent until chosen, each paragraph then set from its own side. */
  readonly align?: TextAlign;
  /** The font its words are set in, a family of the Font menu (`MARK_FONTS`); absent, Helvetica. */
  readonly font?: string;
};

/** A Text: its `rect` upright, before its turn. */
export type TextBoxMark = TypedBase & {
  readonly kind: 'text';
  /** Its angle (`MarkTurnDegrees`); absent upright. */
  readonly turn?: number;
  /** Its comb (fields.md "Comb spacing"): the width of the cell each letter is centred in, points; absent, not combed. */
  readonly comb?: number;
};

/**
 * A Callout: its `rect` upright, before its turn; its line's points as they lie on the page. It stands at an angle only
 * where made on a page the file turns (marks.md "On a page the file turns"), never turned by a person.
 */
export type CalloutMark = TypedBase & {
  readonly kind: 'callout';
  readonly callout: CalloutLine;
  /** Its angle (`MarkTurnDegrees`), its page's turn where made on a turned page; absent upright. */
  readonly turn?: number;
};

/** A Text or a Callout: words typed straight onto the page. */
export type TypedMark = TextBoxMark | CalloutMark;

/** A stamp: ready-made words in a box, placed by a press (marks.md "Stamps"). */
export type StampMark = MarkBase & {
  readonly kind: 'stamp';
  /** The box it is drawn in, upright: before its turn. */
  readonly rect: Box;
  /** Its angle anticlockwise about its middle, as a file's `Rotate` (marks.md "Changing a mark": Rotate); absent
   *  upright. A whole number of degrees, 1 to 359. */
  readonly turn?: number;
  /** Which stamp it is: a LiveDoc id (stamps.ts), any such id, so a stamp of a person's own fits too. */
  readonly stamp: string;
  /** Its words as drawn, fixed when placed: its name in capitals, and a dynamic stamp's who and when; a custom
   *  stamp's, its name. */
  readonly lines: readonly string[];
  /** A custom stamp's picture, drawn across its box (custom-stamps.md "Placing one"); a custom stamp's alone. */
  readonly picture?: StampPicture;
  /** A drawn signature's kind (signing.md "Drawn signatures"): a custom stamp with its picture alone. */
  readonly signing?: SigningKind;
};

/** A Note (marks.md "Kinds"): a glyph in a box, placed by a press; its words are its thread's. */
export type NoteMark = MarkBase & {
  readonly kind: 'note';
  /** The box its glyph is drawn in, `PDF_NOTE_SIZE_PT` square when made here; a file's as the file has it. */
  readonly rect: Box;
  /** Its glyph (marks.md "Changing a mark"); absent for Comment. */
  readonly glyph?: Exclude<NoteGlyph, 'comment'>;
  /** Its angle, its page's turn where made on a page the file turns (marks.md "On a page the file turns"); absent
   *  upright. Never turned by a person. */
  readonly turn?: number;
};

/** An Insert text (marks.md "Kinds"): a caret between two characters; its words, those to insert, are its thread's. A
 *  Replace text is a Strikethrough grouped with one, the Insert text its head. */
export type InsertMark = MarkBase & {
  readonly kind: 'insert';
  /** The box its caret is drawn in (insert-place.ts); a file's `Rect` less its `RD`. */
  readonly rect: Box;
  /** What its thread's label quotes: the word before it, or the text a Replace text strikes; '' for a file's. */
  readonly text: string;
  /** Its angle, its page's turn where made on a page the file turns (marks.md "On a page the file turns"); absent
   *  upright. Never turned by a person. */
  readonly turn?: number;
};

/** The file a Pinned file holds: its bytes' key in the blob store, and its name, size and type as given, cleaned. */
export type PinnedFile = {
  readonly key: BlobKey;
  /** Cleaned as an embedded file's name is (embedded-file.ts); never empty. */
  readonly name: string;
  /** In bytes, at most `PDF_PINNED_FILE_MAX_BYTES`. */
  readonly size: number;
  /** A type as types are written (`text/plain`); empty for none. */
  readonly type: string;
};

/** A Pinned file (marks.md "Kinds"): a paperclip in a box, placed by a press, holding a file. */
export type PinnedFileMark = MarkBase & {
  readonly kind: 'pinned';
  /** The box its paperclip is drawn in, `PDF_NOTE_SIZE_PT` square when made here. */
  readonly rect: Box;
  readonly file: PinnedFile;
  /** Its angle, its page's turn where made on a page the file turns (marks.md "On a page the file turns"); absent
   *  upright. Never turned by a person. */
  readonly turn?: number;
};

/**
 * A redaction mark (redaction-and-protection.md "A redaction mark"): what it covers, the text it will remove, and how it
 * looks once applied; its colour is its outline's. Text is covered by its glyphs' quadrilaterals, an area or a page by
 * one upright quadrilateral.
 */
export type RedactionMark = MarkBase &
  RedactionLook & {
    readonly kind: 'redaction';
    readonly quads: readonly Quad[];
    /** The text it will remove, read where it was made; '' for an area over no text. */
    readonly text: string;
  };

export type Mark =
  | TextMark
  | DrawingMark
  | LineMark
  | ShapeMark
  | AreaMark
  | PolyMark
  | TypedMark
  | StampMark
  | NoteMark
  | InsertMark
  | PinnedFileMark
  | RedactionMark;

// A LiveDoc id, or a file mark's own: its `NM` as files name marks (a GUID in braces, dotted names) or `o:<object>`.
const ID = /^[A-Za-z0-9_.:{}-]{1,64}$/;
const STAMP_ID = /^[a-z0-9-]{1,64}$/;
/** A stamp's lines: its name, a dynamic stamp's second, and its stamper's identity. */
export const STAMP_MAX_LINES = 3;
const COLOUR = /^#[0-9a-f]{6}$/;
/** A display name, cut as every name shown from a file is (security.md "Limits": PDF_NAME_MAX_CHARS). */
const AUTHOR_MAX_CHARS = 255;
/** An adder key: 32 hex characters from the room, or a participant key in This Browser. */
export const AUTHOR_KEY = /^[A-Za-z0-9_-]{1,64}$/;
const OPACITY_MIN = 0.1;
/** A JavaScript date's own range, so a mark's time always writes as a date. */
const TIME_MAX = 8.64e15;

const isCoordinate = (n: unknown): n is number =>
  typeof n === 'number' && Number.isFinite(n) && Math.abs(n) <= PDF_MAX_COORDINATE;

const isQuad = (value: unknown): value is Quad =>
  Array.isArray(value) && value.length === 8 && value.every(isCoordinate);

const isStroke = (value: unknown): value is Stroke =>
  Array.isArray(value) && value.length >= 2 && value.length % 2 === 0 && value.every(isCoordinate);

const isFour = (value: unknown): value is Segment =>
  Array.isArray(value) && value.length === 4 && value.every(isCoordinate);

const isSix = (value: unknown): value is CalloutLine =>
  Array.isArray(value) && value.length === 6 && value.every(isCoordinate);

/** Words typed: a string with more than spaces in it. */
const isWords = (value: unknown): value is string => typeof value === 'string' && /\S/.test(value);

const isSize = (value: unknown): value is number =>
  typeof value === 'number' && value >= PDF_TEXT_SIZE_MIN_PT && value <= PDF_TEXT_SIZE_MAX_PT;

const isWidth = (value: unknown): value is number =>
  typeof value === 'number' && value >= PDF_MARK_WIDTH_MIN_PT && value <= PDF_MARK_WIDTH_MAX_PT;

const isTime = (value: unknown): value is number =>
  typeof value === 'number' && Number.isInteger(value) && value >= 0 && value <= TIME_MAX;

/** A line's style as a mark holds it: Solid (or none) as nothing; undefined where it is no style. */
function lineStyleOf(v: Record<string, unknown>): Lined | undefined {
  if (v.lineStyle === undefined || v.lineStyle === null || v.lineStyle === 'solid') return {};
  if (!LINE_STYLES.includes(v.lineStyle as LineStyle)) return undefined;
  return { lineStyle: v.lineStyle as Exclude<LineStyle, 'solid'> };
}

/** The points of a Drawing's strokes, all told. */
const pointsOf = (strokes: readonly Stroke[]): number =>
  strokes.reduce((sum, stroke) => sum + stroke.length / 2, 0);

export type HighlightInput = Omit<TextMark, 'kind' | 'modifiedAt'>;
export type DrawingInput = Omit<DrawingMark, 'kind' | 'modifiedAt'>;
export type LineInput = Omit<LineMark, 'kind' | 'modifiedAt'>;
export type ShapeInput = Omit<ShapeMark, 'kind' | 'modifiedAt'>;
export type AreaInput = Omit<AreaMark, 'kind' | 'modifiedAt'>;
export type PolyInput = Omit<PolyMark, 'kind' | 'modifiedAt'>;
export type TextBoxInput = Omit<TextBoxMark, 'kind' | 'modifiedAt'>;
export type CalloutInput = Omit<CalloutMark, 'kind' | 'modifiedAt'>;
export type StampInput = Omit<StampMark, 'kind' | 'modifiedAt'>;
export type NoteInput = Omit<NoteMark, 'kind' | 'modifiedAt'>;
export type InsertInput = Omit<InsertMark, 'kind' | 'modifiedAt'>;
export type PinnedFileInput = Omit<PinnedFileMark, 'kind' | 'modifiedAt'>;
export type RedactionInput = Omit<RedactionMark, 'kind' | 'modifiedAt'>;

/** What every kind holds, checked and bounded; null where any of it is not what a mark holds. */
/** A subject as a mark holds it: trimmed, cut to its most; nothing for none, or a blank one. */
function subjectOf(subject: unknown): { subject?: string } {
  const trimmed =
    typeof subject === 'string' ? subject.trim().slice(0, PDF_MARK_SUBJECT_MAX_CHARS).trim() : '';
  return trimmed ? { subject: trimmed } : {};
}

function baseOf(v: Record<string, unknown>): MarkBase | null {
  const page = PageName.parse(v.page);
  if (typeof v.id !== 'string' || !ID.test(v.id) || !page) return null;
  if (typeof v.author !== 'string') return null;
  if (typeof v.colour !== 'string' || !COLOUR.test(v.colour)) return null;
  if (typeof v.opacity !== 'number' || !(v.opacity >= OPACITY_MIN && v.opacity <= 1)) return null;
  if (!isTime(v.createdAt) || !isTime(v.modifiedAt)) return null;
  return {
    id: v.id,
    page,
    colour: v.colour,
    opacity: v.opacity,
    author: v.author.slice(0, AUTHOR_MAX_CHARS),
    ...Mark.keyed(
      typeof v.authorKey === 'string' && AUTHOR_KEY.test(v.authorKey) ? v.authorKey : null,
    ),
    ...(typeof v.group === 'string' && ID.test(v.group) ? { group: v.group } : {}),
    ...subjectOf(v.subject),
    ...(v.locked === true ? { locked: true as const } : {}),
    ...(typeof v.order === 'number' && Number.isFinite(v.order) ? { order: v.order } : {}),
    createdAt: v.createdAt,
    modifiedAt: v.modifiedAt,
  };
}

/** What a mark over quads holds: the quads, copied, and the text under them, cut; null where they are no such. */
function coveredOf(v: Record<string, unknown>): { quads: Quad[]; text: string } | null {
  if (!Array.isArray(v.quads) || v.quads.length === 0 || v.quads.length > PDF_MARK_MAX_QUADS)
    return null;
  if (!v.quads.every(isQuad) || typeof v.text !== 'string') return null;
  return {
    quads: v.quads.map((quad) => [...quad] as unknown as Quad),
    text: v.text.slice(0, PDF_MARK_TEXT_MAX_CHARS),
  };
}

function textMarkOf(base: MarkBase, v: Record<string, unknown>): TextMark | null {
  const covered = coveredOf(v);
  return covered ? { ...base, kind: v.kind as TextMarkKind, ...covered } : null;
}

function redactionOf(base: MarkBase, v: Record<string, unknown>): RedactionMark | null {
  const covered = coveredOf(v);
  const look = RedactionLook.parse(v);
  return covered && look ? { ...base, kind: 'redaction', ...covered, ...look } : null;
}

function drawingOf(base: MarkBase, v: Record<string, unknown>): DrawingMark | null {
  if (!Array.isArray(v.strokes) || v.strokes.length === 0 || !v.strokes.every(isStroke))
    return null;
  if (pointsOf(v.strokes) > PDF_DRAWING_MAX_POINTS) return null;
  const lined = lineStyleOf(v);
  if (!isWidth(v.width) || !lined) return null;
  return {
    ...base,
    kind: 'drawing',
    strokes: v.strokes.map((stroke) => [...stroke]),
    width: v.width,
    ...lined,
  };
}

function lineOf(base: MarkBase, v: Record<string, unknown>): LineMark | null {
  const lined = lineStyleOf(v);
  if (!isFour(v.line) || !isWidth(v.width) || !lined) return null;
  const kind = v.kind as LineMarkKind;
  const { lineEnd } = v;
  const named = lineEnd !== undefined && lineEnd !== null && lineEnd !== FIRST_ENDS[kind];
  if (named && !LINE_ENDS.includes(lineEnd as LineEnd)) return null;
  const [x1, y1, x2, y2] = v.line;
  return {
    ...base,
    kind,
    line: [x1, y1, x2, y2],
    width: v.width,
    ...lined,
    ...(named ? { lineEnd: lineEnd as LineEnd } : {}),
  };
}

/**
 * A turning mark's angle (marks.md "Changing a mark": Rotate): a whole number of degrees, 1 to 359; none upright (absent
 * or 0); undefined, refusing the mark, for anything else.
 */
function turnOf(v: Record<string, unknown>): { turn?: number } | undefined {
  const { turn } = v;
  if (turn === undefined || turn === null || turn === 0) return {};
  return Number.isInteger(turn) && (turn as number) > 0 && (turn as number) < 360
    ? { turn: turn as number }
    : undefined;
}

function shapeOf(base: MarkBase, v: Record<string, unknown>): ShapeMark | null {
  const lined = lineStyleOf(v);
  const turned = turnOf(v);
  if (!isFour(v.rect) || !isWidth(v.width) || !lined || !turned) return null;
  const [left, bottom, right, top] = v.rect;
  if (left > right || bottom > top) return null;
  const { fill } = v;
  if (fill !== undefined && fill !== null && (typeof fill !== 'string' || !COLOUR.test(fill)))
    return null;
  return {
    ...base,
    kind: v.kind as ShapeMarkKind,
    rect: [left, bottom, right, top],
    width: v.width,
    ...lined,
    ...(typeof fill === 'string' ? { fill } : {}),
    ...turned,
  };
}

function areaOf(base: MarkBase, v: Record<string, unknown>): AreaMark | null {
  if (!isFour(v.rect)) return null;
  const [left, bottom, right, top] = v.rect;
  return left < right && bottom < top
    ? { ...base, kind: 'area', rect: [left, bottom, right, top] }
    : null;
}

function polyOf(base: MarkBase, v: Record<string, unknown>): PolyMark | null {
  const lined = lineStyleOf(v);
  if (!isStroke(v.corners) || !isWidth(v.width) || !lined) return null;
  const kind = v.kind as PolyMarkKind;
  const count = v.corners.length / 2;
  if (count < (kind === 'polyline' ? 2 : 3) || count > PDF_POLYGON_MAX_CORNERS) return null;
  const { fill, lineEnd } = v;
  const filled = fill !== undefined && fill !== null;
  if (filled && (kind === 'polyline' || typeof fill !== 'string' || !COLOUR.test(fill)))
    return null;
  const ended = lineEnd !== undefined && lineEnd !== null && lineEnd !== 'none';
  if (ended && (kind !== 'polyline' || !LINE_ENDS.includes(lineEnd as LineEnd))) return null;
  return {
    ...base,
    kind,
    corners: [...v.corners],
    width: v.width,
    ...lined,
    ...(filled ? { fill } : {}),
    ...(ended ? { lineEnd: lineEnd as LineEnd } : {}),
  };
}

/** A Text's or a Callout's font: a family of the Font menu in its own spelling; anything else is none. */
function fontOf(font: unknown): { font?: string } {
  const known = MarkFonts.of(font);
  return known ? { font: known } : {};
}

/** A Text's comb: a positive width of at most PDF_FILL_BOX_MAX_PT; anything else is none. */
function combOf(comb: unknown): { comb?: number } {
  return typeof comb === 'number' &&
    Number.isFinite(comb) &&
    comb > 0 &&
    comb <= PDF_FILL_BOX_MAX_PT
    ? { comb }
    : {};
}

function typedOf(base: MarkBase, v: Record<string, unknown>): TypedMark | null {
  if (!isFour(v.rect) || !isWords(v.words) || !isSize(v.size)) return null;
  const [left, bottom, right, top] = v.rect;
  if (left > right || bottom > top) return null;
  const { align } = v;
  const aligned = align !== undefined && align !== null;
  if (aligned && !TEXT_ALIGNS.includes(align as TextAlign)) return null;
  const typed = {
    ...base,
    rect: [left, bottom, right, top] as const,
    words: v.words.slice(0, PDF_MARK_TEXT_MAX_CHARS),
    size: v.size,
    ...(aligned ? { align: align as TextAlign } : {}),
    ...fontOf(v.font),
  };
  if (v.kind === 'text') {
    const turned = turnOf(v);
    return turned ? { ...typed, kind: 'text', ...turned, ...combOf(v.comb) } : null;
  }
  const turned = turnOf(v);
  if (!isSix(v.callout) || !turned) return null;
  const [x1, y1, x2, y2, x3, y3] = v.callout;
  return { ...typed, kind: 'callout', callout: [x1, y1, x2, y2, x3, y3], ...turned };
}

function stampOf(base: MarkBase, v: Record<string, unknown>): StampMark | null {
  const turned = turnOf(v);
  if (!isFour(v.rect) || typeof v.stamp !== 'string' || !STAMP_ID.test(v.stamp) || !turned)
    return null;
  const [left, bottom, right, top] = v.rect;
  if (left >= right || bottom >= top) return null;
  const { lines } = v;
  if (!Array.isArray(lines) || lines.length === 0 || lines.length > STAMP_MAX_LINES) return null;
  if (!lines.every((line) => isWords(line) && line.length <= PDF_STAMP_LINE_MAX_CHARS)) return null;
  return {
    ...base,
    kind: 'stamp',
    rect: [left, bottom, right, top],
    stamp: v.stamp,
    lines: [...(lines as string[])],
    ...turned,
    ...pictureOf(v.stamp, v.picture, v.signing),
  };
}

function noteOf(base: MarkBase, v: Record<string, unknown>): NoteMark | null {
  if (!isFour(v.rect)) return null;
  const [left, bottom, right, top] = v.rect;
  if (left >= right || bottom >= top) return null;
  const named = v.glyph !== undefined && v.glyph !== null && v.glyph !== 'comment';
  if (named && !NOTE_GLYPHS.includes(v.glyph as NoteGlyph)) return null;
  const turned = turnOf(v);
  if (!turned) return null;
  return {
    ...base,
    kind: 'note',
    rect: [left, bottom, right, top],
    ...(named ? { glyph: v.glyph as Exclude<NoteGlyph, 'comment'> } : {}),
    ...turned,
  };
}

function insertOf(base: MarkBase, v: Record<string, unknown>): InsertMark | null {
  const turned = turnOf(v);
  if (!isFour(v.rect) || typeof v.text !== 'string' || !turned) return null;
  const [left, bottom, right, top] = v.rect;
  if (left >= right || bottom >= top) return null;
  return {
    ...base,
    kind: 'insert',
    rect: [left, bottom, right, top],
    text: v.text.slice(0, PDF_MARK_TEXT_MAX_CHARS),
    ...turned,
  };
}

/** A Pinned file's file, checked and cleaned; null where it is none. */
function pinnedFileOf(value: unknown): PinnedFile | null {
  if (typeof value !== 'object' || value === null) return null;
  const v = value as Record<string, unknown>;
  if (!isBlobKey(v.key) || typeof v.name !== 'string' || typeof v.type !== 'string') return null;
  if (typeof v.size !== 'number' || !Number.isSafeInteger(v.size)) return null;
  if (v.size < 0 || v.size > PDF_PINNED_FILE_MAX_BYTES) return null;
  const cleaned = EmbeddedFile.of({ name: v.name, size: v.size, type: v.type, description: '' });
  if (!cleaned.name) return null;
  return { key: v.key, name: cleaned.name, size: v.size, type: cleaned.type };
}

function pinnedOf(base: MarkBase, v: Record<string, unknown>): PinnedFileMark | null {
  const file = pinnedFileOf(v.file);
  const turned = turnOf(v);
  if (!isFour(v.rect) || !file || !turned) return null;
  const [left, bottom, right, top] = v.rect;
  if (left >= right || bottom >= top) return null;
  return { ...base, kind: 'pinned', rect: [left, bottom, right, top], file, ...turned };
}

/** A custom stamp's picture, where the stamp is one and the picture whole, and a drawn signature's kind with it;
 *  nothing for any other stamp. */
function pictureOf(
  stamp: string,
  value: unknown,
  signing: unknown,
): { picture?: StampPicture; signing?: SigningKind } {
  const picture = CustomStamp.isId(stamp) ? CustomStamp.picture(value) : null;
  if (!picture) return {};
  return isSigningKind(signing) ? { picture, signing } : { picture };
}

/** How each kind past the base is checked. */
const KIND_OF: Readonly<
  Record<MarkKind, (base: MarkBase, v: Record<string, unknown>) => Mark | null>
> = {
  highlight: textMarkOf,
  underline: textMarkOf,
  strikeout: textMarkOf,
  squiggly: textMarkOf,
  drawing: drawingOf,
  line: lineOf,
  arrow: lineOf,
  rectangle: shapeOf,
  ellipse: shapeOf,
  area: areaOf,
  polygon: polyOf,
  cloud: polyOf,
  polyline: polyOf,
  text: typedOf,
  callout: typedOf,
  stamp: stampOf,
  note: noteOf,
  insert: insertOf,
  pinned: pinnedOf,
  redaction: redactionOf,
};

/** Every x, y of a mark's geometry, flat. */
function pointsAll(mark: Mark): readonly number[] {
  if (Mark.isText(mark) || mark.kind === 'redaction') return mark.quads.flat();
  if (mark.kind === 'drawing') return mark.strokes.flat();
  if ('line' in mark) return mark.line;
  if ('corners' in mark) return mark.corners;
  return mark.kind === 'callout' ? [...shownBox(mark), ...mark.callout] : shownBox(mark);
}

/** A mark that turns by its box: a stamp, a Text, a Rectangle, an Ellipse (marks.md "Changing a mark": Rotate). */
export type BoxTurningMark = StampMark | TextBoxMark | ShapeMark;

/**
 * A mark that stands at an angle, drawn upright in its own frame and turned into place: one that turns by its box, and
 * a Callout, a Note, an Insert text and a Pinned file, which stand at their page's turn (marks.md "On a page the file
 * turns").
 */
export type StandingMark = BoxTurningMark | CalloutMark | NoteMark | InsertMark | PinnedFileMark;

/** The kinds that stand at their page's turn yet are never turned by a person. */
const STANDING_ONLY: readonly MarkKind[] = ['callout', 'note', 'insert', 'pinned'];

/** The box a boxed mark shows: its `rect` turned about its middle by its angle, as bounds; its `rect` upright. */
function shownBox({ rect, turn }: { readonly rect: Box; readonly turn?: number }): Box {
  return turnedBounds(rect, turn);
}

/** How each kind turns (marks.md "Changing a mark": Rotate): by its box, by its points, or not at all. */
const TURNS_BY = {
  stamp: 'box',
  text: 'box',
  rectangle: 'box',
  ellipse: 'box',
  line: 'points',
  arrow: 'points',
  polygon: 'points',
  cloud: 'points',
  polyline: 'points',
} as const satisfies Partial<Record<MarkKind, 'box' | 'points'>>;

export const Mark = {
  /** Whether `id` is in the form a mark's id takes: a fresh one, or a file's own object name. */
  isId: (id: unknown): id is string => typeof id === 'string' && ID.test(id),

  /** A mark of text of the kind given, over the quads given, or null when what is given is no such mark. */
  ofText: (kind: TextMarkKind, input: HighlightInput): TextMark | null =>
    Mark.parse({ ...input, kind, modifiedAt: input.createdAt }) as TextMark | null,

  /** A highlight over the quads given, or null when what is given is no highlight. */
  highlight: (input: HighlightInput): TextMark | null => Mark.ofText('highlight', input),

  /** A Drawing of the strokes given, or null when what is given is no Drawing. */
  drawing: (input: DrawingInput): DrawingMark | null =>
    Mark.parse({ ...input, kind: 'drawing', modifiedAt: input.createdAt }) as DrawingMark | null,

  /** A Line or an Arrow from end to end, or null when what is given is no such mark. */
  line: (kind: LineMarkKind, input: LineInput): LineMark | null =>
    Mark.parse({ ...input, kind, modifiedAt: input.createdAt }) as LineMark | null,

  /** A Rectangle or an Ellipse along a box, or null when what is given is no such mark. */
  shape: (kind: ShapeMarkKind, input: ShapeInput): ShapeMark | null =>
    Mark.parse({ ...input, kind, modifiedAt: input.createdAt }) as ShapeMark | null,

  /** An Area highlight over a box, or null when what is given is no such mark. */
  area: (input: AreaInput): AreaMark | null =>
    Mark.parse({ ...input, kind: 'area', modifiedAt: input.createdAt }) as AreaMark | null,

  /** A Polygon, a Cloud or Connected lines through its corners, or null when what is given is no such mark. */
  poly: (kind: PolyMarkKind, input: PolyInput): PolyMark | null =>
    Mark.parse({ ...input, kind, modifiedAt: input.createdAt }) as PolyMark | null,

  /** A Text in a box, or null when what is given is no Text. */
  text: (input: TextBoxInput): TextBoxMark | null =>
    Mark.parse({ ...input, kind: 'text', modifiedAt: input.createdAt }) as TextBoxMark | null,

  /** A Callout in a box, its line to what is meant, or null when what is given is no Callout. */
  callout: (input: CalloutInput): CalloutMark | null =>
    Mark.parse({ ...input, kind: 'callout', modifiedAt: input.createdAt }) as CalloutMark | null,

  /** A stamp in a box, or null when what is given is no stamp. */
  stamp: (input: StampInput): StampMark | null =>
    Mark.parse({ ...input, kind: 'stamp', modifiedAt: input.createdAt }) as StampMark | null,

  /** A Note in a box, or null when what is given is no Note. */
  note: (input: NoteInput): NoteMark | null =>
    Mark.parse({ ...input, kind: 'note', modifiedAt: input.createdAt }) as NoteMark | null,

  /** An Insert text in its caret's box, or null when what is given is no Insert text. */
  insert: (input: InsertInput): InsertMark | null =>
    Mark.parse({ ...input, kind: 'insert', modifiedAt: input.createdAt }) as InsertMark | null,

  /** A Pinned file in its paperclip's box, or null when what is given is no Pinned file. */
  pinned: (input: PinnedFileInput): PinnedFileMark | null =>
    Mark.parse({ ...input, kind: 'pinned', modifiedAt: input.createdAt }) as PinnedFileMark | null,

  /** A redaction mark over the quads given, or null when what is given is no redaction mark. */
  redaction: (input: RedactionInput): RedactionMark | null =>
    Mark.parse({
      ...input,
      kind: 'redaction',
      modifiedAt: input.createdAt,
    }) as RedactionMark | null,

  /** An upright box as the one quadrilateral a redaction mark over an area holds. */
  quadOf: ([left, bottom, right, top]: Box): Quad => [
    left,
    top,
    right,
    top,
    left,
    bottom,
    right,
    bottom,
  ],

  /** A quadrilateral's upright bounds: the box a redaction's overlay words are set in. */
  quadBounds: (quad: Quad): Box => {
    const xs = [quad[0], quad[2], quad[4], quad[6]];
    const ys = [quad[1], quad[3], quad[5], quad[7]];
    return [Math.min(...xs), Math.min(...ys), Math.max(...xs), Math.max(...ys)];
  },

  /** Whether a redaction mark covers an area (one quadrilateral, upright), so it is resized by its box. */
  isAreaRedaction: (mark: Mark): mark is RedactionMark => {
    if (mark.kind !== 'redaction' || mark.quads.length !== 1) return false;
    const [x1, y1, x2, y2, x3, y3, x4, y4] = mark.quads[0]!;
    return y1 === y2 && y3 === y4 && x1 === x3 && x2 === x4 && x1 < x2 && y3 < y1;
  },

  /** A Line's or an Arrow's second end until changed. */
  firstEnd: (kind: LineMarkKind): LineEnd => FIRST_ENDS[kind],

  /** Whether a mark is a Text or a Callout. */
  isTyped: (mark: Mark): mark is TypedMark =>
    (TYPED_MARK_KINDS as readonly MarkKind[]).includes(mark.kind),

  /** Whether a mark is a Polygon, a Cloud or Connected lines. */
  isPoly: (mark: Mark): mark is PolyMark =>
    (POLY_MARK_KINDS as readonly MarkKind[]).includes(mark.kind),

  /** Whether a mark is one of the kinds made by selecting text. */
  isText: (mark: Mark): mark is TextMark =>
    (TEXT_MARK_KINDS as readonly MarkKind[]).includes(mark.kind),

  /** A mark's author key as its properties: `{ authorKey }`, or none for no key. */
  keyed: (key: string | null | undefined): { readonly authorKey?: string } =>
    key ? { authorKey: key } : {},

  /** Whether `mark` is the own of the person holding `key` (marks.md "Share roles"): no key owns nothing. */
  isOwn: (mark: Mark, key: string | null): boolean => key !== null && mark.authorKey === key,

  /** How many points a Drawing's strokes hold, all told. */
  points: (mark: DrawingMark): number => pointsOf(mark.strokes),

  /**
   * The mark a value holds, or null: every property is checked and bounded, since a mark arrives from other people's
   * browsers and from files (security.md "Abuse cases": a mark with hostile geometry or text).
   */
  parse: (value: unknown): Mark | null => {
    if (typeof value !== 'object' || value === null) return null;
    const v = value as Record<string, unknown>;
    if (!MARK_KINDS.includes(v.kind as MarkKind)) return null;
    const base = baseOf(v);
    if (!base) return null;
    return KIND_OF[v.kind as MarkKind](base, v);
  },

  /** A boxed mark's box as it shows, its turn taken (marks.md "Changing a mark": Rotate). */
  shownBox,

  /** How a mark turns: `box` (its angle), `points` (its points turned), or null for a kind left out. */
  turns: (mark: Mark): 'box' | 'points' | null =>
    (TURNS_BY as Partial<Record<MarkKind, 'box' | 'points'>>)[mark.kind] ?? null,

  /** Whether a mark turns by its box, holding an angle. */
  turnsByBox: (mark: Mark): mark is BoxTurningMark => Mark.turns(mark) === 'box',

  /** Whether a mark stands at an angle it holds: one that turns by its box, a Callout, or a glyph. */
  stands: (mark: Mark): mark is StandingMark =>
    Mark.turnsByBox(mark) || STANDING_ONLY.includes(mark.kind),

  /** The smallest upright rectangle holding all of the mark: `[left, bottom, right, top]` in page space. */
  bounds: (mark: Mark): readonly [number, number, number, number] => {
    const flat = pointsAll(mark);
    const xs = flat.filter((_, at) => at % 2 === 0);
    const ys = flat.filter((_, at) => at % 2 === 1);
    return [Math.min(...xs), Math.min(...ys), Math.max(...xs), Math.max(...ys)];
  },
} as const;
