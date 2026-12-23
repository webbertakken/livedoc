// The page as it is shown (docs/specs/035-pdf-documents/document-tools.md "Where a set stands on a page"): its crop box
// in its own space and its turn, and where a point of the page as shown stands in that space. Pure: what is placed by
// the page's edges (headers, watermarks, backgrounds, a page shrunk) is placed through here.
import type { Box } from './mark';

/** The page as shown: its crop box in its own space, and its turn clockwise. */
export type PageFrame = { readonly box: Box; readonly turn: 0 | 90 | 180 | 270 };

/** Where a point of the page as shown, from its bottom left, stands in the page's own space. */
export function ownPoint({ box, turn }: PageFrame, x: number, y: number): { x: number; y: number } {
  const [left, bottom, right, top] = box;
  switch (turn) {
    case 90:
      return { x: right - y, y: bottom + x };
    case 180:
      return { x: right - x, y: top - y };
    case 270:
      return { x: left + y, y: top - x };
    default:
      return { x: left + x, y: bottom + y };
  }
}

/** The turn a box takes, anticlockwise, to read upright on a page turned `turn` clockwise; none where upright. */
export const turnOf = (turn: PageFrame['turn']): number | undefined =>
  turn === 0 ? undefined : turn === 270 ? -90 : turn;
