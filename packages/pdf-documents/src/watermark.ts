// Watermarks (docs/specs/035-pdf-documents/document-tools.md "A watermark"): what one Add makes, its source (words in a
// look, a picture, or a page of a PDF), turn, opacity, place, behind or in front and pages, kept as a `document` entry
// by its id; and where a text watermark stands on a page, as an added text box's look and format (a picture's or a
// page's is watermark-sheet.ts). Pure: the surface, the engine and the bake each read a watermark through here, so
// every one of them draws it alike.
import { isBlobKey, type BlobKey } from '@livedoc/document';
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
import { CustomStamp, type StampPicture } from './custom-stamp';
import {
  PDF_MAX_PAGES,
  PDF_PICTURE_MAX_SIDE_PX,
  PDF_WATERMARK_DEFAULT_OPACITY,
  PDF_WATERMARK_DEFAULT_SCALE,
  PDF_WATERMARK_MAX_FITTED_SIZE_PT,
  PDF_WATERMARK_DEFAULT_SIZE_PT,
  PDF_WATERMARK_MAX_CHARS,
  PDF_WATERMARK_MAX_NAME_CHARS,
  PDF_WATERMARK_MAX_OFFSET_PT,
  PDF_WATERMARK_MAX_SCALE,
  PDF_WATERMARK_MAX_SIZE_PT,
  PDF_WATERMARK_MIN_SCALE,
  PDF_WATERMARK_MIN_SIZE_PT,
} from './limits';
import { PDF_TEXT_SINGLE_LEADING } from './text-box-shape';
import { BoxFormat, PDF_TEXT_DEFAULT_FAMILY, type BoxFormat as Format } from './text-format';
import { MarkFonts } from './mark-fonts';

/** A picture's or a page's scale: a whole percentage of the page as shown, or of its own size. */
export type WatermarkScale = { readonly percent: number; readonly relative?: true };

/** A text watermark's source: its words in a look, sized relative to the page where its scale says so. */
export type WatermarkText = {
  readonly text: string;
  readonly font: string;
  readonly size: number;
  readonly colour: string;
  /** Relative to the page: its size fitted to a share of the page; its own `size` where absent. */
  readonly scale?: WatermarkScale & { readonly relative: true };
};

/** A picture watermark's source: the picture, as an added picture names one, its file's name, and its scale. */
export type WatermarkPicture = {
  readonly picture: StampPicture;
  readonly name: string;
  readonly scale: WatermarkScale;
};

/** A page watermark's source: a PDF's blob, its page from 0, its file's name, and its scale. */
export type WatermarkPage = {
  readonly file: BlobKey;
  readonly index: number;
  readonly name: string;
  readonly scale: WatermarkScale;
};

/** What a watermark draws: words, a picture, or a page of a PDF. */
export type WatermarkSource = WatermarkText | WatermarkPicture | WatermarkPage;

/** A picture or a page: drawn as one form, a sheet, wherever it stands (document-tools.md "A watermark in the file"). */
export type WatermarkSheetSource = WatermarkPicture | WatermarkPage;

/** What every watermark holds besides its source. */
export type WatermarkPlacing = {
  /** Degrees anticlockwise as the page is read, from -180 to 180. */
  readonly turn: number;
  /** A whole percentage, from 0 to 100. */
  readonly opacity: number;
  /** How far its middle stands from the page's, right and up, in points. */
  readonly offset: readonly [right: number, up: number];
  /** Drawn before the page's own content, so the page covers it; in front where absent. */
  readonly behind?: true;
  /** Not printed: shown on screen only. Printed where absent. */
  readonly print?: false;
  /** Not shown on screen: printed only. Shown where absent. */
  readonly screen?: false;
  readonly pages: HeaderFooterPages;
  /** When it was first added, in milliseconds: the watermarks stand in this order. */
  readonly added: number;
};

/** A watermark, as its entry holds it. */
export type WatermarkSet = WatermarkSource & WatermarkPlacing;

