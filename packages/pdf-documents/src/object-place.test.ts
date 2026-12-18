import { describe, expect, it } from 'vitest';
import { PDF_OBJECT_MIN_SIZE_PT, PDF_OBJECT_SCALE_MAX } from './limits';
import { ObjectPlace, type ObjectBounds } from './object-place';
import { PageView } from './page-view';

// objects.md "Placing": a 100 by 50 picture standing with its bottom left at (100, 200).
const BOUNDS: ObjectBounds = [100, 200, 200, 250];

const near = (points: readonly { x: number; y: number }[]) =>
  points.map(({ x, y }) => ({ x: Number(x.toFixed(6)) + 0, y: Number(y.toFixed(6)) + 0 }));

describe('ObjectPlace', () => {
  describe('parse', () => {
    it('reads a place, leaving out what is its own', () => {
      expect(
        ObjectPlace.parse({ kind: 'object', moveX: 3, moveY: 0, scaleX: 1, turn: 15, flipY: true }),
      ).toEqual({ moveX: 3, turn: 15, flipY: true });
    });

    it('refuses what is no object, or outside its limits', () => {
      expect(ObjectPlace.parse({ kind: 'text', moveX: 3 })).toBeNull();
      expect(ObjectPlace.parse({ kind: 'object', moveX: Number.NaN })).toBeNull();
      expect(ObjectPlace.parse({ kind: 'object', moveX: 1e9 })).toBeNull();
      expect(ObjectPlace.parse({ kind: 'object', scaleX: 0 })).toBeNull();
      expect(ObjectPlace.parse({ kind: 'object', scaleY: PDF_OBJECT_SCALE_MAX + 1 })).toBeNull();
      expect(ObjectPlace.parse({ kind: 'object', turn: 360 })).toBeNull();
      expect(ObjectPlace.parse({ kind: 'object', flipX: false })).toBeNull();
      expect(ObjectPlace.parse(null)).toBeNull();
    });
  });

  it('places nothing differently where the place is its own', () => {
    expect(ObjectPlace.matrix(undefined, BOUNDS)).toEqual([1, 0, 0, 1, 0, 0]);
    expect(ObjectPlace.isOwn({})).toBe(true);
    expect(ObjectPlace.isOwn({ turn: 90 })).toBe(false);
  });

  it('sizes and flips about its middle, then turns, then moves', () => {
    const place = { scaleX: 2, flipY: true as const, turn: 90, moveX: 10 };
    const matrix = ObjectPlace.matrix(place, BOUNDS);
    // The bottom left corner, (-50, -25) from the middle: doubled, flipped, turned a quarter to (-25, -100), moved.
    expect(near([PageView.toView(matrix, { x: 100, y: 200 })])).toEqual([{ x: 135, y: 125 }]);
    expect(near(ObjectPlace.corners(place, BOUNDS))[0]).toEqual({ x: 135, y: 125 });
  });

  it('moves by what is given, within its limits', () => {
    expect(ObjectPlace.moved({ moveX: 2 }, { x: 3, y: -4 })).toEqual({ moveX: 5, moveY: -4 });
    expect(ObjectPlace.moved({ moveX: 2 }, { x: -2, y: 0 })).toEqual({});
  });

  describe('sized', () => {
    it('moves a side handle, the opposite side staying', () => {
      const place = ObjectPlace.sized(undefined, BOUNDS, { x: 1, y: 0 }, { x: 50, y: 99 });
      expect(place).toEqual({ scaleX: 1.5, moveX: 25 });
      expect(near(ObjectPlace.corners(place, BOUNDS))[0]).toEqual({ x: 100, y: 200 });
    });

    it('keeps the proportions at a corner unless freed', () => {
      const kept = ObjectPlace.sized(undefined, BOUNDS, { x: 1, y: 1 }, { x: 100, y: 0 });
      expect(kept.scaleX).toBeCloseTo(1.5);
      expect(kept.scaleY).toBeCloseTo(1.5);
      const free = ObjectPlace.sized(undefined, BOUNDS, { x: 1, y: 1 }, { x: 100, y: 0 }, true);
      expect(free).toEqual({ scaleX: 2, moveX: 50 });
    });

    it('sizes a turned object along its own sides', () => {
      // Turned a quarter, its right side faces up the page.
      const place = ObjectPlace.sized({ turn: 90 }, BOUNDS, { x: 1, y: 0 }, { x: 0, y: 50 });
      expect(place.scaleX).toBeCloseTo(1.5);
      expect(place.moveY).toBeCloseTo(25);
    });

    it('never comes nearer than the least size, nor sizes a flat side', () => {
      const place = ObjectPlace.sized(undefined, BOUNDS, { x: -1, y: 0 }, { x: 500, y: 0 });
      expect(place.scaleX! * 100).toBeCloseTo(PDF_OBJECT_MIN_SIZE_PT);
      const line: ObjectBounds = [0, 10, 100, 10];
      expect(ObjectPlace.sized(undefined, line, { x: 1, y: 1 }, { x: 0, y: 40 })).toEqual({});
    });

    it('moves the far side of a flipped object the way its handle points', () => {
      const place = ObjectPlace.sized({ flipX: true }, BOUNDS, { x: 1, y: 0 }, { x: 50, y: 0 });
      expect(place.scaleX).toBeCloseTo(0.5);
    });
  });

  it('turns, a quarter at a time, and flips back and forth', () => {
    expect(ObjectPlace.turnedTo(undefined, 270)).toEqual({ turn: -90 });
    expect(ObjectPlace.quarter({ turn: 90 }, true)).toEqual({});
    expect(ObjectPlace.quarter(undefined, false)).toEqual({ turn: 90 });
    expect(ObjectPlace.flipped(undefined, 'horizontal')).toEqual({ flipX: true });
    expect(ObjectPlace.flipped({ flipX: true }, 'horizontal')).toEqual({});
    expect(ObjectPlace.flipped(undefined, 'vertical')).toEqual({ flipY: true });
  });

  it('tells the properties to set and to take away', () => {
    expect(ObjectPlace.delta({ moveX: 1, turn: 15 }, { moveX: 2 })).toEqual({
      set: { moveX: 2 },
      unset: ['turn'],
    });
    expect(ObjectPlace.same({ moveX: 1 }, { moveX: 1 })).toBe(true);
    expect(ObjectPlace.pivot({ moveX: 5 }, BOUNDS)).toEqual({ x: 155, y: 225 });
  });
});

