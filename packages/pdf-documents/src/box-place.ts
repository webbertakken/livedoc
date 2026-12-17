// A text box's place (docs/specs/035-pdf-documents/editing-text.md "Boxes as objects"): how far it is moved across and
// up its page, its width, and how far it is turned anticlockwise about its middle as read, held in its format. The
// box as measured is turned about that middle, then moved, so a moved box turns about its own middle wherever it went.
// And the gestures that change a place: a drag of its edge, of a side handle, of its rotate handle. Pure geometry in
// page space; a box's own frame is its direction's (text-fragment.ts).
import type { PagePoint } from './engine-contract';
import { PDF_ROTATE_SNAP_DEGREES } from './limits';
import { intoFrame, outOfFrame, type TextFragment } from './text-fragment';
import type { TextBoxShape } from './text-box-shape';
import { BoxFormat, PDF_TEXT_BOX_MIN_WIDTH_PT, PDF_TEXT_BOX_PLACE_MAX_PT } from './text-format';
import { turnedPoint } from './turn-geometry';

/** Which side of a box a handle sizes, as it reads. */
export type BoxSide = 'left' | 'right';

const clamp = (value: number, min: number, max: number) => Math.min(max, Math.max(min, value));

export const BoxPlace = {
  /** The middle of a box's corners: what it turns about. */
  middle: (corners: readonly PagePoint[]): PagePoint => ({
    x: corners.reduce((sum, { x }) => sum + x, 0) / corners.length,
    y: corners.reduce((sum, { y }) => sum + y, 0) / corners.length,
  }),

  /** The middle of a box as read from its fragments, all at `angle`: the middle of its corners. */
  middleOf: (fragments: readonly TextFragment[], angle: number): PagePoint => {
    const left = Math.min(...fragments.map(({ rect }) => rect[0]));
    const bottom = Math.min(...fragments.map(({ rect }) => rect[1]));
    const right = Math.max(...fragments.map(({ rect }) => rect[2]));
    const top = Math.max(...fragments.map(({ rect }) => rect[3]));
    return outOfFrame({ x: (left + right) / 2, y: (bottom + top) / 2 }, angle);
  },

  /** The shape a box is laid out in, its place as its format holds it; the measured shape where it holds none. */
  shape: (
    measured: TextBoxShape,
    middle: PagePoint,
    format: BoxFormat | undefined,
  ): TextBoxShape => {
    const width = format?.width ?? measured.width;
    const turn = format?.turn ?? 0;
    const moveX = format?.moveX ?? 0;
    const moveY = format?.moveY ?? 0;
    if (turn === 0 && moveX === 0 && moveY === 0) return { ...measured, width };
    const start = outOfFrame({ x: measured.left, y: measured.firstBaseline }, measured.angle);
    const turned = turnedPoint(start, middle, turn);
    const angle = measured.angle + turn;
    const placed = intoFrame({ x: turned.x + moveX, y: turned.y + moveY }, angle);
    return { ...measured, angle, left: placed.x, firstBaseline: placed.y, width };
  },

  /** The format with the box moved `by` more, in page points. */
  moved: (format: BoxFormat | undefined, by: PagePoint): BoxFormat | undefined =>
    BoxFormat.patch(format, {
      moveX: (format?.moveX ?? 0) + by.x,
      moveY: (format?.moveY ?? 0) + by.y,
    }),

  /**
   * The format with a side of the box, laid out in `shape`, dragged `along` points the way its lines run: the box
   * never under PDF_TEXT_BOX_MIN_WIDTH_PT; its left side moved by moving the box, so its right stays.
   */
  sized: (
    format: BoxFormat | undefined,
    shape: Pick<TextBoxShape, 'width' | 'angle'>,
    side: BoxSide,
    along: number,
  ): BoxFormat | undefined => {
    const width = clamp(
      shape.width + (side === 'right' ? along : -along),
      PDF_TEXT_BOX_MIN_WIDTH_PT,
      PDF_TEXT_BOX_PLACE_MAX_PT,
    );
    const sized = BoxFormat.patch(format, { width });
    return side === 'right'
      ? sized
      : BoxPlace.moved(sized, outOfFrame({ x: shape.width - width, y: 0 }, shape.angle));
  },

  /** An angle taken to the nearest PDF_ROTATE_SNAP_DEGREES. */
  snap: (degrees: number): number =>
    Math.round(degrees / PDF_ROTATE_SNAP_DEGREES) * PDF_ROTATE_SNAP_DEGREES,

  /** The format with the box turned to stand at `angle`, the box as read standing at `read`. */
  turnedTo: (format: BoxFormat | undefined, read: number, angle: number): BoxFormat | undefined =>
    BoxFormat.patch(format, { turn: angle - read }),

  /** The angle the rotate handle asks, dragged to `to`, the box turning about `pivot`: its top towards the pointer. */
  handleAngle: (pivot: PagePoint, to: PagePoint): number =>
    BoxPlace.snap((Math.atan2(to.y - pivot.y, to.x - pivot.x) * 180) / Math.PI - 90),

  /** Where a box turns now: its middle as read, moved as its format moves it. */
  pivot: (middle: PagePoint, format: BoxFormat | undefined): PagePoint => ({
    x: middle.x + (format?.moveX ?? 0),
    y: middle.y + (format?.moveY ?? 0),
  }),
} as const;