/** What a page is drawn for: the screen, or a print. */
export type WatermarkIntent = 'screen' | 'print';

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

/** A text watermark, as its entry holds it. */
export type WatermarkTextSet = WatermarkText & WatermarkPlacing;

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
// How much wider than its widest line a box fitted past the page is made.
const WIDEST_ROOM = 1.05;
const ID = /^[A-Za-z0-9_-]{1,64}$/;
const COLOUR = /^#[0-9a-f]{6}$/;

const familyOf = (value: unknown): string | null =>
  value === PDF_TEXT_DEFAULT_FAMILY ? value : MarkFonts.of(value);

const isWhole = (value: unknown, min: number, max: number): value is number =>
  Number.isInteger(value) && within(value, min, max);

const isName = (value: unknown): value is string =>
  typeof value === 'string' && value.trim() !== '' && value.length <= PDF_WATERMARK_MAX_NAME_CHARS;

function scaleOf(value: unknown): WatermarkScale | null {
  if (!isRecord(value)) return null;
  const { percent, relative } = value;
  if (!isWhole(percent, PDF_WATERMARK_MIN_SCALE, PDF_WATERMARK_MAX_SCALE)) return null;
  if (relative !== undefined && relative !== true) return null;
  return relative ? { percent, relative } : { percent };
}

/** The source a value holds, within its limits; null where it holds none, or more than one. */
function sourceOf(value: Record<string, unknown>): WatermarkSource | null {
  const { text, size, colour, picture, file } = value;
  const kinds = [text, picture, file].filter((each) => each !== undefined).length;
  if (kinds !== 1) return null;
  if (text !== undefined) {
    const font = familyOf(value.font);
    if (!font) return null;
    if (typeof text !== 'string' || text.length > PDF_WATERMARK_MAX_CHARS || text.trim() === '')
      return null;
    if (!within(size, PDF_WATERMARK_MIN_SIZE_PT, PDF_WATERMARK_MAX_SIZE_PT)) return null;
    if (typeof colour !== 'string' || !COLOUR.test(colour)) return null;
    if (value.scale === undefined) return { text, font, size, colour };
    const fitted = scaleOf(value.scale);
    return fitted?.relative
      ? { text, font, size, colour, scale: { ...fitted, relative: true } }
      : null;
  }
  return sheetSourceOf(value);
}

/**
 * The picture or page a value holds, with its name and scale, within their limits; null where it holds neither, or
 * both. A background's picture or page is read here too (document-tools.md "A background").
 */
