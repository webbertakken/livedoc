import { describe, expect, it } from 'vitest';
import type { ObjectPlace, PageMatrix, PageObject } from '@livedoc/pdf-documents';
import { objectKeyAct } from './pdf-object-keys';

// objects.md "Placing": Selected; "Selecting": With several selected. Delete deletes, arrows move every object
// selected, ⌥ with an arrow resizes one alone, and in cropping an arrow cuts the side it points to.

// A letter page drawn upright at one view unit a point: y runs down the view.
const MATRIX: PageMatrix = [1, 0, 0, -1, 0, 792];
const A: PageObject = { name: 'o:1', kind: 'shape', bounds: [100, 100, 200, 150] };
const B: PageObject = { name: 'o:2', kind: 'picture', bounds: [300, 100, 400, 150] };
const at = (places: Record<string, ObjectPlace> = {}) => ({
  placeOf: (object: PageObject) => places[object.name],
  matrix: MATRIX,
  cropping: false,
});
const key = (name: string, more: { shiftKey?: boolean; altKey?: boolean } = {}) => ({
  key: name,
  shiftKey: false,
  altKey: false,
  ...more,
});

describe('objectKeyAct', () => {
  it('deletes with Delete or Backspace, and leaves other keys alone', () => {
    expect(objectKeyAct([A, B], key('Delete'), at())).toEqual({ kind: 'remove' });
    expect(objectKeyAct([A], key('Backspace'), at())).toEqual({ kind: 'remove' });
    expect(objectKeyAct([A], key('a'), at())).toBeNull();
    expect(objectKeyAct([], key('ArrowUp'), at())).toBeNull();
  });

  it('moves every object selected the way the arrow points on screen, ⇧ further', () => {
    expect(objectKeyAct([A, B], key('ArrowUp'), at({ 'o:2': { moveX: 3 } }))).toEqual({
      kind: 'place',
      placed: [
        { object: A, place: { moveY: 1 } },
        { object: B, place: { moveX: 3, moveY: 1 } },
      ],
      change: 'moved',
    });
    expect(objectKeyAct([A], key('ArrowLeft', { shiftKey: true }), at())).toEqual({
      kind: 'place',
      placed: [{ object: A, place: { moveX: -10 } }],
      change: 'moved',
    });
  });

  it('resizes one alone with ⌥, never several', () => {
    const grown = objectKeyAct([A], key('ArrowRight', { altKey: true }), at());
    expect(grown).toMatchObject({ kind: 'place', change: 'resized' });
    const place = grown?.kind === 'place' ? grown.placed[0]!.place : {};
    // The right side moves a point out: one hundredth wider, its middle half a point across.
    expect(place.scaleX).toBeCloseTo(1.01);
    expect(place.moveX).toBeCloseTo(0.5);
    expect(objectKeyAct([A, B], key('ArrowRight', { altKey: true }), at())).toBeNull();
  });

  it('cuts the side an arrow points to in cropping, ⌥ giving it back', () => {
    const cropping = { ...at(), cropping: true };
    const cut = objectKeyAct([B], key('ArrowRight'), cropping);
    expect(cut).toMatchObject({ kind: 'place', change: 'cropped' });
    expect(cut?.kind === 'place' && cut.placed[0]!.place.cropRight).toBeCloseTo(0.01);
  });
});
