import { describe, expect, it } from 'vitest';
import { ObjectAlign, type PlacedObject } from './object-align';
import { ObjectPlace } from './object-place';

// objects.md "Arranging": An object's box, Align, Distribute, Match size.

const PAGE = [0, 0, 612, 792] as const;
/** 20 wide by 10 high at 100, 100; 40 by 20 at 200, 150, moved 10 across; 10 by 10 at 400, 300. */
const A: PlacedObject = { bounds: [100, 100, 120, 110], place: undefined };
const B: PlacedObject = { bounds: [200, 150, 240, 170], place: { moveX: 10 } };
const C: PlacedObject = { bounds: [400, 300, 410, 310], place: undefined };

/** Each object's box once given its place, where it has one. */
const boxes = (objects: readonly PlacedObject[], places: readonly (ObjectPlace | null)[]) =>
  objects.map((object, at) => ObjectAlign.box({ ...object, place: places[at] ?? object.place }));

describe('ObjectAlign', () => {
  it('boxes an object by its outline as it stands: moved, turned, sized and cropped', () => {
    expect(ObjectAlign.box(B)).toEqual([210, 150, 250, 170]);
    const turned = ObjectAlign.box({ bounds: [0, 0, 40, 20], place: { turn: 90 } });
    expect(turned.map(Math.round)).toEqual([10, -10, 30, 30]);
    expect(
      ObjectAlign.box({ bounds: [0, 0, 40, 20], place: { cropLeft: 0.5, scaleY: 2 } }),
    ).toEqual([20, -10, 40, 30]);
  });

  it('aligns several to the box around theirs, the one already there staying', () => {
    const left = ObjectAlign.align([A, B, C], 'left', PAGE)!;
    expect(left[0]).toBeNull();
    expect(boxes([A, B, C], left).map(([l]) => l)).toEqual([100, 100, 100]);
    const top = ObjectAlign.align([A, B, C], 'top', PAGE)!;
    expect(boxes([A, B, C], top).map(([, , , t]) => t)).toEqual([310, 310, 310]);
    const centre = ObjectAlign.align([A, C], 'centre', PAGE)!;
    expect(boxes([A, C], centre).map(([l, , r]) => (l + r) / 2)).toEqual([255, 255]);
    const middle = ObjectAlign.align([A, C], 'middle', PAGE)!;
    expect(boxes([A, C], middle).map(([, b, , t]) => (b + t) / 2)).toEqual([205, 205]);
    expect(boxes([A, C], ObjectAlign.align([A, C], 'right', PAGE)!).map(([, , r]) => r)).toEqual([
      410, 410,
    ]);
    expect(boxes([A, C], ObjectAlign.align([A, C], 'bottom', PAGE)!).map(([, b]) => b)).toEqual([
      100, 100,
    ]);
  });

  it('aligns one to the page, and gives nothing where none moves', () => {
    const [centred] = ObjectAlign.align([A], 'centre', PAGE)!;
    expect(ObjectAlign.box({ ...A, place: centred! })).toEqual([296, 100, 316, 110]);
    expect(ObjectAlign.align([A, B], 'bottom', PAGE)![0]).toBeNull();
    const aligned = { ...B, place: { moveX: -100, moveY: -50 } };
    expect(ObjectAlign.align([A, aligned], 'left', PAGE)).toBeNull();
    expect(ObjectAlign.align([], 'left', PAGE)).toBeNull();
  });

  it('distributes three or more with equal gaps, the outermost staying', () => {
    const across = ObjectAlign.distribute([C, A, B], 'horizontally')!;
    // 100 to 410: 70 taken, 240 of gap, 120 each.
    expect(boxes([C, A, B], across)).toEqual([
      [400, 300, 410, 310],
      [100, 100, 120, 110],
      [240, 150, 280, 170],
    ]);
    expect(across[0]).toBeNull();
    const up = ObjectAlign.distribute([A, B, C], 'vertically')!;
    // 100 to 310: 40 taken, 170 of gap, 85 each.
    expect(boxes([A, B, C], up).map(([, b, , t]) => [b, t])).toEqual([
      [100, 110],
      [195, 215],
      [300, 310],
    ]);
    expect(ObjectAlign.distribute([A, B], 'horizontally')).toBeNull();
    const even = ObjectAlign.distribute([A, B, C], 'horizontally')!;
    const placed = [A, B, C].map((object, at) => ({ ...object, place: even[at] ?? object.place }));
    expect(ObjectAlign.distribute(placed, 'horizontally')).toBeNull();
  });

  it('matches the key object’s width, height or both, each about its own middle', () => {
    const both = ObjectAlign.match([B, A, C], 0, 'both')!;
    expect(both[0]).toBeNull();
    expect(boxes([B, A, C], both)).toEqual([
      [210, 150, 250, 170],
      [90, 95, 130, 115],
      [385, 295, 425, 315],
    ]);
    expect(ObjectAlign.match([B, A], 0, 'width')![1]).toEqual({ scaleX: 2 });
    expect(ObjectAlign.match([B, A], 0, 'height')![1]).toEqual({ scaleY: 2 });
    expect(ObjectAlign.match([A], 0, 'both')).toBeNull();
    expect(ObjectAlign.match([A, { ...A }], 0, 'both')).toBeNull();
  });

  it('sizes a turned object’s own sides, keeping its turn', () => {
    const turned: PlacedObject = { bounds: [0, 0, 10, 10], place: { turn: 90 } };
    const [, matched] = ObjectAlign.match([B, turned], 0, 'width')!;
    expect(matched).toEqual({ scaleX: 4, turn: 90 });
  });
});

describe('ObjectPlace.scaledTo', () => {
  it('sizes to the shares given, keeping the others, held within the most', () => {
    expect(ObjectPlace.scaledTo({ moveX: 3, scaleY: 2 }, { scaleX: 1.5 })).toEqual({
      moveX: 3,
      scaleX: 1.5,
      scaleY: 2,
    });
    expect(ObjectPlace.scaledTo(undefined, { scaleX: 1e9, scaleY: -1 })).toEqual({ scaleX: 100 });
  });
});
