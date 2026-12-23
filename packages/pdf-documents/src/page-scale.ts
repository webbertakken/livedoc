// A page's content scaled (docs/specs/035-pdf-documents/organising-pages.md "Scaling a page's content"): by one number
// both ways and moved, in the page's own space, so a turned page is scaled as any other. Resize fits the content to a
// new page; a header and footer set shrinks it into the room between its header and its footer (document-tools.md
// "Shrinking the page to make room"), said as the page is shown, so a preview draws it so. Pure.
import type { Box } from './mark';
import { PageBoxes } from './page-boxes';
import { ownPoint, type PageFrame } from './page-frame';

/** How a page's content is scaled: a point (a, b) of it goes to (scale·a + x, scale·b + y). */
export type PageScale = {
  readonly scale: number;
  readonly x: number;
  readonly y: number;
  /** The page's new sheet and crop box; null where the page keeps its boxes. */
  readonly box: Box | null;
};

/** A page's content made smaller within the page as shown: its scale, and how far in from the left and the top. */
export type PageShrink = { readonly scale: number; readonly left: number; readonly top: number };

/** The page at `page`, by its place in the order, and how its content is scaled. */
export type PageScaled = { readonly page: number; readonly to: PageScale };

/** How near, in points and as a share, a scaled page is taken as unchanged: under what any reader draws. */
const SAME_PT = 0.01;
const SAME_SCALE = 1e-5;

/** A scale as the file holds it: six places, under a hundredth of a point across the largest page. */
const placed = (scale: number): number => Math.round(scale * 1e6) / 1e6;

export const PageScale = {
  /**
   * The content shown within `shown` at its largest on a page of `size` (as shown at `turn`, in points), centred; null
   * where a side is out of a page's bounds.
   */
  fit: (shown: Box, size: readonly [number, number], turn: PageFrame['turn']): PageScale | null => {
    const box = PageBoxes.resized(shown, size, turn);
    if (!box) return null;
    const scale = placed(
      Math.min(
        (box[2] - box[0]) / (shown[2] - shown[0]),
        (box[3] - box[1]) / (shown[3] - shown[1]),
      ),
    );
    // The new page is centred on the old one: the middle stays where it is.
    return {
      scale,
      x: ((shown[0] + shown[2]) / 2) * (1 - scale),
      y: ((shown[1] + shown[3]) / 2) * (1 - scale),
      box,
    };
  },
  /** A page's content shrunk as `shrink` says of the page as shown, the page keeping its boxes. */
  shrunk: (frame: PageFrame, shrink: PageShrink): PageScale => {
    const scale = placed(shrink.scale);
    const [, height] = PageScale.shownSize(frame);
    // The bottom left of the page as shown, and where it goes.
    const from = ownPoint(frame, 0, 0);
    const to = ownPoint(frame, shrink.left, height - shrink.top - shrink.scale * height);
    return { scale, x: to.x - scale * from.x, y: to.y - scale * from.y, box: null };
  },
  /** A page's width and height as it is shown. */
  shownSize: ({ box, turn }: PageFrame): readonly [number, number] => {
    const across = box[2] - box[0];
    const down = box[3] - box[1];
    return turn === 90 || turn === 270 ? [down, across] : [across, down];
  },
  /** Whether a page shown within `shown` would come out as it is. */
  changesNothing: ({ scale, box }: PageScale, shown: Box): boolean =>
    Math.abs(scale - 1) < SAME_SCALE &&
    (box === null || box.every((side, at) => Math.abs(side - shown[at]!) < SAME_PT)),
  /** Where a point of the page goes. */
  point: ({ scale, x, y }: PageScale, [a, b]: readonly [number, number]): [number, number] => [
    scale * a + x,
    scale * b + y,
  ],
  /** Where a box of the page goes, its corners in the order they came. */
  boxTo: (to: PageScale, [left, bottom, right, top]: Box): Box => [
    ...PageScale.point(to, [left, bottom]),
    ...PageScale.point(to, [right, top]),
  ],
} as const;
