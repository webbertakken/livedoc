import { describe, expect, it } from 'vitest';
import type { PageMatrix, TextBox } from '@livedoc/pdf-documents';
import { draftOf, handlePlacesOf, type TextBoxGeometry } from './pdf-text-box-gesture';

// editing-text.md "Boxes as objects": a drag of a box's edge moves it, of a side handle moves that side, of its rotate
// handle turns it about its middle, snapped at 15°.

const CORNERS: TextBox['corners'] = [
  { x: 100, y: 680 },
  { x: 200, y: 680 },
  { x: 200, y: 700 },
  { x: 100, y: 700 },
];
const BOX: TextBoxGeometry = {
  read: { corners: CORNERS, angle: 0 },
  corners: CORNERS,
  angle: 0,
  width: 100,
  format: undefined,
};
const MATRIX: PageMatrix = [1, 0, 0, -1, 0, 792];

const rounded = (corners: TextBox['corners']) =>
  corners.map(({ x, y }) => ({ x: Math.round(x * 1000) / 1000, y: Math.round(y * 1000) / 1000 }));

describe('a text box gesture', () => {
  it('moves the box and its outline by the drag', () => {
    const draft = draftOf('move', BOX, { x: 150, y: 690 }, { x: 160, y: 650 });
    expect(draft.format).toEqual({ moveX: 10, moveY: -40 });
    expect(draft.corners[0]).toEqual({ x: 110, y: 640 });
  });

  it('adds to a move the box already has', () => {
    const draft = draftOf('move', { ...BOX, format: { moveX: 5 } }, { x: 0, y: 0 }, { x: 1, y: 1 });
    expect(draft.format).toEqual({ moveX: 6, moveY: 1 });
  });

  it('widens the box by its right side, along its lines', () => {
    const draft = draftOf('right', BOX, { x: 200, y: 690 }, { x: 230, y: 600 });
    expect(draft.format).toEqual({ width: 130 });
    expect(draft.corners.map(({ x }) => x)).toEqual([100, 230, 230, 100]);
  });

  it('narrows the box by its left side, its right side kept', () => {
    const draft = draftOf('left', BOX, { x: 100, y: 690 }, { x: 140, y: 690 });
    expect(draft.format).toEqual({ width: 60, moveX: 40 });
    expect(draft.corners.map(({ x }) => x)).toEqual([140, 200, 200, 140]);
  });

  it('turns the box about its middle, snapped at 15°', () => {
    // The pointer straight left of the middle: the box's top faces left, a quarter anticlockwise.
    const draft = draftOf('rotate', BOX, { x: 150, y: 740 }, { x: 60, y: 694 });
    expect(draft.format).toEqual({ turn: 90 });
    expect(rounded(draft.corners)[0]).toEqual({ x: 160, y: 640 });
  });

  it('turns a moved box about its own middle, from the angle it shows now', () => {
    const moved: TextBoxGeometry = { ...BOX, format: { moveX: 100, turn: 15 }, angle: 15 };
    const draft = draftOf('rotate', moved, { x: 0, y: 0 }, { x: 250, y: 900 });
    expect(draft.format).toEqual({ moveX: 100 });
  });

  it('places the side handles and the rotate handle’s foot over the page', () => {
    const places = handlePlacesOf(CORNERS, MATRIX);
    expect(places.left).toEqual({ x: 100, y: 102 });
    expect(places.right).toEqual({ x: 200, y: 102 });
    expect(places.top).toEqual({ x: 150, y: 92 });
    expect(places.up).toEqual({ x: 0, y: -1 });
  });
});
