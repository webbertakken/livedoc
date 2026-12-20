// document-tools.md "Balanced, in the file": each new pixel the average of those it covers, a pixel partly covered by
// its share; a picture asked to grow is left as it is.
import { describe, expect, it } from 'vitest';
import { downsample } from './picture-resample';

const grey = (width: number, height: number, value: (x: number, y: number) => number) => ({
  data: Uint8Array.from({ length: width * height }, (_, at) =>
    value(at % width, Math.floor(at / width)),
  ),
  width,
  height,
  channels: 1,
});

describe('downsample', () => {
  it('averages whole blocks of pixels', () => {
    const halved = downsample(
      grey(4, 2, (x) => (x % 2 === 0 ? 0 : 200)),
      2,
      1,
    );
    expect([...halved.data]).toEqual([100, 100]);
    expect([halved.width, halved.height]).toEqual([2, 1]);
  });

  it('counts a pixel partly covered by its share', () => {
    // Three pixels into two: the middle one shared half and half.
    const out = downsample(
      grey(3, 1, (x) => [0, 90, 180][x]!),
      2,
      1,
    );
    expect([...out.data]).toEqual([30, 150]);
  });

  it('keeps each channel apart', () => {
    const rgb = { data: Uint8Array.from([255, 0, 0, 0, 0, 255]), width: 2, height: 1, channels: 3 };
    expect([...downsample(rgb, 1, 1).data]).toEqual([128, 0, 128]);
  });

  it('leaves a picture asked to grow as it is', () => {
    const picture = grey(2, 2, () => 7);
    expect(downsample(picture, 4, 4)).toBe(picture);
  });

  it('downsamples one way only where the other is as it is, and never below one pixel', () => {
    const picture = grey(4, 2, () => 9);
    expect([downsample(picture, 2, 2).width, downsample(picture, 2, 2).height]).toEqual([2, 2]);
    expect([downsample(picture, 4, 1).width, downsample(picture, 4, 1).height]).toEqual([4, 1]);
    expect([downsample(picture, 0, 0).width, downsample(picture, 0, 0).height]).toEqual([1, 1]);
  });

  it('keeps a picture’s average whatever the sizes', () => {
    const picture = grey(17, 13, (x, y) => (x * 7 + y * 11) % 256);
    const mean = (data: Uint8Array) => data.reduce((sum, each) => sum + each, 0) / data.length;
    expect(mean(downsample(picture, 5, 4).data)).toBeCloseTo(mean(picture.data), 0);
  });
});
