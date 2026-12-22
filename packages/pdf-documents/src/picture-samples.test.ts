// redaction-and-protection.md "Cutting a picture to what shows": which pixels are kept, and every other one taking the
// samples of the nearest kept, whatever the bits a pixel.
import { describe, expect, it } from 'vitest';
import { PictureSamples } from './picture-samples';

describe('the pixels kept', () => {
  it('are those what shows touches, widened by the margin, rows from the top', () => {
    // The left half and the top quarter of a 40 by 80 picture.
    expect(PictureSamples.kept([0, 0.75, 0.5, 1], 40, 80, 1)).toEqual({
      x0: 0,
      x1: 21,
      y0: 0,
      y1: 21,
    });
    expect(PictureSamples.kept([0.26, 0, 1, 0.5], 40, 80, 0)).toEqual({
      x0: 10,
      x1: 40,
      y0: 40,
      y1: 80,
    });
  });

  it('are all of them where all shows, an edge off by a float’s error included', () => {
    const kept = PictureSamples.kept([1e-6, 0, 0.9999999, 1], 40, 80, 0);
    expect(PictureSamples.isWhole(kept, 40, 80)).toBe(true);
    expect(PictureSamples.isWhole(PictureSamples.kept([0, 0, 0.5, 1], 40, 80), 40, 80)).toBe(false);
  });

  it('are none where nothing shows', () => {
    expect(PictureSamples.kept(null, 40, 80)).toBeNull();
    expect(PictureSamples.isWhole(null, 40, 80)).toBe(false);
  });
});

describe('a picture cut', () => {
  const box = (x0: number, y0: number, x1: number, y1: number) => ({ x0, y0, x1, y1 });

  it('takes the nearest kept pixel outside, a byte a pixel', () => {
    const data = Uint8Array.from([1, 2, 3, 4, 5, 6, 7, 8, 9, 10, 11, 12]);
    expect([
      ...PictureSamples.cut({ data, width: 4, height: 3, bits: 8 }, box(1, 1, 3, 2)),
    ]).toEqual([6, 6, 7, 7, 6, 6, 7, 7, 6, 6, 7, 7]);
  });

  it('moves whole pixels of several channels', () => {
    const data = Uint8Array.from([1, 2, 3, 4, 5, 6, 7, 8, 9]);
    expect([
      ...PictureSamples.cut({ data, width: 3, height: 1, bits: 24 }, box(1, 0, 2, 1)),
    ]).toEqual([4, 5, 6, 4, 5, 6, 4, 5, 6]);
  });

  it('moves pixels of a bit, and of four, across a byte’s edge', () => {
    // Nine pixels, 1 1 0 0 1 0 1 0 1, the fifth to the seventh kept: a 1 at both ends of them.
    const bits = Uint8Array.from([0b11001010, 0b10000000]);
    expect([
      ...PictureSamples.cut({ data: bits, width: 9, height: 1, bits: 1 }, box(4, 0, 7, 1)),
    ]).toEqual([0b11111011, 0b10000000]);
    const nibbles = Uint8Array.from([0x12, 0x34, 0x50]);
    expect([
      ...PictureSamples.cut({ data: nibbles, width: 5, height: 1, bits: 4 }, box(1, 0, 3, 1)),
    ]).toEqual([0x22, 0x33, 0x30]);
  });

  it('is empty where nothing is kept', () => {
    const data = Uint8Array.from([9, 9, 9, 9]);
    expect([...PictureSamples.cut({ data, width: 2, height: 2, bits: 8 }, null)]).toEqual([
      0, 0, 0, 0,
    ]);
  });

  it('is told apart from samples cut short', () => {
    const data = new Uint8Array(3);
    expect(PictureSamples.areWhole({ data, width: 9, height: 2, bits: 1 })).toBe(false);
    expect(PictureSamples.areWhole({ data, width: 8, height: 3, bits: 1 })).toBe(true);
  });
});
