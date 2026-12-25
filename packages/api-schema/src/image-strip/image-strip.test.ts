// docs/specs/009-elements/images.md "What a stored picture holds": each accepted form by its own rule.
import { describe, expect, it } from 'vitest';
import { asciiBytes, joined } from '../image-bytes';
import { ACCEPTED_IMAGE_TYPES } from '../image-limits';
import { film, gif, gifFrame, phonePhoto, png, toldBy, webp, webpChunk } from './testing-photos';
import { strippedImage } from '.';

const PHOTOS = {
  'image/jpeg': phonePhoto(),
  'image/png': joined([png(), film]),
  'image/webp': joined([webp(webpChunk('VP8 ', [1, 2])), film]),
  'image/gif': joined([gif(gifFrame), film]),
} as const;

describe('a picture as it is stored', () => {
  it.each(ACCEPTED_IMAGE_TYPES)('holds its picture alone (%s)', async (type) => {
    expect(toldBy(PHOTOS[type])).toHaveLength(3);
    const stored = await strippedImage(type, PHOTOS[type]);
    expect(stored!.length).toBeGreaterThan(20);
    expect(toldBy(stored!)).toEqual([]);
  });

  it.each(ACCEPTED_IMAGE_TYPES)(
    'is none where the bytes are no %s that can be read',
    async (type) => {
      expect(
        await strippedImage(type, Uint8Array.from(asciiBytes('no picture at all'))),
      ).toBeNull();
    },
  );
});
