import { describe, expect, it } from 'vitest';
import { AddedPicture, ObjectAlt } from './added-picture';
import type { StampPicture } from './custom-stamp';
import { PDF_PROPERTY_MAX_CHARS } from './limits';

// objects.md "Pictures" (Where it lands, Alternative text); live-editing-and-storage.md "The layout": An added picture.

const PICTURE: StampPicture = {
  key: 'a'.repeat(64) as StampPicture['key'],
  type: 'png',
  width: 200,
  height: 100,
};
const LETTER = [0, 0, 612, 792] as const;

describe('an added picture’s entry', () => {
  it('is put with its picture, its box and its description', () => {
    expect(AddedPicture.of(PICTURE, [10, 20, 160, 95], 'A chart')).toEqual({
      kind: 'picture',
      picture: PICTURE,
      box: [10, 20, 160, 95],
      alt: 'A chart',
    });
    expect(AddedPicture.of(PICTURE, [10, 20, 160, 95])).not.toHaveProperty('alt');
  });

  it('reads back with its place about its box', () => {
    const entry = { ...AddedPicture.of(PICTURE, [10, 20, 160, 95]), moveX: 5, turn: 90 };
    expect(AddedPicture.parse(entry)).toEqual({
      picture: PICTURE,
      box: [10, 20, 160, 95],
      place: { moveX: 5, turn: 90 },
    });
  });

  it.each([
    ['another kind', { kind: 'object' }],
    ['no picture', { picture: undefined }],
    ['a picture of no form', { picture: { ...PICTURE, type: 'gif' } }],
    ['a box of no area', { box: [10, 20, 10, 95] }],
    ['a box out of reach', { box: [10, 20, 99_999, 95] }],
    ['a box of three', { box: [10, 20, 30] }],
    ['a place past its limits', { scaleX: 0 }],
    ['a description too long', { alt: 'x'.repeat(PDF_PROPERTY_MAX_CHARS + 1) }],
    ['a description of no words', { alt: 7 }],
  ])('is no edit with %s', (_, change) => {
    expect(AddedPicture.parse({ ...AddedPicture.of(PICTURE, [10, 20, 160, 95]), ...change })).toBe(
      null,
    );
  });
});

describe('where a picture lands', () => {
  it('is its natural size, its pixels at 96 to the inch, centred on the page', () => {
    expect(AddedPicture.landing({ width: 200, height: 100 }, LETTER)).toEqual([
      231, 358.5, 381, 433.5,
    ]);
  });

  it('is held within the page less its margins, its proportions kept', () => {
    const [left, bottom, right, top] = AddedPicture.landing({ width: 4000, height: 1000 }, LETTER);
    expect(left).toBeCloseTo(36);
    expect(right).toBeCloseTo(576);
    expect((right - left) / (top - bottom)).toBeCloseTo(4);
  });

  it('is centred where it was dropped, moved only as far as keeps it within the margins', () => {
    expect(AddedPicture.landing({ width: 200, height: 100 }, LETTER, { x: 300, y: 400 })).toEqual([
      225, 362.5, 375, 437.5,
    ]);
    expect(AddedPicture.landing({ width: 200, height: 100 }, LETTER, { x: 0, y: 792 })).toEqual([
      36, 681, 186, 756,
    ]);
  });

  it('keeps half a page too small for the margins', () => {
    const [left, bottom, right, top] = AddedPicture.landing(
      { width: 200, height: 200 },
      [100, 100, 140, 140],
    );
    expect([left, bottom, right, top]).toEqual([110, 110, 130, 130]);
  });
});

describe('a description', () => {
  it('is trimmed and held to its limit as typed', () => {
    expect(ObjectAlt.of('  A chart  ')).toBe('A chart');
    expect(ObjectAlt.of('x'.repeat(PDF_PROPERTY_MAX_CHARS + 5))).toHaveLength(
      PDF_PROPERTY_MAX_CHARS,
    );
  });

  it('reads empty as none', () => {
    expect(ObjectAlt.parse('')).toBeUndefined();
    expect(ObjectAlt.parse(undefined)).toBeUndefined();
    expect(ObjectAlt.parse('A chart')).toBe('A chart');
  });
});
