// A picture's or a shape's gestures (docs/specs/035-pdf-documents/objects.md "Placing", "Pictures": Crop): what a drag
// of the object, of one of its handles, of its rotate handle or of a handle in cropping asks of its place, and where
// its handles and its outline as uncut stand on screen. Pure: page
// space in, page space out; view space only for where the handles are drawn.
import {
  BoxPlace,
  OBJECT_HANDLES,
  ObjectPlace,
  PageView,
  type ObjectBounds,
  type ObjectHandle,
  type PageMatrix,
  type PagePoint,
} from '@livedoc/pdf-documents';

/** A drag of an object: of the object itself, of a handle, or of its rotate handle. */
export type ObjectGesture =
  | { readonly kind: 'move' }
  | { readonly kind: 'size'; readonly handle: ObjectHandle }
  | { readonly kind: 'rotate' }
  | { readonly kind: 'crop'; readonly handle: ObjectHandle };

/** How a place changed, as it is counted and logged. */
export type ObjectPlaceChange = 'moved' | 'resized' | 'rotated' | 'flipped' | 'cropped';

/** What each gesture changes. */
export const GESTURE_CHANGES: Readonly<Record<ObjectGesture['kind'], ObjectPlaceChange>> = {
  move: 'moved',
  size: 'resized',
  rotate: 'rotated',
  crop: 'cropped',
};

/** The place a drag from `from` to `to` on the page asks; `free` (⇧) frees a corner's proportions. */
export function placeOfDrag(
  gesture: ObjectGesture,
  place: ObjectPlace | undefined,
  bounds: ObjectBounds,
  from: PagePoint,
  to: PagePoint,
  free: boolean,
): ObjectPlace {
  const by = { x: to.x - from.x, y: to.y - from.y };
  if (gesture.kind === 'move') return ObjectPlace.moved(place, by);
  if (gesture.kind === 'size') return ObjectPlace.sized(place, bounds, gesture.handle, by, free);
  if (gesture.kind === 'crop') return ObjectPlace.cropped(place, bounds, gesture.handle, by);
  return ObjectPlace.turnedTo(place, BoxPlace.handleAngle(ObjectPlace.pivot(place, bounds), to));
}

/** A handle as it is drawn: which it is, where it stands in view space, and its cursor. */
export type ObjectHandleShown = {
  readonly handle: ObjectHandle;
  readonly at: PagePoint;
  readonly cursor: string;
};

const CURSORS: Readonly<Record<string, string>> = {
  '-1,1': 'nwse-resize',
  '1,-1': 'nwse-resize',
  '1,1': 'nesw-resize',
  '-1,-1': 'nesw-resize',
  '0,1': 'ns-resize',
  '0,-1': 'ns-resize',
  '1,0': 'ew-resize',
  '-1,0': 'ew-resize',
};

/**
 * Where an object's handles stand in view space as its place puts it, and the rotate handle's foot (its top side's
 * middle) and knob, `gap` view units beyond it, away from its middle.
 */
export function objectHandlePlaces(
  place: ObjectPlace | undefined,
  bounds: ObjectBounds,
  matrix: PageMatrix,
  gap: number,
): { handles: ObjectHandleShown[]; foot: PagePoint; knob: PagePoint } {
  const [left, bottom, right, top] = ObjectPlace.box(place, bounds);
  const placed = ObjectPlace.matrix(place, bounds);
  const middle = { x: (left + right) / 2, y: (bottom + top) / 2 };
  const view = (handle: { x: number; y: number }) =>
    PageView.toView(
      matrix,
      PageView.toView(placed, {
        x: middle.x + (handle.x * (right - left)) / 2,
        y: middle.y + (handle.y * (top - bottom)) / 2,
      }),
    );
  const handles = OBJECT_HANDLES.map((handle) => ({
    handle,
    at: view(handle),
    cursor: CURSORS[`${handle.x},${handle.y}`]!,
  }));
  const centre = view({ x: 0, y: 0 });
  const foot = view({ x: 0, y: 1 });
  // Away from the middle; for a flat object, square to its length, up the screen.
  const along = view({ x: 1, y: 0 });
  const away =
    Math.hypot(foot.x - centre.x, foot.y - centre.y) > 1e-6
      ? { x: foot.x - centre.x, y: foot.y - centre.y }
      : { x: along.y - centre.y, y: -(along.x - centre.x) };
  const length = Math.hypot(away.x, away.y) || 1;
  return {
    handles,
    foot,
    knob: { x: foot.x + (away.x / length) * gap, y: foot.y + (away.y / length) * gap },
  };
}

