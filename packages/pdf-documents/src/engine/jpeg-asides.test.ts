import { describe, expect, it } from 'vitest';
import { TINY_JPEG } from '../testing/fixtures';
import { withoutJpegAsides } from './jpeg-asides';

const latin = (text: string): number[] => [...text].map((char) => char.charCodeAt(0));
const segment = (code: number, said: string): number[] => {
  const length = said.length + 2;
  return [0xff, code, length >> 8, length & 0xff, ...latin(said)];
};
const withSegments = (segments: readonly number[], after: readonly number[] = []): Uint8Array =>
  Uint8Array.from([...TINY_JPEG.subarray(0, 2), ...segments, ...TINY_JPEG.subarray(2), ...after]);

// redaction-and-protection.md "What each row reads and removes", Metadata.
describe('withoutJpegAsides', () => {
  it.each([
    ['Exif', segment(0xe1, 'Exif\0\0GPS')],
    ['XMP', segment(0xe1, 'http://ns.adobe.com/xap/1.0/\0<x/>')],
    ['IPTC', segment(0xed, 'Photoshop 3.0\0')],
    ['a comment', segment(0xfe, 'by Ada')],
    ['a small picture of itself', segment(0xe0, 'JFXX\0')],
    ['more pictures', segment(0xe2, 'MPF\0')],
    ['two of them', [...segment(0xe1, 'Exif\0\0'), ...segment(0xfe, 'note')]],
  ])('takes %s out, and leaves the picture byte for byte', (_, segments) => {
    expect(withoutJpegAsides(withSegments(segments))).toEqual(TINY_JPEG);
  });

  it('takes what stands behind the end', () => {
    expect(withoutJpegAsides(withSegments([], latin('ftypmp42')))).toEqual(TINY_JPEG);
  });

  it.each([
    ['its colour profile', segment(0xe2, 'ICC_PROFILE\0')],
    ['how its colours are packed', segment(0xee, 'Adobe\0')],
    ['white behind its end', []],
  ])('leaves %s', (_, segments) => {
    const jpeg = withSegments(segments, [0x0a]);
    expect(withoutJpegAsides(jpeg)).toBe(jpeg);
  });

  it.each([
    ['no JPEG', Uint8Array.of(1, 2, 3)],
    ['one cut short', TINY_JPEG.subarray(0, 40)],
    ['one that says no code where one must be', Uint8Array.of(0xff, 0xd8, 0x00)],
    ['one that ends in a mark', Uint8Array.of(0xff, 0xd8, 0xff)],
    ['one whose pixels never end', TINY_JPEG.subarray(0, TINY_JPEG.length - 2)],
  ])('leaves %s as it is', (_, bytes) => {
    expect(withoutJpegAsides(bytes)).toBe(bytes);
  });
});
