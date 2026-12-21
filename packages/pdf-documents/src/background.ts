// Backgrounds (docs/specs/035-pdf-documents/document-tools.md "A background"): at most one a document, drawn behind
// everything; its source a colour filling the page as shown, or a picture or a page of a PDF placed as a watermark's,
// with its turn, opacity, place and pages, kept as a `document` entry by its id. Pure: the surface, the engine and the
// bake each read a background through here.
import type { BlobKey } from '@livedoc/document';
import { HeaderFooter, isRecord, pagesOf, within } from './header-footer';
import { PDF_BACKGROUND_DEFAULT_COLOUR, PDF_WATERMARK_MAX_OFFSET_PT } from './limits';
import {
  sheetSourceOf,
  type WatermarkPage,
  type WatermarkPicture,
  type WatermarkPlacing,
} from './watermark';
import type { SheetWatermark } from './watermark-sheet';

/** A colour background's source: it fills the page. */
export type BackgroundColour = { readonly colour: string };

/** What a background draws: a colour, a picture, or a page of a PDF. */
export type BackgroundSource = BackgroundColour | WatermarkPicture | WatermarkPage;

/** What every background holds besides its source: a watermark's placing, always behind, shown everywhere. */
export type BackgroundPlacing = Omit<WatermarkPlacing, 'behind' | 'print' | 'screen'>;

/** A background, as its entry holds it. */
export type BackgroundSet = BackgroundSource & BackgroundPlacing;

/** A background's id: the one it was written under in the stored file, or a fresh one; or `BACKGROUND_OTHERS`. */
export type BackgroundId = string;

/** A background's entry: the background, or one of the stored file taken out. */
export type BackgroundEntry = BackgroundSet | { readonly removed: true };

/** A background standing in the document, by its id. */
export type ShownBackground = { readonly id: BackgroundId; readonly set: BackgroundSet };

/** The backgrounds the stored file keeps, by id, and how many of its entries were no background. */
export type BackgroundsRead = {
  readonly sets: ReadonlyMap<BackgroundId, BackgroundSet>;
  readonly unreadable: number;
};

/** The id under which another program's background is taken out: no background's id. */
export const BACKGROUND_OTHERS = '*';

const PREFIX = 'background:';
const ID = /^[A-Za-z0-9_-]{1,64}$/;
const COLOUR = /^#[0-9a-f]{6}$/;

const isWhole = (value: unknown, min: number, max: number): value is number =>
  Number.isInteger(value) && within(value, min, max);

export const Background = {
  /** The `document` entry's key of a background. */
  keyOf: (id: BackgroundId): string => `${PREFIX}${id}`,
  /** The background's id an entry's key names; null for any other key. */
  idOfKey: (key: string): BackgroundId | null => {
    if (!key.startsWith(PREFIX)) return null;
    const id = key.slice(PREFIX.length);
    return ID.test(id) || id === BACKGROUND_OTHERS ? id : null;
  },
  /** Whether a value is a background's id. */
  isId: (value: unknown): value is BackgroundId => typeof value === 'string' && ID.test(value),
  /** A fresh id for a background added now. */
  fresh: (): BackgroundId => crypto.randomUUID(),
  /** The background a value holds, within its limits; null where it is none. */
  parse: (value: unknown): BackgroundSet | null => {
    if (!isRecord(value)) return null;
    const { colour, turn, opacity, offset, added } = value;
    const source: BackgroundSource | null =
      colour === undefined
        ? sheetSourceOf(value)
        : typeof colour === 'string' &&
            COLOUR.test(colour) &&
            value.picture === undefined &&
            value.file === undefined
          ? { colour }
          : null;
    const pages = pagesOf(value.pages);
    if (!source || !pages) return null;
    if (!isWhole(turn, -180, 180) || !isWhole(opacity, 0, 100)) return null;
    if (!Array.isArray(offset) || offset.length !== 2) return null;
    const [right, up] = offset as unknown[];
    const most = PDF_WATERMARK_MAX_OFFSET_PT;
    if (!within(right, -most, most) || !within(up, -most, most)) return null;
    if (!within(added, 0, Number.MAX_SAFE_INTEGER)) return null;
    return { ...source, turn, opacity, offset: [right, up], pages, added };
  },
  /** A background's entry under `id`: the background, one of the stored file taken out, or null; another program's
   *  is only ever taken out. */
  parseEntry: (id: BackgroundId, value: unknown): BackgroundEntry | null =>
    isRecord(value) && value.removed === true && Object.keys(value).length === 1
      ? { removed: true }
      : id === BACKGROUND_OTHERS
        ? null
        : Background.parse(value),
  /** A new background before anything is chosen: the defaults of "A background". */
  defaults: (): Omit<BackgroundColour & BackgroundPlacing, 'added'> => ({
    colour: PDF_BACKGROUND_DEFAULT_COLOUR,
    turn: 0,
    opacity: 100,
    offset: [0, 0],
    pages: {},
  }),
  /** The backgrounds standing: the stored file's, each in place of its entry where one changed or removed it, and
   *  those added; in the order first added. */
  shown: (
    file: ReadonlyMap<BackgroundId, BackgroundSet>,
    entries: ReadonlyMap<BackgroundId, BackgroundEntry>,
  ): ShownBackground[] => {
    const shown: ShownBackground[] = [];
    for (const id of new Set([...file.keys(), ...entries.keys()])) {
      const entry = entries.get(id) ?? file.get(id);
      if (entry && !('removed' in entry)) shown.push({ id, set: entry });
    }
    return shown.sort((a, b) => a.set.added - b.set.added || (a.id < b.id ? -1 : 1));
  },
  /** A background named on one line: its colour, its picture's file, or its PDF's and page. */
  named: (set: BackgroundSet): string =>
    'colour' in set ? set.colour : 'file' in set ? `${set.name}, page ${set.index + 1}` : set.name,
  /** The blob a picture or page background takes; null for a colour. */
  blobOf: (set: BackgroundSet): BlobKey | null =>
    'picture' in set ? set.picture.key : 'file' in set ? set.file : null,
  /** A picture or page background as the sheet it is drawn from, behind; null for a colour. */
  sheetOf: (set: BackgroundSet): SheetWatermark | null =>
    'colour' in set ? null : { ...set, behind: true },
  /** Whether a background stands on the page numbered `page` of `pages`, as a set's pages say. */
  standsOn: HeaderFooter.standsOn,
} as const;
