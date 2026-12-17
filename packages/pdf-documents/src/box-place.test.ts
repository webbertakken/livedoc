import { describe, expect, it } from 'vitest';
import { BoxPlace } from './box-place';
import { outOfFrame } from './text-fragment';
import type { TextBoxShape } from './text-box-shape';
import type { TextFragment } from './text-fragment';
import { PDF_TEXT_BOX_MIN_WIDTH_PT } from './text-format';

// editing-text.md "Boxes as objects": a box's place is part of its format; the box as measured is turned about its
// middle as read, then moved.

const SHAPE: TextBoxShape = {
  angle: 0,
  left: 100,
  width: 200,
  indent: 0,
  firstBaseline: 500,
  leading: 14,
  align: 'left',
  size: 12,
};
const MIDDLE = { x: 200, y: 490 };

const startOf = (shape: TextBoxShape) =>
  outOfFrame({ x: shape.left, y: shape.firstBaseline }, shape.angle);

const fragment = (rect: [number, number, number, number]): TextFragment => ({
  at: 0,
  text: 'a',
  size: 12,
  font: '',
  mcid: -1,
  readable: true,
  spaced: false,
  angle: 0,
  rect,
  baseline: rect[1],
});

describe('BoxPlace', () => {
  it('finds a box’s middle from its corners, and from its fragments as read', () => {
    expect(
      BoxPlace.middle([
        { x: 0, y: 0 },
        { x: 10, y: 0 },
        { x: 10, y: 4 },
        { x: 0, y: 4 },
      ]),
    ).toEqual({ x: 5, y: 2 });
    expect(BoxPlace.middleOf([fragment([0, 0, 10, 4]), fragment([0, -14, 6, -10])], 0)).toEqual({
      x: 5,
      y: -5,
    });
  });

  it('keeps the measured shape where the format holds no place, but a width', () => {
    expect(BoxPlace.shape(SHAPE, MIDDLE, undefined)).toEqual(SHAPE);
    expect(BoxPlace.shape(SHAPE, MIDDLE, { align: 'right', width: 120 })).toEqual({
      ...SHAPE,
      width: 120,
    });
  });

  it('moves a box across and up its page', () => {
    const placed = BoxPlace.shape(SHAPE, MIDDLE, { moveX: 30, moveY: -40 });
    expect(placed).toEqual({ ...SHAPE, left: 130, firstBaseline: 460 });
  });

  it('turns a box about its middle as read, then moves it', () => {
    const placed = BoxPlace.shape(SHAPE, MIDDLE, { turn: 90, moveX: 5 });
    expect(placed.angle).toBe(90);
    // The start of its first line, 100 left of and 10 above the middle, is turned a quarter: 100 below and 10 left.
    const start = startOf(placed);
    expect(start.x).toBeCloseTo(200 - 10 + 5, 3);
    expect(start.y).toBeCloseTo(490 - 100, 3);
    expect(placed.width).toBe(200);
  });

  it('adds a move to the format’s own', () => {
    expect(BoxPlace.moved({ moveX: 3 }, { x: 2, y: -1 })).toEqual({ moveX: 5, moveY: -1 });
    expect(BoxPlace.moved({ moveX: 3, align: 'right' }, { x: -3, y: 0 })).toEqual({
      align: 'right',
    });
  });

  it('sizes a box by its right side, never under its narrowest', () => {
    expect(BoxPlace.sized(undefined, SHAPE, 'right', 40)).toEqual({ width: 240 });
    expect(BoxPlace.sized(undefined, SHAPE, 'right', -500)).toEqual({
      width: PDF_TEXT_BOX_MIN_WIDTH_PT,
    });
  });

  it('sizes a box by its left side, moving it so its right side stays', () => {
    const format = BoxPlace.sized(undefined, SHAPE, 'left', 50);
    expect(format).toEqual({ width: 150, moveX: 50 });
    const placed = BoxPlace.shape(SHAPE, MIDDLE, format);
    expect(placed.left + placed.width).toBe(SHAPE.left + SHAPE.width);
  });

  it('sizes a turned box along its own lines', () => {
    const turned = { ...SHAPE, angle: 90 };
    const format = BoxPlace.sized({ turn: 90 }, turned, 'left', 20);
    expect(format).toEqual({ turn: 90, width: 180, moveY: 20 });
  });

  it('snaps the rotate handle’s angle to 15°, the box’s top towards the pointer', () => {
    expect(BoxPlace.handleAngle({ x: 0, y: 0 }, { x: 0, y: 50 })).toBe(0);
    expect(BoxPlace.handleAngle({ x: 0, y: 0 }, { x: -50, y: 2 })).toBe(90);
    expect(BoxPlace.handleAngle({ x: 0, y: 0 }, { x: 50, y: 46 })).toBe(-45);
    expect(BoxPlace.snap(22)).toBe(15);
    expect(BoxPlace.snap(23)).toBe(30);
  });

  it('turns a box to an angle from the one it was read at; back to it is no turn', () => {
    expect(BoxPlace.turnedTo(undefined, 0, -45)).toEqual({ turn: -45 });
    expect(BoxPlace.turnedTo({ turn: 30 }, 90, 90)).toBeUndefined();
    expect(BoxPlace.turnedTo(undefined, 90, -90)).toEqual({ turn: 180 });
  });

  it('turns a moved box about its own middle', () => {
    expect(BoxPlace.pivot(MIDDLE, { moveX: 10, moveY: -5 })).toEqual({ x: 210, y: 485 });
    expect(BoxPlace.pivot(MIDDLE, undefined)).toEqual(MIDDLE);
  });
});
