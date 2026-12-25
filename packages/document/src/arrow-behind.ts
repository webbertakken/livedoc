// Arrows routing BEHIND intervening boxes (docs/specs/008-canvas/arrow-route-behind.md).
//
// With several boxes packed together — a parent fanning out to children —
// a straight arrow to a far child draws right over the children in
// between, and reads as though it belongs to the box it crosses. When
// `routeBehind` is on (the default), the renderer masks the line wherever
// it passes over an unrelated box, leaving a clean break a little before
// the box and resuming past it.
//
// This module picks WHICH boxes cut an arrow: those its drawn line really
// comes near. A mask hole over a box the line misses changes nothing on
// screen, yet it is written, read and painted; with one per arrow and box,
// a drawing grows with the square of its tab.
//
// Related but separate: docs/specs/008-canvas/arrow-collision-avoidance.md bows a FRESHLY DRAWN arrow around an
// obstacle. That fires once, at creation, and changes the geometry. This
// is a render-time treatment that never moves the line. An arrow that
// bowed clear at draw time simply never crosses anything, so the two
// don't fight.

import { isContainerKind } from './containment';
import { pointInRect, rectsIntersect, type Rect } from './geometry-primitives';
import { isBoxed, type ArrowElement, type BoxedElement, type Element } from './index';
import { ARROWHEAD_SIZE_PX, arrowheadSizeOf } from './arrow-style';
import { MARKER_LINE_PX } from './finish';
import { pathStretches, stretchReaches, type Stretch } from './path-stretches';
import { createRectTree, type RectTree } from './rect-tree';

// How far the break extends beyond the box, in canvas units. Fixed rather
// than scaled to the box or the stroke: every arrow crossing a given box
// breaks identically, which is what makes a fan of them look deliberate.
// Because it's canvas units, it scales with zoom like everything else.
export const ROUTE_BEHIND_MARGIN = 10;

// How far past half its stroke an arrow's line can show, in canvas units:
// a hand-drawn line strays up to 9 from its path (sketch.ts, marker.ts), the
// selection halo adds 1, and the rest is a pixel of a view zoomed far out.
// A box farther from the line than this cannot change what is seen.
export const ROUTE_BEHIND_REACH = 16;

// An arrowhead is up to one and a half of its size long (an ER end); the
// canvas cuts heads along with the line.
const HEAD_LENGTHS = 1.5;

/** Where an arrow is drawn: its resolved ends in canvas coordinates, and its path. */
export type DrawnLine = {
  from: { x: number; y: number };
  to: { x: number; y: number };
  pathD: string;
};

/** The boxes of a tab that can cut an arrow, by the hole each would punch. */
export type OccluderTree = RectTree<BoxedElement>;

// Is this arrow routing behind? Absent means yes — the default (docs/specs/008-canvas/arrow-route-behind.md),
// so only an explicit `false` opts out.
export function arrowRoutesBehind(arrow: ArrowElement): boolean {
  return arrow.routeBehind !== false;
}

// Which element kinds can cut an arrow.
//
// The exclusions matter more than the inclusions here, because the feature
// is ON by default and a wrong obstacle erases an arrow that should be
// visible:
//   - `frame` shapes are section BACKDROPS. Everything inside a frame sits
//     on top of it by design, so treating one as an obstacle would break
//     every arrow drawn within a section — the single worst failure this
//     feature could have.
//   - `lane` shapes are swimlane backdrops for the same reason: they paint
//     behind everything, and a hand-off arrow crosses lanes by design.
//   - `text` and `annotation` have no fill to hide behind. Breaking a line
//     under a transparent label reads as a rendering fault, not as depth.
//   - freehand / arrows aren't boxes at all (a freehand IS boxed in the
//     element model, so it is excluded by name): ink hides nothing.
//   - a shape with no fill (a whiteboard outline) has nothing to hide
//     behind either, like text.
//   - a path paints a fill only when closed, so an open curve (a drawn or
//     imported line) is ink like freehand; a closed one follows the shape rule.
function isOccluder(el: Element): el is BoxedElement {
  if (!isBoxed(el)) return false;
  if (el.type === 'text' || el.type === 'annotation' || el.type === 'freehand') return false;
  if (el.type === 'path') return el.closed && el.fillColor !== 'transparent';
  if (el.type === 'shape' && el.fillColor === 'transparent') return false;
  return !(el.type === 'shape' && isContainerKind(el.shape));
}

