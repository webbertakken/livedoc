// A text box moved, resized or turned by a gesture (docs/specs/035-pdf-documents/editing-text.md "Boxes as objects"): a
// drag of its edge moves it, of a side handle moves that side, of its rotate handle turns it about its middle, snapped;
// each gives the format the box is written with and the outline shown while the drag lasts. And where a box's handles
// stand over the page. Pure geometry: page space in, page and view space out.
import {
  BoxPlace,
  outOfFrame,
  PageView,
  turnedPoint,
  type BoxFormat,
  type PageMatrix,
  type PagePoint,
  type TextBox,
} from '@livedoc/pdf-documents';

/** What a gesture changes: the box's place, a side, or its angle. */
export type TextBoxGesture = 'move' | 'left' | 'right' | 'rotate';

type Corners = TextBox['corners'];

/** A box as a gesture starts on it: as read, as it shows now, and its format. */
export type TextBoxGeometry = {
  /** Its corners and its angle as the page was read: what it turns about and from. */
  readonly read: Pick<TextBox, 'corners' | 'angle'>;
  /** Its corners as it shows now. */
  readonly corners: Corners;
  /** Its angle and its width as it is laid out now. */
  readonly angle: number;
  readonly width: number;
  readonly format: BoxFormat | undefined;
};

/** A gesture's outcome so far: the format to write, and the outline to show, in page space. */
export type TextBoxDraft = {
  readonly format: BoxFormat | undefined;
  readonly corners: Corners;
};

const plus = (point: PagePoint, by: PagePoint): PagePoint => ({
  x: point.x + by.x,
  y: point.y + by.y,
});
const times = (point: PagePoint, by: number): PagePoint => ({ x: point.x * by, y: point.y * by });
const between = (one: PagePoint, other: PagePoint): PagePoint => ({
  x: (one.x + other.x) / 2,
  y: (one.y + other.y) / 2,
});
const each = (corners: Corners, of: (corner: PagePoint, at: number) => PagePoint): Corners =>
  corners.map(of) as unknown as Corners;

/** The draft of a gesture from `from` to `to` on the page. */
export function draftOf(
  gesture: TextBoxGesture,
  box: TextBoxGeometry,
  from: PagePoint,
  to: PagePoint,
): TextBoxDraft {
  if (gesture === 'move') {
    const by = { x: to.x - from.x, y: to.y - from.y };
    return {
      format: BoxPlace.moved(box.format, by),
      corners: each(box.corners, (c) => plus(c, by)),
    };
  }
  if (gesture === 'rotate') {
    const pivot = BoxPlace.pivot(BoxPlace.middle(box.read.corners), box.format);
    const angle = BoxPlace.handleAngle(pivot, to);
    return {
      format: BoxPlace.turnedTo(box.format, box.read.angle, angle),
      corners: each(box.corners, (c) => turnedPoint(c, pivot, angle - box.angle)),
    };
  }
  const way = outOfFrame({ x: 1, y: 0 }, box.angle);
  const along = (to.x - from.x) * way.x + (to.y - from.y) * way.y;
  const format = BoxPlace.sized(box.format, box, gesture, along);
  const grown = times(way, (format?.width ?? box.width) - box.width);
  // Bottom left, bottom right, top right, top left: the right side is the second and the third.
  const moves = gesture === 'right' ? [1, 2] : [0, 3];
  const by = gesture === 'right' ? grown : times(grown, -1);
  return {
    format,
    corners: each(box.corners, (c, at) => (moves.includes(at) ? plus(c, by) : c)),
  };
}

/** Where a box's handles stand in view space: its sides' middles, and the rotate handle's foot and way up. */
export type TextBoxHandlePlaces = {
  readonly left: PagePoint;
  readonly right: PagePoint;
  /** The middle of its top, and the way up from its bottom as it shows, one view unit long. */
  readonly top: PagePoint;
  readonly up: PagePoint;
};

export function handlePlacesOf(corners: Corners, matrix: PageMatrix): TextBoxHandlePlaces {
  const view = corners.map((corner) => PageView.toView(matrix, corner));
  const [bottomLeft, bottomRight, topRight, topLeft] = view as [
    PagePoint,
    PagePoint,
    PagePoint,
    PagePoint,
  ];
  const top = between(topLeft, topRight);
  const bottom = between(bottomLeft, bottomRight);
  const length = Math.hypot(top.x - bottom.x, top.y - bottom.y) || 1;
  return {
    left: between(bottomLeft, topLeft),
    right: between(bottomRight, topRight),
    top,
    up: { x: (top.x - bottom.x) / length, y: (top.y - bottom.y) / length },
  };
}
