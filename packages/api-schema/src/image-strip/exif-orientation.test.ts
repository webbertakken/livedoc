// docs/specs/009-elements/images.md "What a stored picture holds": the way up.
import { describe, expect, it } from 'vitest';
import { asciiBytes } from '../image-bytes';
import { orientationOf, orientationOnly } from './exif-orientation';
import { tiff, toldBy } from './testing-photos';

const bytesOf = (block: readonly number[]) => Uint8Array.from(block);

describe('which way up a picture lies', () => {
  it.each([true, false])('is read from Exif and written as nothing else (big-endian %s)', (big) => {
    for (let way = 2; way <= 8; way += 1) {
      const only = bytesOf(orientationOnly(bytesOf(tiff(way, big)))!);
      expect(orientationOf(only)).toBe(way);
      expect(only).toHaveLength(26);
      expect(toldBy(only)).toEqual([]);
    }
  });

  it.each([
    ['says upright', tiff(1)],
    ['names no way', tiff()],
    ['names one that does not exist', tiff(9)],
    ['is no Exif', asciiBytes('a note of the camera')],
    ['has its directory past its end', [...tiff(6).slice(0, 4), 0, 0, 9, 9]],
    ['is cut off in its directory', tiff(6).slice(0, 16)],
  ])('is upright where Exif %s', (_, block) => {
    expect(orientationOf(bytesOf(block))).toBe(1);
    expect(orientationOnly(bytesOf(block))).toBeNull();
  });
});
