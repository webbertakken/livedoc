// How a replaced page's new content is drawn (docs/specs/035-pdf-documents/organising-pages.md "Deleting, extracting
// and replacing"): the other page as it is shown, within its box at its turn, or a picture, fitted to the page as it
// is shown, as large as fits whole, centred and upright, its shape kept. Pure: the matrix from the content's own space
// into the page's, as `cm` takes it.
import type { PageMatrix } from './engine-contract';
import type { Box } from './mark';
import type { PageTurn } from './page-reading';
import { PageView } from './page-view';

/** A box and the turn it is shown at. */
export type Shown = { readonly box: Box; readonly turn: PageTurn };

const turned = (turn: PageTurn) => turn === 90 || turn === 270;

/** Turns a box of `width` × `height` at the origin as shown at `turn`: clockwise, as a page's `Rotate`. */
function showing(turn: PageTurn, width: number, height: number): PageMatrix {
  if (turn === 90) return [0, -1, 1, 0, 0, width];
  if (turn === 180) return [-1, 0, 0, -1, width, height];
  if (turn === 270) return [0, 1, -1, 0, height, 0];
  return [1, 0, 0, 1, 0, 0];
}

/** What `showing` undoes: the shown box back into the page's own space, at the origin. */
function unshowing(turn: PageTurn, width: number, height: number): PageMatrix {
  if (turn === 90) return [0, 1, -1, 0, width, 0];
  if (turn === 180) return [-1, 0, 0, -1, width, height];
  if (turn === 270) return [0, -1, 1, 0, 0, height];
  return [1, 0, 0, 1, 0, 0];
}

const steps = (...matrices: PageMatrix[]): PageMatrix =>
  matrices.reduce((inner, outer) => PageView.compose(inner, outer));

export const ContentFit = {
  /** The matrix that draws `source`'s box, as shown, fitted to `target`'s box as shown. */
  matrix: (source: Shown, target: Shown): PageMatrix => {
    const [sx0, sy0, sx1, sy1] = source.box;
    const [tx0, ty0, tx1, ty1] = target.box;
    const [sw, sh] = [sx1 - sx0, sy1 - sy0];
    const [tw, th] = [tx1 - tx0, ty1 - ty0];
    const [shownSw, shownSh] = turned(source.turn) ? [sh, sw] : [sw, sh];
    const [shownTw, shownTh] = turned(target.turn) ? [th, tw] : [tw, th];
    const scale = Math.min(shownTw / shownSw, shownTh / shownSh);
    return steps(
      [1, 0, 0, 1, -sx0, -sy0],
      showing(source.turn, sw, sh),
      [scale, 0, 0, scale, (shownTw - shownSw * scale) / 2, (shownTh - shownSh * scale) / 2],
      unshowing(target.turn, tw, th),
      [1, 0, 0, 1, tx0, ty0],
    );
  },
  /** The matrix that draws a picture, its unit square, fitted to `target` at its pixels' shape. */
  picture: (size: { readonly width: number; readonly height: number }, target: Shown): PageMatrix =>
    steps(
      [size.width, 0, 0, size.height, 0, 0],
      ContentFit.matrix({ box: [0, 0, size.width, size.height], turn: 0 }, target),
    ),
} as const;
