// Where a tiling pattern's cell stands under redactions (docs/specs/035-pdf-documents/redaction-and-protection.md "What
// applying does to the content"). A cell is painted again every step across what it fills, so what of it lies under a
// box is found by moving the box back by as many steps: under the cell as it stands first, each box is where one of its
// repeats meets it. Pure geometry: boxes on the page, a cell in its pattern's space.
import type { PageMatrix } from './engine-contract';
import type { Box } from './mark';
import { boundsUnder, shared } from './redaction-boxes';
import { PageView } from './page-view';

/** A cell: its box and its steps in the pattern's space, and the matrix that carries that space onto the page. */
export type PatternCell = {
  readonly box: Box;
  readonly xStep: number;
  readonly yStep: number;
  readonly matrix: PageMatrix;
};

const moved = ([left, bottom, right, top]: Box, x: number, y: number): Box => [
  left + x,
  bottom + y,
  right + x,
  top + y,
];

type Steps = { readonly i: readonly [number, number]; readonly j: readonly [number, number] };

/** The first and last repeat, across and up, that may meet a box on the page. */
function stepsOver({ box, xStep, yStep, matrix }: PatternCell, over: Box): Steps | null {
  const back = PageView.undone(matrix);
  const [across, up] = [Math.abs(xStep), Math.abs(yStep)];
  if (!back || !(across > 0) || !(up > 0)) return null;
  const [left, bottom, right, top] = boundsUnder(over, back);
  return {
    i: [Math.floor((left - box[2]) / across), Math.ceil((right - box[0]) / across)],
    j: [Math.floor((bottom - box[3]) / up), Math.ceil((top - box[1]) / up)],
  };
}

const countOf = ({ i, j }: Steps): number => (i[1] - i[0] + 1) * (j[1] - j[0] + 1);

/** Each repeat's move on the page. */
function* movesOf({ xStep, yStep, matrix }: PatternCell, { i, j }: Steps) {
  const [a, b, c, d] = matrix;
  for (let column = i[0]; column <= i[1]; column += 1)
    for (let row = j[0]; row <= j[1]; row += 1) {
      const [x, y] = [column * Math.abs(xStep), row * Math.abs(yStep)];
      yield { x: a * x + c * y, y: b * x + d * y };
    }
}

/** The boxes a pattern is known to be painted in whole and seen; and every redaction's box on the page. */
export type Painted = { readonly seen: readonly Box[]; readonly all: readonly Box[] };

/** Repeats looked at for one that shows a part of the cell in the open. */
const LOOKED_AT = 4_096;
/** What a file's numbers round by, in points: a repeat at the very edge of what is painted is seen whole. */
const EDGE = 0.05;

/** Whether `part` of the cell where it stands first is seen in one of its repeats, clear of every box. */
const isShown = (cell: PatternCell, part: Box, { seen, all }: Painted): boolean =>
  seen.some((painted) => isShownIn(cell, part, painted, all));

function isShownIn(cell: PatternCell, part: Box, seen: Box, all: readonly Box[]): boolean {
  const steps = stepsOver(cell, seen);
  if (!steps) return false;
  let looked = 0;
  for (const { x, y } of movesOf(cell, steps)) {
    looked += 1;
    if (looked > LOOKED_AT) return false;
    const there = moved(part, x, y);
    const isPainted =
      there[0] >= seen[0] - EDGE &&
      there[1] >= seen[1] - EDGE &&
      there[2] <= seen[2] + EDGE &&
      there[3] <= seen[3] + EDGE;
    if (isPainted && all.every((box) => !shared(box, there))) return true;
  }
  return false;
}

export const PatternTiles = {
  /**
   * What the boxes hide of a cell, as they lie on it where it stands first: every part of it under one of them that no
   * repeat shows in the open; null where more than `most` repeats meet them.
   */
  hidden: (
    cell: PatternCell,
    boxes: readonly Box[],
    painted: Painted,
    most: number,
  ): Box[] | null => {
    const stands = boundsUnder(cell.box, cell.matrix);
    if (isShown(cell, stands, painted)) return [];
    const hidden: Box[] = [];
    for (const box of boxes) {
      const steps = stepsOver(cell, box);
      if (!steps || countOf(steps) > most) return null;
      for (const { x, y } of movesOf(cell, steps)) {
        const back = moved(box, -x, -y);
        const part = shared(back, stands);
        if (part && !isShown(cell, part, painted)) hidden.push(back);
      }
    }
    return hidden.length > most ? null : hidden;
  },

  /** Whether more than one repeat meets `region`. */
  repeats: (cell: PatternCell, region: Box): boolean => {
    const steps = stepsOver(cell, region);
    if (!steps) return true;
    if (countOf(steps) > 9) return true;
    const stands = boundsUnder(cell.box, cell.matrix);
    let met = 0;
    for (const { x, y } of movesOf(cell, steps)) if (shared(moved(stands, x, y), region)) met += 1;
    return met > 1;
  },
} as const;
