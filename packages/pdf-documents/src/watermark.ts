// Watermarks (docs/specs/035-pdf-documents/document-tools.md "A watermark"): what one Add makes, its words, look, turn,
// opacity, place, behind or in front and pages, kept as a `document` entry by its id; and where it stands on a page,
// as an added text box's look and format. Pure: the surface, the engine and the bake each read a watermark through
// here, so every one of them draws it alike.
import { ADDED_LOOK, type AddedTextBoxLook } from './added-text-box';
import { PDF_TEXT_ASCENT_EM, PDF_TEXT_DESCENT_EM } from './box-layout';
import type { BoxText } from './box-text';
import {
  HeaderFooter,
  isRecord,
  ownPoint,
  pagesOf,
  turnOf,
  within,
  type HeaderFooterFrame,
  type HeaderFooterPages,
} from './header-footer';
import {
  PDF_WATERMARK_DEFAULT_OPACITY,
  PDF_WATERMARK_DEFAULT_SIZE_PT,
  PDF_WATERMARK_MAX_CHARS,
  PDF_WATERMARK_MAX_OFFSET_PT,
  PDF_WATERMARK_MAX_SIZE_PT,
  PDF_WATERMARK_MIN_SIZE_PT,
} from './limits';
import { PDF_TEXT_SINGLE_LEADING } from './text-box-shape';
import { BoxFormat, PDF_TEXT_DEFAULT_FAMILY, type BoxFormat as Format } from './text-format';
import { MarkFonts } from './mark-fonts';

/** A watermark, as its entry holds it. */
export type WatermarkSet = {
  readonly text: string;
  readonly font: string;
  readonly size: number;
  readonly colour: string;
  /** Degrees anticlockwise as the page is read, from -180 to 180. */
  readonly turn: number;
  /** A whole percentage, from 0 to 100. */
  readonly opacity: number;
  /** How far its middle stands from the page's, right and up, in points. */
  readonly offset: readonly [right: number, up: number];
  /** Drawn before the page's own content, so the page covers it; in front where absent. */
  readonly behind?: true;
  readonly pages: HeaderFooterPages;
  /** When it was first added, in milliseconds: the watermarks stand in this order. */
  readonly added: number;
};

/** A watermark's id: the one it was written under in the stored file, or a fresh one; or `WATERMARK_OTHERS`. */
export type WatermarkId = string;

/** A watermark's entry: the watermark, or one of the stored file taken out. */
export type WatermarkEntry = WatermarkSet | { readonly removed: true };

/** A watermark standing in the document, by its id. */
export type ShownWatermark = { readonly id: WatermarkId; readonly set: WatermarkSet };

/** The watermarks the stored file keeps, by id, and how many of its entries were no watermark. */
export type WatermarksRead = {
  readonly sets: ReadonlyMap<WatermarkId, WatermarkSet>;
  readonly unreadable: number;
};

/** A watermark as it is drawn on a page: an added box's look, words and format, its opacity and whether behind. */
export type PlacedWatermark = {
  readonly look: AddedTextBoxLook;
  readonly text: BoxText;
  readonly format: Format;
  /** From 0 to 1. */
  readonly opacity: number;
  readonly behind: boolean;
};

/**
 * The id under which every watermark another program added is taken out, together (document-tools.md "A watermark in
 * the file"): no watermark's id, so no watermark is ever taken for them.
 */
export const WATERMARK_OTHERS = '*';

const PREFIX = 'watermark:';
const ID = /^[A-Za-z0-9_-]{1,64}$/;
const COLOUR = /^#[0-9a-f]{6}$/;

const familyOf = (value: unknown): string | null =>
  value === PDF_TEXT_DEFAULT_FAMILY ? value : MarkFonts.of(value);

const isWhole = (value: unknown, min: number, max: number): value is number =>
  Number.isInteger(value) && within(value, min, max);

