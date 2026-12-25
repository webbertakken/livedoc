// docs/specs/009-elements/images.md "What a stored picture holds": a JPEG.
import { decode } from 'jpeg-js';
import { describe, expect, it } from 'vitest';
import { asciiBytes, joined } from '../image-bytes';
import { orientationOf } from './exif-orientation';
import { jpegOrientation, strippedJpeg } from './jpeg';
import {
  colourProfile,
  exifSegment,
  film,
  phonePhoto,
  PHONE,
  PLACE,
  REAL_JPEGS,
  segment,
  segmentsOf,
  toldBy,
  withSegments,
} from './testing-photos';

const pixels = (jpeg: Uint8Array) => {
  const { width, height, data } = decode(jpeg, { useTArray: true, tolerantDecoding: false });
  return { width, height, data };
};
const words = (bytes: Uint8Array | undefined) => new TextDecoder('latin1').decode(bytes);
const xmp = segment(0xe1, asciiBytes('http://ns.adobe.com/xap/1.0/\0<x Camera:MotionPhoto="1"/>'));
const comment = segment(0xfe, asciiBytes(PHONE));
const profileSegment = (part: number, of: number, data: Uint8Array) =>
  segment(0xe2, [...asciiBytes('ICC_PROFILE\0'), part, of, ...data]);
const baseline = REAL_JPEGS.baseline();