export function sheetSourceOf(value: Record<string, unknown>): WatermarkSheetSource | null {
  const { picture, file, index, name } = value;
  if ((picture === undefined) === (file === undefined)) return null;
  const scale = scaleOf(value.scale);
  if (!scale || !isName(name)) return null;
  if (picture !== undefined) {
    const read = CustomStamp.picture(picture, PDF_PICTURE_MAX_SIDE_PX);
    return read ? { picture: read, name, scale } : null;
  }
  if (!isBlobKey(file) || !isWhole(index, 0, PDF_MAX_PAGES - 1)) return null;
  return { file, index, name, scale };
}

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
    const { turn, opacity, offset, behind, print, screen, added } = value;
    const source = sourceOf(value);
    const pages = pagesOf(value.pages);
    if (!source || !pages) return null;
    if (!isWhole(turn, -180, 180) || !isWhole(opacity, 0, 100)) return null;
    if (!Array.isArray(offset) || offset.length !== 2) return null;
    const [right, up] = offset as unknown[];
    const most = PDF_WATERMARK_MAX_OFFSET_PT;
    if (!within(right, -most, most) || !within(up, -most, most)) return null;
    if (behind !== undefined && behind !== true) return null;
    if (print !== undefined && print !== false) return null;
    if (screen !== undefined && screen !== false) return null;
    // Shown somewhere: never both unticked.
    if (print === false && screen === false) return null;
    if (!within(added, 0, Number.MAX_SAFE_INTEGER)) return null;
    return {
      ...source,
      turn,
      opacity,
      offset: [right, up],
      ...(behind ? { behind } : {}),
      ...(print === false ? { print } : {}),
      ...(screen === false ? { screen } : {}),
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
  defaults: (font: string): Omit<WatermarkTextSet, 'text' | 'added'> => ({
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
  /** A new picture's or page's scale: relative to the page, at its default share. */
  defaultScale: (): WatermarkScale => ({ percent: PDF_WATERMARK_DEFAULT_SCALE, relative: true }),
  /** Whether a watermark is drawn for `intent`: on screen, or in a print. */
  shownFor: (set: WatermarkPlacing, intent: WatermarkIntent): boolean =>
    intent === 'print' ? set.print !== false : set.screen !== false,
  /** Whether a watermark is shown only when printing, or only on screen: drawn in optional content of its own. */
  isLayered: (set: WatermarkPlacing): boolean => set.print === false || set.screen === false,
  /** Whether a watermark is words. */
  isText: (set: WatermarkSet): set is WatermarkTextSet => 'text' in set,
  /** The picture or page a watermark draws as a sheet; null for words. */
  sheetOf: (set: WatermarkSet): (WatermarkSheetSource & WatermarkPlacing) | null =>
    'text' in set ? null : set,
  /** The blob a picture or page watermark takes; null for words. */
  blobOf: (set: WatermarkSet): BlobKey | null =>
    'picture' in set ? set.picture.key : 'file' in set ? set.file : null,
  /** A watermark named on one line: by its words ("DRAFT"), its picture's file, or its PDF's and page. */
  named: (set: WatermarkSet): string =>
    'text' in set
      ? set.text.replace(/\s+/g, ' ').trim()
      : 'file' in set
        ? `${set.name}, page ${set.index + 1}`
        : set.name,
  /**
   * A watermark as it is drawn on a page framed `frame`: an added text box, its lines centred, as wide as the frame's
   * diagonal so a line breaks only where it could not fit the page however turned, and at least as wide as its
   * `widest` line, so words fitted past the page break none; its words' middle at the frame's middle moved by its
   * offset, turned about that middle, and turned again to read upright as the page is shown.
   */
  placed: (set: WatermarkTextSet, frame: HeaderFooterFrame, widest = 0): PlacedWatermark => {
    const [left, bottom, right, top] = frame.box;
    const sideways = frame.turn === 90 || frame.turn === 270;
    const width = sideways ? top - bottom : right - left;
    const height = sideways ? right - left : top - bottom;
    // A margin past the widest line: its glyphs' bearings reach past its measure.
    const span = Math.max(Math.hypot(width, height), widest * WIDEST_ROOM);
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
  /**
   * The size a text watermark's words are drawn at on a page framed `frame`: its own, or, relative to the page, the
   * size at which its lines, `measured` at its own size, fit its share of the frame as shown, held within its limits.
   */
  fittedSize: (
    set: WatermarkTextSet,
    frame: HeaderFooterFrame,
    measured: { readonly width: number; readonly height: number },
  ): number => {
    if (!set.scale || measured.width <= 0 || measured.height <= 0) return set.size;
    const [left, bottom, right, top] = frame.box;
    const sideways = frame.turn === 90 || frame.turn === 270;
    const width = sideways ? top - bottom : right - left;
    const height = sideways ? right - left : top - bottom;
    const share = set.scale.percent / 100;
    const fitted = set.size * share * Math.min(width / measured.width, height / measured.height);
    return Math.min(Math.max(fitted, PDF_WATERMARK_MIN_SIZE_PT), PDF_WATERMARK_MAX_FITTED_SIZE_PT);
  },
  /** Whether a watermark stands on the page numbered `page` of `pages`, as a header and footer set's pages say. */
  standsOn: HeaderFooter.standsOn,
} as const;
