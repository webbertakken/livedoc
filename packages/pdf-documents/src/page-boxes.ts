// A page's boxes (docs/specs/035-pdf-documents/live-editing-and-storage.md "A page's own changes"; organising-pages.md
// "Rotating, cropping and resizing"): its sheet (media box), set by a resize, and its crop, trim, bleed and art boxes, each `[left, bottom, right, top]` in
// points in the page's own space, checked as they arrive since they come from other people's browsers; and the margins
// a box leaves of the page's sheet (its media box), as the page is shown, its turn applied. Pure.
import { PDF_MAX_COORDINATE, PDF_MAX_PAGE_POINTS, PDF_MIN_PAGE_POINTS } from './limits';
import type { Box } from './mark';

/** The boxes Crop pages sets (organising-pages.md "Rotating, cropping and resizing": Advanced). */
export const PAGE_BOX_KINDS = ['crop', 'trim', 'bleed', 'art'] as const;
export type PageBoxKind = (typeof PAGE_BOX_KINDS)[number];

/** Every box a page's entry may hold: its sheet, set by a resize, and the boxes Crop pages sets. */
export const PAGE_BOXES_HELD = ['media', ...PAGE_BOX_KINDS] as const;
export type PageBoxHeld = (typeof PAGE_BOXES_HELD)[number];

/** The boxes a page's entry sets, each in place of the file's own. */
export type PageBoxSet = Partial<Record<PageBoxHeld, Box>>;

/** How far a box stands in from each edge of the sheet as shown, in points. */
export type PageMargins = {
  readonly top: number;
  readonly bottom: number;
  readonly left: number;
  readonly right: number;
};

type Turn = 0 | 90 | 180 | 270;

// The margins from the sheet's own edges: left, bottom, right and top in the page's space, unturned.
type OwnMargins = readonly [left: number, bottom: number, right: number, top: number];

const isCoordinate = (value: unknown): value is number =>
  typeof value === 'number' && Number.isFinite(value) && Math.abs(value) <= PDF_MAX_COORDINATE;

const isSide = (side: number): boolean =>
  side >= PDF_MIN_PAGE_POINTS && side <= PDF_MAX_PAGE_POINTS;

/** Each own edge shown where, by turn: a page turned clockwise shows its left edge at the top. */
function shown([left, bottom, right, top]: OwnMargins, turn: Turn): PageMargins {
  if (turn === 90) return { top: left, right: top, bottom: right, left: bottom };
  if (turn === 180) return { top: bottom, right: left, bottom: top, left: right };
  if (turn === 270) return { top: right, right: bottom, bottom: left, left: top };
  return { top, right, bottom, left };
}

function own({ top, right, bottom, left }: PageMargins, turn: Turn): OwnMargins {
  if (turn === 90) return [top, left, bottom, right];
  if (turn === 180) return [right, top, left, bottom];
  if (turn === 270) return [bottom, right, top, left];
  return [left, bottom, right, top];
}

export const PageBoxes = {
  /** The box an entry's property holds; null where it holds none. */
  parse: (value: unknown): Box | null => {
    if (!Array.isArray(value) || value.length !== 4 || !value.every(isCoordinate)) return null;
    const [left, bottom, right, top] = value as [number, number, number, number];
    return isSide(right - left) && isSide(top - bottom) ? [left, bottom, right, top] : null;
  },
  /** Every box a page's entry sets, those that are none left out. */
  parseSet: (entry: Readonly<Record<string, unknown>>): PageBoxSet => {
    const set: Partial<Record<PageBoxHeld, Box>> = {};
    for (const kind of PAGE_BOXES_HELD) {
      const box = PageBoxes.parse(entry[kind]);
      if (box) set[kind] = box;
    }
    return set;
  },
  /** How far `box` stands in from each edge of `sheet`, as the page is shown at `turn`. */
  marginsOf: (sheet: Box, box: Box, turn: Turn): PageMargins =>
    shown([box[0] - sheet[0], box[1] - sheet[1], sheet[2] - box[2], sheet[3] - box[3]], turn),
  /** The box `margins` leave of `sheet`, shown at `turn`; null where it would be narrower than a page may be. */
  boxOf: (sheet: Box, margins: PageMargins, turn: Turn): Box | null => {
    const [left, bottom, right, top] = own(margins, turn);
    const box: Box = [sheet[0] + left, sheet[1] + bottom, sheet[2] - right, sheet[3] - top];
    return box[2] - box[0] >= PDF_MIN_PAGE_POINTS && box[3] - box[1] >= PDF_MIN_PAGE_POINTS
      ? box
      : null;
  },
  /**
   * The box of `size` (as shown at `turn`, in points) centred on `around` (organising-pages.md "Rotating, cropping and
   * resizing": Resize); null where a side is out of a page's bounds, or the box out of reach.
   */
  resized: (around: Box, [width, height]: readonly [number, number], turn: Turn): Box | null => {
    const sideways = turn === 90 || turn === 270;
    const [across, down] = sideways ? [height, width] : [width, height];
    const x = (around[0] + around[2]) / 2;
    const y = (around[1] + around[3]) / 2;
    return PageBoxes.parse([x - across / 2, y - down / 2, x + across / 2, y + down / 2]);
  },
  /** Whether two boxes, either absent, are the same. */
  same: (a: Box | undefined, b: Box | undefined): boolean =>
    a === b || (a !== undefined && b !== undefined && a.every((value, at) => value === b[at])),
} as const;
