// What lies near what, for the checks that ask it of every arrow and every label (docs/specs/024-agents/diagram-lint.md
// LN35): the boxes, the label plates and the arrows' runs, each in a rect tree, so a check costs what it finds and not
// every pair on the tab.

import {
  boundsOfPoints,
  connectorBox,
  createRectTree,
  pathPassesThrough,
  stretchReaches,
  unionRects,
  type ArrowLabelPass,
  type BoxedElement,
  type Element,
  type ElementId,
  type Point,
  type Rect,
} from '@livedoc/document';
import { boxBounds } from './boxes';
import type { DrawableArrow } from './context';

// A long slanted run fills a wide rect it hardly touches, so it is planted in pieces.
const PIECES_PER_RUN = 8;
// A curve is hundreds of short runs, one after the other: so many of them are looked for as one, and told apart only
// where something comes near.
const RUNS_OF_A_CURVE = 12;

export type Run = { of: DrawableArrow; a: Point; b: Point };

export type Neighbours = {
  /** How many neighbours have been looked at so far, over every question. */
  looked: () => number;
  /** The boxes whose bounds meet a rect, in paint order. */
  boxesNear: (rect: Rect) => BoxedElement[];
  /** The boxes a route passes through, but its own ends, in paint order. */
  boxesUnder: (route: readonly Point[], ends: readonly (ElementId | undefined)[]) => BoxedElement[];
  /** The arrows whose label plate meets a rect, in the tab's order. */
  labelledNear: (rect: Rect) => DrawableArrow[];
  /** The runs of arrows that come into a rect, each once, in the tab's order. */
  runsInto: (rect: Rect) => Run[];
};

export type LabelLayout =
  ArrowLabelPass['layouts'] extends ReadonlyMap<string, infer L> ? L : never;

/** The rect a label is printed in. */
export const plateOf = (layout: Pick<LabelLayout, 'center' | 'width' | 'height'>): Rect => ({
  x: layout.center.x - layout.width / 2,
  y: layout.center.y - layout.height / 2,
  width: layout.width,
  height: layout.height,
});

const rectBetween = (a: Point, b: Point): Rect => ({
  x: Math.min(a.x, b.x),
  y: Math.min(a.y, b.y),
  width: Math.abs(a.x - b.x),
  height: Math.abs(a.y - b.y),
});

const along = (a: Point, b: Point, t: number): Point => ({
  x: a.x + (b.x - a.x) * t,
  y: a.y + (b.y - a.y) * t,
});

/** Consecutive points of a route: one run, or a stretch of a curve. */
type Stretch = readonly Point[];

function stretchesOf(route: readonly Point[]): Stretch[] {
  const runs = route.length - 1 < RUNS_OF_A_CURVE ? 1 : RUNS_OF_A_CURVE;
  const out: Stretch[] = [];
  for (let i = 0; i < route.length - 1; i += runs) out.push(route.slice(i, i + runs + 1));
  return out;
}

// The rects a stretch lies in: a curve's one, a slanted run's several.
function rectsOf(stretch: Stretch): Rect[] {
  if (stretch.length !== 2) return [boundsOfPoints(stretch)!];
  const [a, b] = [stretch[0]!, stretch[1]!];
  const slanted = Math.abs(a.x - b.x) >= 1 && Math.abs(a.y - b.y) >= 1;
  const pieces = slanted ? PIECES_PER_RUN : 1;
  return Array.from({ length: pieces }, (_, i) =>
    rectBetween(along(a, b, i / pieces), along(a, b, (i + 1) / pieces)),
  );
}

// A rect no edge of which is missed by a run that only touches it.
const opened = (r: Rect, by = 1): Rect => ({
  x: r.x - by,
  y: r.y - by,
  width: r.width + 2 * by,
  height: r.height + 2 * by,
});

export function neighboursOf(
  visible: readonly Element[],
  boxes: readonly BoxedElement[],
  drawable: readonly DrawableArrow[],
  labels: ArrowLabelPass,
  rotationPad: number,
): Neighbours {
  const boxTree = createRectTree(
    boxes.map((box) => {
      const { x, y, width, height } = connectorBox(box);
      return [box, unionRects([boxBounds(box), { x, y, width, height }])!] as const;
    }),
  );
  const paint = new Map(visible.map((el, i) => [el.id, i]));
  const plates = createRectTree(
    drawable.flatMap((d) => {
      const layout = labels.layouts.get(d.arrow.id);
      return layout ? [[d, opened(plateOf(layout))] as const] : [];
    }),
  );
  const stretches = createRectTree(
    drawable.flatMap((of) =>
      stretchesOf(of.polyline).flatMap((points) => {
        const stretch = { of, points };
        return rectsOf(points).map((rect) => [stretch, opened(rect)] as const);
      }),
    ),
  );
  let looked = 0;
  const seen = <T>(found: T[]): T[] => {
    looked += found.length;
    return found;
  };
  return {
    looked: () => looked,
    boxesNear: (rect) => seen(boxTree.meeting(opened(rect))),
    boxesUnder(route, ends) {
      const own = new Set(ends);
      const under = new Set<BoxedElement>();
      for (const stretch of stretchesOf(route)) {
        const [a, b] = [stretch[0]!, stretch[1]!];
        const near =
          stretch.length === 2
            ? boxTree.along([{ a, b, reach: rotationPad + 1 }])
            : boxTree.meeting(opened(boundsOfPoints(stretch)!, rotationPad + 1));
        looked += stretch.length;
        for (const box of seen(near))
          if (!own.has(box.id) && !under.has(box) && pathPassesThrough(stretch, box))
            under.add(box);
      }
      return [...under].sort((a, b) => paint.get(a.id)! - paint.get(b.id)!);
    },
    labelledNear: (rect) => seen(plates.meeting(rect)),
    runsInto: (rect) =>
      [...new Set(stretches.meeting(opened(rect)))].flatMap(({ of, points }) =>
        seen(points.slice(1).map((b, i) => ({ of, a: points[i]!, b }))).filter(({ a, b }) =>
          stretchReaches({ a, b, reach: 1 }, rect),
        ),
      ),
  };
}