export const Watermark = {
  /** The `document` entry's key of a watermark. */
  keyOf: (id: WatermarkId): string => `${PREFIX}${id}`,
  /** The watermark's id an entry's key names; null for any other key. */
  idOfKey: (key: string): WatermarkId | null => {
    if (!key.startsWith(PREFIX)) return null;
    const id = key.slice(PREFIX.length);
    return ID.test(id) || id === WATERMARK_OTHERS ? id : null;
  },
  /** Whether a value is a watermark's id. */
  isId: (value: unknown): value is WatermarkId => typeof value === 'string' && ID.test(value),
  /** A fresh id for a watermark added now. */
  fresh: (): WatermarkId => crypto.randomUUID(),
  /** The watermark a value holds, within its limits; null where it is none. */
  parse: (value: unknown): WatermarkSet | null => {
    if (!isRecord(value)) return null;
    const { text, size, colour, turn, opacity, offset, behind, added } = value;
    const font = familyOf(value.font);
    const pages = pagesOf(value.pages);
    if (!font || !pages) return null;
    if (typeof text !== 'string' || text.length > PDF_WATERMARK_MAX_CHARS || text.trim() === '')
      return null;
    if (!within(size, PDF_WATERMARK_MIN_SIZE_PT, PDF_WATERMARK_MAX_SIZE_PT)) return null;
    if (typeof colour !== 'string' || !COLOUR.test(colour)) return null;
    if (!isWhole(turn, -180, 180) || !isWhole(opacity, 0, 100)) return null;
    if (!Array.isArray(offset) || offset.length !== 2) return null;
    const [right, up] = offset as unknown[];
    const most = PDF_WATERMARK_MAX_OFFSET_PT;
    if (!within(right, -most, most) || !within(up, -most, most)) return null;
    if (behind !== undefined && behind !== true) return null;
    if (!within(added, 0, Number.MAX_SAFE_INTEGER)) return null;
    return {
      text,
      font,
      size,
      colour,
      turn,
      opacity,
      offset: [right, up],
      ...(behind ? { behind } : {}),
      pages,
      added,
    };
  },
  /**
   * A watermark's entry under `id`: the watermark, one of the stored file taken out, or null where it is neither;
   * another program's, under `WATERMARK_OTHERS`, is only ever taken out.
   */
  parseEntry: (id: WatermarkId, value: unknown): WatermarkEntry | null =>
    isRecord(value) && value.removed === true && Object.keys(value).length === 1
      ? { removed: true }
      : id === WATERMARK_OTHERS
        ? null
        : Watermark.parse(value),
  /** A new watermark before anything is chosen: the defaults of "A watermark". */
  defaults: (font: string): Omit<WatermarkSet, 'text' | 'added'> => ({
    font,
    size: PDF_WATERMARK_DEFAULT_SIZE_PT,
    colour: '#000000',
    turn: 45,
    opacity: PDF_WATERMARK_DEFAULT_OPACITY,
    offset: [0, 0],
    pages: {},
  }),
  /**
   * The watermarks standing: the stored file's, by its ids, each in place of its entry where one changed or removed
   * it, and those added; in the order they were first added, then by id.
   */
  shown: (
    file: ReadonlyMap<WatermarkId, WatermarkSet>,
    entries: ReadonlyMap<WatermarkId, WatermarkEntry>,
  ): ShownWatermark[] => {
    const shown: ShownWatermark[] = [];
    for (const id of new Set([...file.keys(), ...entries.keys()])) {
      const entry = entries.get(id) ?? file.get(id);
      if (entry && !('removed' in entry)) shown.push({ id, set: entry });
    }
    return shown.sort((a, b) => a.set.added - b.set.added || (a.id < b.id ? -1 : 1));
  },
  /** A watermark named by its words, on one line: "DRAFT". */
  named: (set: WatermarkSet): string => set.text.replace(/\s+/g, ' ').trim(),
  /**
   * A watermark as it is drawn on a page framed `frame`: an added text box, its lines centred, as wide as the frame's
   * diagonal so a line breaks only where it could not fit the page however turned; its words' middle at the frame's
   * middle moved by its offset, turned about that middle, and turned again to read upright as the page is shown.
   */
  placed: (set: WatermarkSet, frame: HeaderFooterFrame): PlacedWatermark => {
    const [left, bottom, right, top] = frame.box;
    const sideways = frame.turn === 90 || frame.turn === 270;
    const width = sideways ? top - bottom : right - left;
    const height = sideways ? right - left : top - bottom;
    const span = Math.hypot(width, height);
    const { size } = set;
    const lines = set.text.split('\n').length;
    // The first line's middle stands half the lines' height above the words' middle, turned with them.
    const lift = ((lines - 1) * size * PDF_TEXT_SINGLE_LEADING) / 2;
    const radians = (set.turn * Math.PI) / 180;
    const target = { x: width / 2 + set.offset[0], y: height / 2 + set.offset[1] };
    const middle = ownPoint(
      frame,
      target.x - lift * Math.sin(radians),
      target.y + lift * Math.cos(radians),
    );
    const rise = ((PDF_TEXT_ASCENT_EM - PDF_TEXT_DESCENT_EM) * size) / 2;
    const turn = BoxFormat.normalTurn(set.turn + (turnOf(frame.turn) ?? 0));
    return {
      look: {
        at: { x: middle.x - span / 2, y: middle.y - rise },
        width: span,
        size,
        font: set.font,
      },
      text: [{ text: set.text, look: ADDED_LOOK, format: { colour: set.colour } }],
      format: { align: 'centre', ...(turn === 0 ? {} : { turn }) },
      opacity: set.opacity / 100,
      behind: set.behind === true,
    };
  },
  /** Whether a watermark stands on the page numbered `page` of `pages`, as a header and footer set's pages say. */
  standsOn: HeaderFooter.standsOn,
} as const;