/** The object's outline as uncut where its place puts it, in page space: its bounds as read, from the bottom left. */
export function uncutCorners(place: ObjectPlace | undefined, bounds: ObjectBounds): PagePoint[] {
  const placed = ObjectPlace.matrix(place, bounds);
  const [left, bottom, right, top] = bounds;
  return [
    { x: left, y: bottom },
    { x: right, y: bottom },
    { x: right, y: top },
    { x: left, y: top },
  ].map((corner) => PageView.toView(placed, corner));
}

/**
 * The side handle an arrow key cuts in cropping (objects.md "Pictures": Crop): of `handles` in view space, the side
 * one furthest the way `arrow` points on screen from the object's middle.
 */
export function sideToward(
  handles: readonly ObjectHandleShown[],
  arrow: PagePoint,
): ObjectHandleShown | null {
  const sides = handles.filter(({ handle }) => handle.x === 0 || handle.y === 0);
  if (sides.length === 0) return null;
  const middle = {
    x: sides.reduce((sum, { at }) => sum + at.x, 0) / sides.length,
    y: sides.reduce((sum, { at }) => sum + at.y, 0) / sides.length,
  };
  const reach = ({ at }: ObjectHandleShown) =>
    (at.x - middle.x) * arrow.x + (at.y - middle.y) * arrow.y;
  return sides.reduce((best, each) => (reach(each) > reach(best) ? each : best));
}

/** How far `point` is from the segment `a` to `b`. */
function distanceTo(a: PagePoint, b: PagePoint, point: PagePoint): number {
  const dx = b.x - a.x;
  const dy = b.y - a.y;
  const length = dx * dx + dy * dy;
  const t =
    length === 0
      ? 0
      : Math.max(0, Math.min(1, ((point.x - a.x) * dx + (point.y - a.y) * dy) / length));
  return Math.hypot(point.x - (a.x + t * dx), point.y - (a.y + t * dy));
}

/**
 * Whether `point` lies within the convex outline `corners`, either way round, or within `reach` of it: a flat
 * outline, a line's, is reached along its length only.
 */
export function reachesOutline(
  corners: readonly PagePoint[],
  point: PagePoint,
  reach: number,
): boolean {
  let sign = 0;
  let inside = true;
  for (let at = 0; at < corners.length; at += 1) {
    const a = corners[at]!;
    const b = corners[(at + 1) % corners.length]!;
    const cross = (b.x - a.x) * (point.y - a.y) - (b.y - a.y) * (point.x - a.x);
    if (cross === 0) continue;
    if (sign === 0) sign = Math.sign(cross);
    else if (Math.sign(cross) !== sign) inside = false;
  }
  if (inside && sign !== 0) return true;
  return corners.some(
    (a, at) => distanceTo(a, corners[(at + 1) % corners.length]!, point) <= reach,
  );
}

/** A rectangle drawn by a drag, in view space: its two opposite corners, either way round. */
export type DragRectangle = { readonly from: PagePoint; readonly to: PagePoint };

/**
 * Whether an outline touches a rectangle drawn by a drag (objects.md "Several selected"), both in view space: no line
 * across which they lie apart, of the rectangle's sides or of the outline's, since both are convex.
 */
export function touchesRectangle(
  outline: readonly PagePoint[],
  { from, to }: DragRectangle,
): boolean {
  if (outline.length === 0) return false;
  const corners = [
    { x: Math.min(from.x, to.x), y: Math.min(from.y, to.y) },
    { x: Math.max(from.x, to.x), y: Math.min(from.y, to.y) },
    { x: Math.max(from.x, to.x), y: Math.max(from.y, to.y) },
    { x: Math.min(from.x, to.x), y: Math.max(from.y, to.y) },
  ];
  const axes = [
    { x: 1, y: 0 },
    { x: 0, y: 1 },
    ...outline.map((point, at) => {
      const next = outline[(at + 1) % outline.length]!;
      return { x: point.y - next.y, y: next.x - point.x };
    }),
  ];
  return axes.every((axis) => {
    const along = (points: readonly PagePoint[]) =>
      points.map(({ x, y }) => x * axis.x + y * axis.y);
    const [shape, rectangle] = [along(outline), along(corners)];
    return (
      Math.max(...shape) >= Math.min(...rectangle) && Math.max(...rectangle) >= Math.min(...shape)
    );
  });
}
