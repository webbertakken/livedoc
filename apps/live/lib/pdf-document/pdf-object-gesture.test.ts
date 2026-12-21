import { describe, expect, it } from 'vitest';
import type { ObjectBounds, PageMatrix } from '@livedoc/pdf-documents';
import {
  objectHandlePlaces,
  placeOfDrag,
  reachesOutline,
  sideToward,
  touchesRectangle,
  uncutCorners,
} from './pdf-object-gesture';

// objects.md "Placing": what a drag asks of an object's place, and where its handles stand.
const BOUNDS: ObjectBounds = [100, 200, 200, 250];
// A letter page drawn upright at one view unit a point: y runs down the view.
const MATRIX: PageMatrix = [1, 0, 0, -1, 0, 792];

describe('an object’s gestures', () => {
  it('moves by the drag, sizes by a handle and turns by the rotate handle, snapped', () => {
    const from = { x: 150, y: 225 };
    expect(
      placeOfDrag({ kind: 'move' }, undefined, BOUNDS, from, { x: 160, y: 205 }, false),
    ).toEqual({ moveX: 10, moveY: -20 });
    expect(
      placeOfDrag(
        { kind: 'size', handle: { x: 1, y: 0 } },
        undefined,
        BOUNDS,
        from,
        { x: 200, y: 0 },
        false,
      ),
    ).toEqual({ scaleX: 1.5, moveX: 25 });
    // Left of its middle: its top towards the pointer is a quarter turn anticlockwise.
    expect(
      placeOfDrag({ kind: 'rotate' }, undefined, BOUNDS, from, { x: 50, y: 226 }, false),
    ).toEqual({
      turn: 90,
    });
  });

  it('stands its handles on its outline and the rotate handle a gap above its top', () => {
    const { handles, foot, knob } = objectHandlePlaces(undefined, BOUNDS, MATRIX, 24);
    expect(handles).toHaveLength(8);
    expect(handles[0]).toEqual({
      handle: { x: -1, y: 1 },
      at: { x: 100, y: 542 },
      cursor: 'nwse-resize',
    });
    expect(foot).toEqual({ x: 150, y: 542 });
    expect(knob).toEqual({ x: 150, y: 518 });
  });

  it('stands a flat object’s rotate handle square to its length', () => {
    const { foot, knob } = objectHandlePlaces(undefined, [0, 100, 100, 100], MATRIX, 10);
    expect(Math.hypot(knob.x - foot.x, knob.y - foot.y)).toBeCloseTo(10);
    expect(knob.x).toBeCloseTo(foot.x);
  });

  it('reaches inside an outline, near its edge, and along a line only', () => {
    const square = [
      { x: 0, y: 0 },
      { x: 10, y: 0 },
      { x: 10, y: 10 },
      { x: 0, y: 10 },
    ];
    expect(reachesOutline(square, { x: 5, y: 5 }, 0)).toBe(true);
    expect(reachesOutline(square, { x: 12, y: 5 }, 3)).toBe(true);
    expect(reachesOutline(square, { x: 15, y: 5 }, 3)).toBe(false);
    const line = [
      { x: 0, y: 0 },
      { x: 10, y: 0 },
      { x: 10, y: 0 },
      { x: 0, y: 0 },
    ];
    expect(reachesOutline(line, { x: 5, y: 2 }, 3)).toBe(true);
    expect(reachesOutline(line, { x: 5, y: 5 }, 3)).toBe(false);
  });

  // objects.md "Pictures": Crop.
  it('cuts a side in cropping, its handles on what is left, its outline as uncut its bounds', () => {
    const from = { x: 100, y: 225 };
    const place = placeOfDrag(
      { kind: 'crop', handle: { x: -1, y: 0 } },
      undefined,
      BOUNDS,
      from,
      { x: 125, y: 225 },
      false,
    );
    expect(place).toEqual({ cropLeft: 0.25 });
    const { handles } = objectHandlePlaces(place, BOUNDS, MATRIX, 24);
    expect(handles.find(({ handle }) => handle.x === -1 && handle.y === 0)!.at).toEqual({
      x: 125,
      y: 567,
    });
    expect(uncutCorners(place, BOUNDS)[0]).toEqual({ x: 100, y: 200 });
  });

  it('finds the side an arrow points to on screen', () => {
    const { handles } = objectHandlePlaces({ turn: 90 }, BOUNDS, MATRIX, 24);
    // Turned a quarter anticlockwise, the object's top faces left on screen.
    expect(sideToward(handles, { x: -1, y: 0 })!.handle).toEqual({ x: 0, y: 1 });
    expect(sideToward([], { x: 1, y: 0 })).toBeNull();
  });
});

// objects.md "Several selected": a rectangle drawn from where no object is selects every object it touches.
describe('touchesRectangle', () => {
  const SQUARE = [
    { x: 10, y: 10 },
    { x: 20, y: 10 },
    { x: 20, y: 20 },
    { x: 10, y: 20 },
  ];
  // A diamond about (50, 50), its corners 10 away.
  const DIAMOND = [
    { x: 50, y: 40 },
    { x: 60, y: 50 },
    { x: 50, y: 60 },
    { x: 40, y: 50 },
  ];

  it('touches an outline it overlaps, holds or lies within, drawn either way', () => {
    expect(touchesRectangle(SQUARE, { from: { x: 15, y: 15 }, to: { x: 30, y: 30 } })).toBe(true);
    expect(touchesRectangle(SQUARE, { from: { x: 0, y: 0 }, to: { x: 30, y: 30 } })).toBe(true);
    expect(touchesRectangle(SQUARE, { from: { x: 14, y: 14 }, to: { x: 16, y: 16 } })).toBe(true);
    expect(touchesRectangle(SQUARE, { from: { x: 30, y: 30 }, to: { x: 20, y: 20 } })).toBe(true);
  });

  it('misses an outline apart from it, a turned one by its own sides', () => {
    expect(touchesRectangle(SQUARE, { from: { x: 21, y: 0 }, to: { x: 30, y: 30 } })).toBe(false);
    // Within the diamond's box, yet beyond its slanted side.
    expect(touchesRectangle(DIAMOND, { from: { x: 40, y: 40 }, to: { x: 43, y: 43 } })).toBe(false);
    expect(touchesRectangle(DIAMOND, { from: { x: 40, y: 40 }, to: { x: 46, y: 46 } })).toBe(true);
    expect(touchesRectangle([], { from: { x: 0, y: 0 }, to: { x: 99, y: 99 } })).toBe(false);
  });
});
