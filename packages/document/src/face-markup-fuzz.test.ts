import { fuzzMarkup } from '@livedoc/icons/markup-fuzz';
import { describe, expect, it } from 'vitest';
import { createShape } from './index';
import {
  markerFacePart,
  sketchFacePart,
  type FacePartPaint,
  type FacePartShape,
} from './marker-face';
import { sequenceDrawing } from './svg-render-sequence';

// The pieces an editor puts on the page beside the headless renderer's, their fields fuzzed alike
// (docs/specs/006-document/document-structure.md "Markup is written escaped").
const PAINT: FacePartPaint = {
  fill: '#ffffff',
  stroke: '#0f172a',
  strokePx: 2,
  opacity: 0.8,
  shape: true,
};
const SHAPE: FacePartShape = { kind: 'rect', x: 10, y: 10, width: 200, height: 100, rx: 8 };
const BOX = { width: 600, height: 400 };

describe('a hand-drawn part', () => {
  it.each([
    ['marker', markerFacePart],
    ['pencil', sketchFacePart],
  ] as const)('writes no field of its shape or paint as it is, in %s', (_pen, draw) => {
    const { raw, renders } = fuzzMarkup({ shape: SHAPE, paint: PAINT }, ({ shape, paint }) =>
      String(draw(shape, paint, BOX, 7, 0)?.svg),
    );

    expect(raw).toEqual([]);
    expect(renders).toBeGreaterThan(20);
  });
});

describe('a sequence diagram’s drawing', () => {
  it('writes no field of its rows or its look as it is', () => {
    const input = {
      element: createShape('sequence', 0, 0),
      look: { paper: '#ffffff', stroke: '#0ea5e9', ink: '#0f172a', fontFamily: 'Inter' },
    };
    const { raw, renders } = fuzzMarkup(input, ({ element, look }) =>
      sequenceDrawing(element, { ...look, finish: 'professional' }),
    );

    expect(raw).toEqual([]);
    expect(renders).toBeGreaterThan(20);
  });
});