// objects.md "Pictures": Crop, and "A crop": shares of the bounds as read cut from each side, the place about what is
// left.
describe('ObjectPlace crop', () => {
  it('reads a crop with the place, leaving out the sides not cut', () => {
    expect(
      ObjectPlace.parse({ kind: 'object', cropLeft: 0.25, cropTop: 0, cropRight: 0.5 }),
    ).toEqual({ cropLeft: 0.25, cropRight: 0.5 });
  });

  it('refuses a crop outside its limits, or one leaving nothing of a side', () => {
    expect(ObjectPlace.parse({ kind: 'object', cropLeft: -0.1 })).toBeNull();
    expect(ObjectPlace.parse({ kind: 'object', cropTop: 1 })).toBeNull();
    expect(ObjectPlace.parse({ kind: 'object', cropLeft: 0.5, cropRight: 0.5 })).toBeNull();
    expect(ObjectPlace.parse({ kind: 'object', cropBottom: Number.NaN })).toBeNull();
  });

  it('takes the bounds as what is left, and places about them', () => {
    const place = { cropLeft: 0.5, cropTop: 0.2 };
    expect(ObjectPlace.box(place, BOUNDS)).toEqual([150, 200, 200, 240]);
    expect(ObjectPlace.box(undefined, BOUNDS)).toEqual(BOUNDS);
    expect(near(ObjectPlace.corners(place, BOUNDS))).toEqual([
      { x: 150, y: 200 },
      { x: 200, y: 200 },
      { x: 200, y: 240 },
      { x: 150, y: 240 },
    ]);
    expect(ObjectPlace.pivot(place, BOUNDS)).toEqual({ x: 175, y: 220 });
    expect(ObjectPlace.isOwn(place)).toBe(false);
  });

  it('cuts a side by its handle, what is left staying where it stood', () => {
    const place = ObjectPlace.cropped(undefined, BOUNDS, { x: -1, y: 0 }, { x: 25, y: 40 });
    expect(place).toEqual({ cropLeft: 0.25 });
    expect(near(ObjectPlace.corners(place, BOUNDS))[1]).toEqual({ x: 200, y: 200 });
  });

  it('keeps what is left still on the page when the object is turned, sized and flipped', () => {
    const before = { turn: 90, scaleX: 2, flipX: true as const, moveX: 7 };
    const right = near(ObjectPlace.corners(before, BOUNDS));
    // The right side as read, the left on the page once flipped, cut by a quarter of its width.
    const place = ObjectPlace.cropped(before, BOUNDS, { x: 1, y: 0 }, { x: 0, y: 50 });
    expect(place.cropRight).toBeCloseTo(0.25);
    const after = near(ObjectPlace.corners(place, BOUNDS));
    // The left side as read stays: its corners are the first and the last.
    expect(after[0]).toEqual(right[0]);
    expect(after[3]).toEqual(right[3]);
  });

  it('gives a side back, never past the picture as read', () => {
    const place = ObjectPlace.cropped({ cropTop: 0.4 }, BOUNDS, { x: 0, y: 1 }, { x: 0, y: 99 });
    expect(place).toEqual({});
  });

  it('never cuts nearer the opposite side than the least size', () => {
    const place = ObjectPlace.cropped(
      { cropRight: 0.5, scaleX: 2 },
      BOUNDS,
      { x: -1, y: 0 },
      { x: 500, y: 0 },
    );
    const [left, , right] = ObjectPlace.box(place, BOUNDS);
    expect((right - left) * 2).toBeCloseTo(PDF_OBJECT_MIN_SIZE_PT);
  });

  it('cuts both sides of a corner at once', () => {
    const place = ObjectPlace.cropped(undefined, BOUNDS, { x: 1, y: 1 }, { x: -10, y: -5 });
    expect(place.cropRight).toBeCloseTo(0.1);
    expect(place.cropTop).toBeCloseTo(0.1);
  });

  it('sizes what is left, its opposite side staying', () => {
    const cut = { cropLeft: 0.5 };
    const place = ObjectPlace.sized(cut, BOUNDS, { x: 1, y: 0 }, { x: 50, y: 0 });
    expect(place.scaleX).toBeCloseTo(2);
    expect(near(ObjectPlace.corners(place, BOUNDS))[0]).toEqual({ x: 150, y: 200 });
  });
});
