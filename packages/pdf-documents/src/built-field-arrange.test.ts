import { describe, expect, it } from 'vitest';
import { BuiltFieldArrange } from './built-field-arrange';
import { ObjectAlign, type PlacedObject } from './object-align';
import type { ObjectBounds } from './object-place';

// building-fields.md "Arranging fields": Aligning, Centring on the page; objects.md "Arranging": Centre on page.
const PAGE: ObjectBounds = [0, 0, 612, 792];
const A: ObjectBounds = [100, 100, 244, 122];
const B: ObjectBounds = [300, 200, 400, 222];
const C: ObjectBounds = [150, 400, 170, 414];

describe('BuiltFieldArrange', () => {
  it('aligns several to the box around theirs, one to the page, leaving one that stays', () => {
    expect(BuiltFieldArrange.align([A, B], 'left', PAGE)).toEqual([null, [100, 200, 200, 222]]);
    expect(BuiltFieldArrange.align([A, B], 'top', PAGE)).toEqual([[100, 200, 244, 222], null]);
    expect(BuiltFieldArrange.align([A], 'right', PAGE)).toEqual([[468, 100, 612, 122]]);
    expect(BuiltFieldArrange.align([A, [100, 0, 120, 10]], 'left', PAGE)).toBeNull();
  });

  it('distributes three or more, the outermost staying', () => {
    // Across: A 100..244, C 150..170, B 300..400; 144 + 20 + 100 taken of 300: gaps of 18.
    expect(BuiltFieldArrange.distribute([A, B, C], 'horizontally')).toEqual([
      null,
      null,
      [262, 400, 282, 414],
    ]);
    expect(BuiltFieldArrange.distribute([A, B], 'vertically')).toBeNull();
  });

  it('matches two or more to the key field about their own middles', () => {
    expect(BuiltFieldArrange.match([A, B], 0, 'width')).toEqual([null, [278, 200, 422, 222]]);
    expect(BuiltFieldArrange.match([A, C], 0, 'both')).toEqual([null, [88, 396, 232, 418]]);
    expect(BuiltFieldArrange.match([A], 0, 'both')).toBeNull();
  });

  it('centres what is selected as one on the page, across, up or both', () => {
    // Around A and B: 100..400 across, its middle 250; the page's middle 306 across, 396 up.
    expect(BuiltFieldArrange.centre([A, B], 'across', PAGE)).toEqual([
      [156, 100, 300, 122],
      [356, 200, 456, 222],
    ]);
    expect(BuiltFieldArrange.centre([A], 'up', PAGE)).toEqual([[100, 385, 244, 407]]);
    expect(BuiltFieldArrange.centre([[234, 385, 378, 407]], 'both', PAGE)).toBeNull();
  });
});

describe('ObjectAlign.centre', () => {
  it('moves objects as one to the page’s middle, by the box around their outlines', () => {
    const turned: PlacedObject = { bounds: [0, 0, 100, 20], place: { turn: 90 } };
    const [place] = ObjectAlign.centre([turned], 'both', PAGE)!;
    const [left, bottom, right, top] = ObjectAlign.box({ ...turned, place: place! });
    expect([(left + right) / 2, (bottom + top) / 2]).toEqual([306, 396]);
  });
});
