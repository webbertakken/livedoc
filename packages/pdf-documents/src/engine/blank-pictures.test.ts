// redaction-and-protection.md "The test of a redaction": a picture shows nothing under a box where every pixel wholly
// under it is the same.
import {
  PDF,
  PdfArray,
  PdfBool,
  PdfDict,
  PdfName,
  PdfNumber,
  PdfStream,
  type PdfObject,
} from '@libpdf/core';
import { describe, expect, it } from 'vitest';
import type { Box } from '../mark';
import { isBlankUnder } from './blank-pictures';

const pdf = PDF.create();
/** Four by four, a sample each, drawn 40 points square at the page's corner: its top row is the first. */
const picture = (samples: readonly number[], over: Record<string, PdfObject> = {}) =>
  new PdfStream(
    PdfDict.of({
      Width: PdfNumber.of(4),
      Height: PdfNumber.of(4),
      BitsPerComponent: PdfNumber.of(8),
      ColorSpace: PdfName.of('DeviceGray'),
      ...over,
    }),
    new Uint8Array(samples),
  );
const PLACE = [40, 0, 0, 40, 0, 0] as const;
/** The two pixels in the middle of the second row, counted from the top. */
const BOX: Box = [10, 20, 30, 30];
const row = (a: number, b: number) => [
  ...[1, 2, 3, 4],
  ...[5, a, b, 6],
  ...[7, 8, 9, 10],
  ...[11, 12, 13, 14],
];
const isBlank = (each: PdfStream, box: Box = BOX) => isBlankUnder(pdf, each, PLACE, [box]);

describe('isBlankUnder', () => {
  it('is so where the pixels under a box are all alike, and not where one differs', () => {
    expect(isBlank(picture(row(9, 9)))).toBe(true);
    expect(isBlank(picture(row(9, 8)))).toBe(false);
  });

  it('passes over a pixel a box covers in part', () => {
    expect(isBlank(picture(row(9, 8)), [10, 20, 29, 30])).toBe(true);
  });

  it('reads samples of less than a byte', () => {
    const bits = { BitsPerComponent: PdfNumber.of(1) };
    expect(isBlank(picture([0b1001_0000, 0b0110_0000, 0, 0], bits))).toBe(true);
    expect(isBlank(picture([0b1001_0000, 0b0100_0000, 0, 0], bits))).toBe(false);
  });

  it('reads a soft mask as it reads the picture', () => {
    const mask = pdf.register(picture(row(1, 2)));
    expect(isBlank(picture(row(9, 9), { SMask: mask }))).toBe(false);
  });

  it('is not blank where its pixels are not read: a photograph, a space unknown, samples missing', () => {
    const same = row(9, 9);
    expect(isBlank(picture(same, { Filter: PdfName.of('DCTDecode') }))).toBe(false);
    expect(isBlank(picture(same, { ColorSpace: PdfName.of('Unheard') }))).toBe(false);
    expect(isBlank(picture(same.slice(0, 8)))).toBe(false);
  });

  it('reads as many samples a pixel as its colour space has', () => {
    const three = (a: number, b: number) => row(a, b).flatMap((each) => [each, 0, each]);
    const profile = pdf.register(
      new PdfStream(PdfDict.of({ N: PdfNumber.of(3) }), new Uint8Array()),
    );
    const spaces = [
      PdfName.of('DeviceRGB'),
      new PdfArray([PdfName.of('ICCBased'), profile]),
      new PdfArray([
        PdfName.of('DeviceN'),
        new PdfArray(['A', 'B', 'C'].map((each) => PdfName.of(each))),
      ]),
      new PdfArray([PdfName.of('Lab'), new PdfDict()]),
    ];
    for (const ColorSpace of spaces) {
      expect(isBlank(picture(three(9, 9), { ColorSpace }))).toBe(true);
      expect(isBlank(picture(three(9, 8), { ColorSpace }))).toBe(false);
    }
    for (const ColorSpace of [
      new PdfArray([]),
      new PdfArray([PdfName.of('ICCBased')]),
      new PdfArray([PdfName.of('DeviceN')]),
    ])
      expect(isBlank(picture(three(9, 9), { ColorSpace }))).toBe(false);
  });

  it('reads a stencil, one bit a pixel, and shows nothing of a picture with no pixels', () => {
    const stencil = { ImageMask: PdfBool.TRUE, Filter: new PdfArray([]) };
    expect(isBlank(picture([0, 0b0110_0000, 0, 0], stencil))).toBe(true);
    expect(isBlank(picture([0, 0b0010_0000, 0, 0], stencil))).toBe(false);
    expect(isBlank(picture([], { Width: PdfNumber.of(0) }))).toBe(true);
  });
});