// The arrow's own bounding box, padded by the margin so a box just past an endpoint still registers.
// A curve can bow outside this, which only means a bow that swings wide of every obstacle keeps a
// hole it never touches: invisible either way.
function arrowBounds(
  from: { x: number; y: number },
  to: { x: number; y: number },
  pad: number,
): Rect {
  return {
    x: Math.min(from.x, to.x) - pad,
    y: Math.min(from.y, to.y) - pad,
    width: Math.abs(to.x - from.x) + 2 * pad,
    height: Math.abs(to.y - from.y) + 2 * pad,
  };
}

// Where an arrow's possible occluders sit, for asking the element grid
// (docs/specs/008-canvas/canvas-performance.md): a box can cut the arrow only if its margin-inflated
// hole meets the padded bounds, so its raw box meets the bounds padded by the margin once more.
export function routeBehindQueryRect(
  from: { x: number; y: number },
  to: { x: number; y: number },
): Rect {
  return arrowBounds(from, to, 2 * ROUTE_BEHIND_MARGIN);
}

// The hole a box punches: the box, inflated by the margin.
function holeOf(el: BoxedElement): Rect {
  return {
    x: el.x - ROUTE_BEHIND_MARGIN,
    y: el.y - ROUTE_BEHIND_MARGIN,
    width: el.width + 2 * ROUTE_BEHIND_MARGIN,
    height: el.height + 2 * ROUTE_BEHIND_MARGIN,
  };
}

// One tree per element list, for a render that asks about every arrow of a
// tab: planted on first ask, kept while it is the same list.
const treeCache = new WeakMap<Iterable<Element>, OccluderTree>();
export function occluderTreeFor(elements: Iterable<Element>): OccluderTree {
  let tree = treeCache.get(elements);
  if (!tree) {
    tree = createRectTree([...elements].filter(isOccluder).map((el) => [el, holeOf(el)] as const));
    treeCache.set(elements, tree);
  }
  return tree;
}

// Everywhere an arrow's drawing can show: along its line, and around its heads.
// Null when its path cannot be read.
function drawnStretches(arrow: ArrowElement, { from, to, pathD }: DrawnLine): Stretch[] | null {
  const stroke = Math.max(arrow.strokeWidth ?? 0, MARKER_LINE_PX);
  const line = pathStretches(pathD, stroke / 2 + ROUTE_BEHIND_REACH);
  if (!line) return null;
  const head = HEAD_LENGTHS * ARROWHEAD_SIZE_PX[arrowheadSizeOf(arrow)] * stroke;
  return [...line, { a: from, b: from, reach: head }, { a: to, b: to, reach: head }];
}

// The rects to punch out of an arrow, already inflated by the margin: one for
// each box its drawn line comes near. `boxes` is what may cut it, a tab's
// tree (occluderTreeFor) when many arrows ask, or a list of its neighbours.
export function routeBehindHoles(
  arrow: ArrowElement,
  line: DrawnLine,
  boxes: OccluderTree | Iterable<Element>,
): Rect[] {
  if (!arrowRoutesBehind(arrow)) return [];
  const { from, to } = line;
  const bounds = arrowBounds(from, to, ROUTE_BEHIND_MARGIN);
  const stretches = drawnStretches(arrow, line);
  if (!stretches) console.debug('[route-behind] unreadable path', { arrowId: arrow.id });
  const fromTree = 'along' in boxes;
  const near = !fromTree ? boxes : stretches ? boxes.along(stretches) : boxes.meeting(bounds);

  const holes: Rect[] = [];
  for (const el of near) {
    if (!isOccluder(el)) continue;
    // Never cut the arrow on the elements it connects: the line has to
    // reach their edges, and the arrowhead sits on one of them.
    if (el.id === endpointId(arrow, 'from') || el.id === endpointId(arrow, 'to')) continue;
    const hole = holeOf(el);
    // Test the endpoints against the INFLATED hole, not the raw box. An
    // arrow that stops just short of a box it isn't pinned to (a free
    // endpoint, or a gap left by the anchor) has its endpoint inside the
    // margin ring — and the arrowhead lives at that endpoint, so punching
    // the hole erased the head and left the line running into nothing.
    // Whatever we would cut is exactly what must not contain an endpoint.
    if (pointInRect(hole, from) || pointInRect(hole, to)) continue;
    if (!rectsIntersect(hole, bounds)) continue;
    if (!fromTree && stretches && !stretches.some((s) => stretchReaches(s, hole))) continue;
    holes.push(hole);
  }
  return holes;
}

// The element id an arrow end is pinned to, or null for the ends that
// aren't pinned to one: free points, arrow-to-arrow (docs/specs/008-canvas/arrow-to-arrow.md), and group
// anchors (whose members are covered by the endpoint-containment rule).
function endpointId(arrow: ArrowElement, end: 'from' | 'to'): string | null {
  const a = arrow[end];
  return a.kind === 'pinned' ? a.elementId : null;
}
