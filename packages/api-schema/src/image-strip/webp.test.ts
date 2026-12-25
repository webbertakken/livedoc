// docs/specs/009-elements/images.md "What a stored picture holds": a WebP.
import { describe, expect, it } from 'vitest';
import { asciiBytes, joined } from '../image-bytes';
import { orientationOnly } from './exif-orientation';
import { colourProfile, film, PHONE, PLACE, tiff, toldBy, webp, webpChunk } from './testing-photos';
import { strippedWebp } from './webp';

const pixels = webpChunk('VP8 ', [1, 2, 3]);
const seeThrough = webpChunk('ALPH', [4, 5]);
const extended = (flags: number, more: readonly number[] = []) =>
  webpChunk('VP8X', [flags, 0, 0, 0, 1, 0, 0, 1, 0, 0, ...more]);
const xmp = webpChunk('XMP ', asciiBytes(`<x>${PLACE}</x>`));

describe('a WebP as it is stored', () => {
  it('holds its picture and nothing a camera wrote beside it', () => {
    const photo = joined([
      webp(extended(0x3c, asciiBytes(PHONE)), seeThrough, pixels, webpChunk('EXIF', tiff()), xmp),
      film,
    ]);
    expect(toldBy(photo)).toHaveLength(3);
    expect(strippedWebp(photo)).toEqual(webp(extended(0x10), seeThrough, pixels));
  });

  it.each([
    ['as WebP writes it', tiff(6)],
    ['after the name JPEG gives it', [...asciiBytes('Exif\0\0'), ...tiff(6)]],
  ])('keeps the way up and nothing else of Exif, %s', (_, exif) => {
    const only = orientationOnly(Uint8Array.from(tiff(6)))!;
    expect(strippedWebp(webp(extended(0x08), pixels, webpChunk('EXIF', exif)))).toEqual(
      webp(extended(0x08), pixels, webpChunk('EXIF', only)),
    );
  });

  it('keeps the colours of its profile and none of its names', () => {
    const profile = colourProfile({ desc: asciiBytes(PHONE), rXYZ: asciiBytes('red.') });
    const stored = strippedWebp(webp(extended(0x20), webpChunk('ICCP', [...profile]), pixels))!;
    expect(toldBy(stored)).toEqual([]);
    expect(new TextDecoder('latin1').decode(stored)).toContain('red.');
    expect(stored[20]).toBe(0x20);
    expect(
      strippedWebp(webp(extended(0x20), webpChunk('ICCP', asciiBytes(PLACE)), pixels)),
    ).toEqual(webp(extended(0), pixels));
  });

  it('keeps how it moves, and in each frame its picture alone', () => {
    const place = Array<number>(16).fill(7);
    const frame = (...chunks: number[][]) => webpChunk('ANMF', [...place, ...chunks.flat()]);
    const moves = webpChunk('ANIM', [0, 0, 0, 0, 3, 0]);
    expect(strippedWebp(webp(extended(0x02), moves, frame(seeThrough, xmp, pixels)))).toEqual(
      webp(extended(0x02), moves, frame(seeThrough, pixels)),
    );
  });

  it('keeps one cut off as far as it goes', () => {
    const whole = webp(webpChunk('VP8L', [1, 2, 3, 4]));
    expect(strippedWebp(whole.subarray(0, whole.length - 2))).toEqual(
      webp(webpChunk('VP8L', [1, 2])),
    );
  });

  it('is refused where it holds no picture', () => {
    expect(strippedWebp(webp(extended(0), xmp))).toBeNull();
  });
});