describe('a JPEG as it is stored', () => {
  it.each([
    ['its place in the usual spot', withSegments(baseline, exifSegment())],
    ['a film behind it, as a motion photo has', phonePhoto()],
    [
      'a film and a trailer behind it, as Samsung writes them',
      joined([withSegments(baseline, exifSegment(), xmp), film, asciiBytes('SEFHMotionPhotoSEFT')]),
    ],
    [
      'a second picture behind it, as an HDR photo has',
      joined([withSegments(baseline, exifSegment()), withSegments(baseline, exifSegment())]),
    ],
    [
      'notes between its scans',
      (() => {
        const drawn = REAL_JPEGS.progressive();
        const second = words(drawn).indexOf('\xff\xc4', words(drawn).indexOf('\xff\xda'));
        return joined([drawn.subarray(0, second), comment, exifSegment(), drawn.subarray(second)]);
      })(),
    ],
  ])('holds nothing of the person where it came with %s', (_, photo) => {
    expect(toldBy(photo)).not.toEqual([]);
    expect(toldBy(strippedJpeg(photo)!)).toEqual([]);
  });

  it.each(Object.entries(REAL_JPEGS))('draws the same pixels (%s)', (_, jpeg) => {
    const photo = joined([withSegments(jpeg(), exifSegment(), xmp, comment), film]);
    const stored = strippedJpeg(photo)!;
    expect(pixels(stored)).toEqual(pixels(jpeg()));
    // Stripped once is stripped: nothing more goes the second time.
    expect(strippedJpeg(stored)).toEqual(stored);
  });

  it('is the same bytes whatever stood between its parts', () => {
    const plain = strippedJpeg(baseline)!;
    for (let seed = 1; seed <= 40; seed += 1) {
      // Notes of any marker a camera uses, in any number, and any bytes behind the end.
      const notes = Array.from({ length: seed % 7 }, (_, n) =>
        segment(0xe0 + ((seed * 5 + n * 3) % 16), asciiBytes(`${seed} ${n} ${PLACE}`)),
      );
      const behind = Array.from({ length: seed * 9 }, (_, n) => (n * seed * 31) & 0xff);
      expect(strippedJpeg(joined([withSegments(baseline, ...notes), behind]))).toEqual(plain);
    }
  });

  it.each([true, false])('keeps the way up and nothing else of Exif (big-endian %s)', (big) => {
    const stored = strippedJpeg(withSegments(baseline, exifSegment(6, big), xmp))!;
    const [exif, ...more] = segmentsOf(stored, 0xe1);
    expect(more).toEqual([]);
    expect(exif).toHaveLength('Exif\0\0'.length + 26);
    expect(orientationOf(exif!.subarray(6))).toBe(6);
    expect([jpegOrientation(stored), jpegOrientation(baseline)]).toEqual([6, 1]);
    expect(segmentsOf(strippedJpeg(withSegments(baseline, exifSegment(1, big)))!, 0xe1)).toEqual(
      [],
    );
  });

  it('keeps the colours of its profile, whose parts come in any order, and none of its names', () => {
    const profile = colourProfile({ desc: asciiBytes(PHONE), rXYZ: asciiBytes('red.') });
    const [one, two] = [profile.subarray(0, 100), profile.subarray(100)];
    const stored = strippedJpeg(
      withSegments(baseline, profileSegment(2, 2, two), profileSegment(1, 2, one)),
    )!;
    const [kept, ...more] = segmentsOf(stored, 0xe2);
    expect(more).toEqual([]);
    expect([...kept!.subarray(0, 14)]).toEqual([...asciiBytes('ICC_PROFILE\0'), 1, 1]);
    expect(words(kept)).toContain('red.');
    expect(words(kept)).not.toContain(PHONE);
  });

  it('cuts a profile past one segment into parts again', () => {
    const profile = colourProfile({ A2B0: Array<number>(70_000).fill(7) });
    const parts = [profile.subarray(0, 60_000), profile.subarray(60_000)];
    const stored = strippedJpeg(
      withSegments(baseline, ...parts.map((part, n) => profileSegment(n + 1, 2, part))),
    )!;
    const kept = segmentsOf(stored, 0xe2);
    expect(kept.map((part) => [part[12], part[13]])).toEqual([
      [1, 2],
      [2, 2],
    ]);
    expect(kept.reduce((sum, part) => sum + part.length - 14, 0)).toBeGreaterThan(70_000);
  });

  it.each([
    ['a part of it is missing', profileSegment(1, 2, colourProfile({ rXYZ: [1, 2, 3, 4] }))],
    ['it is no profile', profileSegment(1, 1, Uint8Array.from(asciiBytes(PLACE)))],
  ])('drops a colour profile where %s', (_, part) => {
    expect(segmentsOf(strippedJpeg(withSegments(baseline, part))!, 0xe2)).toEqual([]);
  });

  it('keeps what says how its colours are made, without the small picture or the words behind it', () => {
    const jfif = segment(0xe0, [...asciiBytes('JFIF\0'), 1, 2, 1, 0, 72, 0, 72, 9, 9, ...film]);
    const adobe = segment(0xee, [...asciiBytes('Adobe'), 0, 100, 0, 0, 0, 0, 2, ...film]);
    const bare = joined([baseline.subarray(0, 2), baseline.subarray(20)]);
    const stored = strippedJpeg(withSegments(bare, jfif, adobe))!;
    expect(segmentsOf(stored, 0xe0)[0]).toEqual(
      Uint8Array.from([...asciiBytes('JFIF\0'), 1, 2, 1, 0, 72, 0, 72, 0, 0]),
    );
    expect(segmentsOf(stored, 0xee)[0]).toEqual(
      Uint8Array.from([...asciiBytes('Adobe'), 0, 100, 0, 0, 0, 0, 2]),
    );
  });

  it('keeps a picture cut off in the middle of its scan as far as it goes, and ends it', () => {
    const cut = baseline.subarray(0, baseline.length - 40);
    expect(strippedJpeg(cut)).toEqual(joined([cut, [0xff, 0xd9]]));
  });

  it('ends a picture without an end at the first thing that is not its scan', () => {
    const open = baseline.subarray(0, baseline.length - 2);
    const stored = strippedJpeg(joined([open, [0xff, 0x2a], film]))!;
    expect(stored).toEqual(joined([open, [0xff, 0xd9]]));
  });

  it('reads past a broken byte of a picture whose parts restart, as decoders do', () => {
    const jpeg = REAL_JPEGS.restarts();
    const restart = words(jpeg).indexOf('\xff\xd0');
    const broken = joined([jpeg.subarray(0, restart), [0xff, 0x2a], jpeg.subarray(restart)]);
    expect(strippedJpeg(joined([broken, film]))).toEqual(strippedJpeg(broken));
    expect(strippedJpeg(broken)!.length).toBe(strippedJpeg(jpeg)!.length + 2);
  });

  it.each([
    ['is no JPEG', Uint8Array.from(asciiBytes('GIF89a no picture'))],
    ['ends before its scan', baseline.subarray(0, 60)],
    ['holds no scan', Uint8Array.of(0xff, 0xd8, 0xff, 0xd9)],
    ['has a segment without a length', Uint8Array.of(0xff, 0xd8, 0xff, 0xe1, 0, 1, 0, 0)],
    ['has a second start before its scan', withSegments(baseline, [0xff, 0xd8])],
  ])('is refused where it %s', (_, bytes) => {
    expect(strippedJpeg(bytes)).toBeNull();
  });
});
