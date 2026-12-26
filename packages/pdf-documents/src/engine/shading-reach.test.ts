// redaction-and-protection.md "What applying does to the content": a shading that may be a picture, and how far it goes.
import { PDF, PdfArray, PdfDict, PdfNumber, type PdfObject } from '@libpdf/core';
import { describe, expect, it } from 'vitest';
import { arrayOf } from './scale-annotations';
import { pictureBox } from './shading-reach';

const pdf = PDF.create();
const EVERYWHERE = [-Infinity, -Infinity, Infinity, Infinity];
const n = PdfNumber.of;
const box = (type: number | null, entries: Record<string, PdfObject> = {}) =>
  pictureBox(pdf, PdfDict.of({ ...(type === null ? {} : { ShadingType: n(type) }), ...entries }));
const FORMULA = PdfDict.of({ FunctionType: n(4) });
const SAMPLES = PdfDict.of({ FunctionType: n(0) });

describe('pictureBox', () => {
  it.each([2, 3])('has none for a ramp, type %d', (type) => {
    expect(box(type, { Function: SAMPLES })).toBeNull();
  });

  it('has one for a plane painted from samples, by its domain and matrix, and none by a formula', () => {
    expect(box(1, { Function: FORMULA })).toBeNull();
    expect(box(1, { Function: SAMPLES })).toEqual([0, 0, 1, 1]);
    expect(
      box(1, {
        Function: new PdfArray([FORMULA, SAMPLES]),
        Domain: arrayOf([0, 2, 1, 3]),
        Matrix: arrayOf([10, 0, 0, 10, 5, 5]),
      }),
    ).toEqual([5, 15, 25, 35]);
    expect(box(1)).toEqual([0, 0, 1, 1]);
    expect(box(1, { Domain: arrayOf([0, 1]) })).toEqual(EVERYWHERE);
  });

  it.each([4, 5, 6, 7])('goes as far as a mesh of type %d is said to', (type) => {
    expect(box(type, { Decode: arrayOf([30, 0, 10, 20, 0, 1]) })).toEqual([0, 10, 30, 20]);
    expect(box(type)).toEqual(EVERYWHERE);
  });

  it('is everywhere for a shading of a type unheard of', () => {
    expect(box(9)).toEqual(EVERYWHERE);
    expect(box(null)).toEqual(EVERYWHERE);
  });
});
