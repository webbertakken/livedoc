// The page as it reads (docs/specs/035-pdf-documents/marks.md "On a page the file turns"): the page turned as its file
// turns it (its `Rotate`, clockwise, a quarter at a time), before any person's own turned view. Reading space is page
// space turned clockwise by that turn about the page box's middle, so on a page the file does not turn it is page space
// itself. A mark made on the page is reckoned as the page reads, then placed standing at the page's turn: upright in its
// own frame, that frame turned anticlockwise by the page's turn, which the file's turn brings back upright. Pure
// geometry; the turn is the file's `Rotate` (`PageInfo.rotation`), never a person's view turns.
import type { PageMatrix, PagePoint } from './engine-contract';
import type { Box } from './mark';
import { MarkTurn } from './mark-turn';
import { PageView } from './page-view';
import { cosSinOf, middleOf, turnedBounds, turnedPoint } from './turn-geometry';

/** How far the file turns a page, clockwise, in degrees. */
export type PageTurn = 0 | 90 | 180 | 270;

/** A page as it reads: its box in page space and the file's turn of it. */
export type PageReading = { readonly page: Box; readonly turn: PageTurn };

const QUARTERS: readonly PageTurn[] = [0, 90, 180, 270];

export const PageReading = {
  /** The page `page` turned `turn` clockwise by its file; a turn that is not a whole quarter reads as none. */
  of: (page: Box, turn: number): PageReading => {
    const whole = ((turn % 360) + 360) % 360;
    return { page, turn: QUARTERS.find((quarter) => quarter === whole) ?? 0 };
  },

  /** The page's box as it reads, about the same middle. */
  box: ({ page, turn }: PageReading): Box => turnedBounds(page, turn),

  /** A page point as the page reads. */
  fromPage: ({ page, turn }: PageReading, point: PagePoint): PagePoint =>
    turn ? turnedPoint(point, middleOf(page), -turn) : point,

  /** A point as the page reads, on the page as the file has it. */
  toPage: ({ page, turn }: PageReading, point: PagePoint): PagePoint =>
    turn ? turnedPoint(point, middleOf(page), turn) : point,

  /** A box of the page as the file has it, as the page reads it: its bounds turned. */
  boxAsRead: (reading: PageReading, box: Box): Box => {
    if (!reading.turn) return box;
    const { x, y } = PageReading.fromPage(reading, middleOf(box));
    const sideways = reading.turn % 180 !== 0;
    const halfWide = (sideways ? box[3] - box[1] : box[2] - box[0]) / 2;
    const halfHigh = (sideways ? box[2] - box[0] : box[3] - box[1]) / 2;
    return [x - halfWide, y - halfHigh, x + halfWide, y + halfHigh];
  },

  /** A box as the page reads, on the page as the file has it: its bounds turned back. */
  boxOnPage: (reading: PageReading, box: Box): Box => {
    if (!reading.turn) return box;
    const placed = PageReading.placed(reading, box);
    return turnedBounds(placed.rect, placed.turn);
  },

  /**
   * A box as the page reads placed on the page: the upright box of a mark standing at the page's turn, the same size,
   * about the middle the box as read falls on, and that turn; the box itself on a page the file does not turn.
   */
  placed: (reading: PageReading, box: Box): { readonly rect: Box; readonly turn?: number } => {
    if (!reading.turn) return { rect: box };
    const { x, y } = PageReading.toPage(reading, middleOf(box));
    const halfWide = (box[2] - box[0]) / 2;
    const halfHigh = (box[3] - box[1]) / 2;
    return {
      rect: [x - halfWide, y - halfHigh, x + halfWide, y + halfHigh],
      turn: reading.turn,
    };
  },

  /** A mark's angle as a page the file turns `pageTurn` reads it: its own less that turn; upright as it reads is none. */
  angleAsRead: (pageTurn: number, turn: number | undefined): number | undefined =>
    MarkTurn.normal((turn ?? 0) - pageTurn),

  /** An angle as a page the file turns `pageTurn` reads given back to the page: that turn added; upright is none. */
  angleOnPage: (pageTurn: number, read: number | undefined): number | undefined =>
    MarkTurn.normal((read ?? 0) + pageTurn),

  /** Reading space to page space as a matrix. */
  matrix: ({ page, turn }: PageReading): PageMatrix => {
    const [cos, sin] = cosSinOf(turn);
    const { x, y } = middleOf(page);
    return [cos, sin, -sin, cos, x - cos * x + sin * y, y - sin * x - cos * y];
  },

  /** The matrix that draws reading space where `view` draws the page: the page's own turn first, then the view's. */
  viewOf: (reading: PageReading, view: PageMatrix): PageMatrix => {
    return reading.turn ? PageView.compose(PageReading.matrix(reading), view) : view;
  },
} as const;
