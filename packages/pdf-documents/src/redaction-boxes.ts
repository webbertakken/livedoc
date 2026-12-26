// Boxes and outlines on a page, as redactions are measured by them (docs/specs/035-pdf-documents/
// redaction-and-protection.md "What applying does to the content"). Pure geometry.
import type { PageMatrix } from './engine-contract';
import type { Box } from './mark';
import { PageView } from './page-view';
import type { CutOutline } from './redaction-cut';

/** A box that holds all of any page. */
export const EVERYWHERE: Box = [-Infinity, -Infinity, Infinity, Infinity];

/** A box's outline carried by a matrix. */
export const corners = (box: Box, matrix: PageMatrix): CutOutline => ({
  points: [
    { x: box[0], y: box[1] },
    { x: box[2], y: box[1] },
    { x: box[2], y: box[3] },
    { x: box[0], y: box[3] },
  ].map((point) => PageView.toView(matrix, point)),
  closed: true,
});

/** The box round all the outlines. */
export const boundsOf = (outlines: readonly CutOutline[]): Box => {
  const box: [number, number, number, number] = [Infinity, Infinity, -Infinity, -Infinity];
  for (const { points } of outlines)
    for (const { x, y } of points) {
      box[0] = Math.min(box[0], x);
      box[1] = Math.min(box[1], y);
      box[2] = Math.max(box[2], x);
      box[3] = Math.max(box[3], y);
    }
  return box;
};

/** A box reaching further by so much on every side. */
export const wider = ([left, bottom, right, top]: Box, by: number): Box => [
  left - by,
  bottom - by,
  right + by,
  top + by,
];
/** What of the boxes lies within another; the boxes themselves for none. */
export const sharedWith = (boxes: readonly Box[], other: Box | null): Box[] =>
  boxes.flatMap((box) => {
    const both = other ? shared(box, other) : box;
    return both ? [both] : [];
  });
export const meets = (a: Box, b: Box): boolean => shared(a, b) !== null;
export const holds = (outer: Box, inner: Box): boolean =>
  outer[0] <= inner[0] && outer[1] <= inner[1] && outer[2] >= inner[2] && outer[3] >= inner[3];

export const around = (a: Box, b: Box): Box => [
  Math.min(a[0], b[0]),
  Math.min(a[1], b[1]),
  Math.max(a[2], b[2]),
  Math.max(a[3], b[3]),
];

/** Closer than this, in points, two numbers of a file are the same. */
const SAME = 1e-3;

/** Whether an outline is an upright box on the page, its first point said again at its end or not. */
export const isUpright = ({ points }: CutOutline): boolean => {
  const corner = points.filter((point, at) => {
    const before = points[(at + points.length - 1) % points.length]!;
    return Math.abs(point.x - before.x) > SAME || Math.abs(point.y - before.y) > SAME;
  });
  return (
    corner.length === 4 &&
    corner.every((point, at) => {
      const next = corner[(at + 1) % 4]!;
      return Math.abs(point.x - next.x) < SAME !== Math.abs(point.y - next.y) < SAME;
    })
  );
};

/** The bounds of a box carried by a matrix; one without an end stays without. */
export const boundsUnder = (box: Box, matrix: PageMatrix): Box =>
  box.every(Number.isFinite) ? boundsOf([corners(box, matrix)]) : EVERYWHERE;

/** What two boxes share; null where they share no area. */
export function shared(a: Box, b: Box): Box | null {
  const both: Box = [
    Math.max(a[0], b[0]),
    Math.max(a[1], b[1]),
    Math.min(a[2], b[2]),
    Math.min(a[3], b[3]),
  ];
  return both[0] < both[2] && both[1] < both[3] ? both : null;
}

/** The most boxes told apart: a background cut round some redactions, seen through a clip cut round them too. */
const BOXES_TOLD_APART = 64;

/** The upright boxes outlines are, each within each of `open`; none where one is no such box, or two share ground. */
export function boxesApart(outlines: readonly CutOutline[], open: readonly Box[]): Box[] {
  if (outlines.length > BOXES_TOLD_APART || !outlines.every(isUpright)) return [];
  const boxes = outlines.map((outline) => boundsOf([outline]));
  // Two that share ground may leave it unpainted.
  const overlap = boxes.some((a, at) => boxes.slice(at + 1).some((b) => meets(wider(a, -SAME), b)));
  const apart = overlap ? [] : open.flatMap((each) => sharedWith(boxes, each));
  return apart.length > BOXES_TOLD_APART ? [] : apart;
}
