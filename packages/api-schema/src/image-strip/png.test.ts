// docs/specs/009-elements/images.md "What a stored picture holds": a PNG.
import { describe, expect, it } from 'vitest';
import { asciiBytes, joined, nameAt, u32be } from '../image-bytes';
import { strippedPng } from './png';
import { colourProfile, film, PHONE, PLACE, png, pngChunk, tiff, toldBy } from './testing-photos';

const chunksOf = (bytes: Uint8Array): string[] => {
  const names: string[] = [];
  for (let at = 8; at < bytes.length; at += 12 + u32be(bytes, at))
    names.push(nameAt(bytes, at + 4));
  return names;
};
const profileChunk = async (profile: Uint8Array<ArrayBuffer>) => {
  const folded = new Blob([profile]).stream().pipeThrough(new CompressionStream('deflate'));
  const data = new Uint8Array(await new Response(folded).arrayBuffer());
  return pngChunk('iCCP', [...asciiBytes(PHONE), 0, 0, ...data]);
};

describe('a PNG as it is stored', () => {
  it('holds its picture and nothing a program or a camera wrote beside it', async () => {
    const told = ['tEXt', 'zTXt', 'iTXt', 'tIME', 'eXIf', 'caBX'].flatMap((name) =>
      pngChunk(name, name === 'eXIf' ? tiff() : asciiBytes(`${PHONE} ${PLACE}`)),
    );
    const photo = joined([png(told, told), film]);
    expect(toldBy(photo)).toHaveLength(3);
    expect(await strippedPng(photo)).toEqual(png());
  });

  it('keeps every chunk that draws it, in its order', async () => {
    const before = ['gAMA', 'cHRM', 'sRGB', 'pHYs', 'acTL', 'fcTL'].flatMap((name) =>
      pngChunk(name, [1, 2, 3, 4]),
    );
    const moving = png(before, [...pngChunk('fcTL', [5]), ...pngChunk('fdAT', [6])]);
    expect(await strippedPng(moving)).toEqual(moving);
  });

  it('keeps the way up and nothing else of Exif', async () => {
    const stored = (await strippedPng(png(pngChunk('eXIf', tiff(6)))))!;
    expect(toldBy(stored)).toEqual([]);
    expect(chunksOf(stored)).toEqual(['IHDR', 'eXIf', 'IDAT', 'IEND']);
  });

  it('keeps the colours of its profile and none of its names', async () => {
    const profile = colourProfile({ desc: asciiBytes(PHONE), rXYZ: asciiBytes('red.') });
    const stored = (await strippedPng(png(await profileChunk(profile))))!;
    expect(chunksOf(stored)).toEqual(['IHDR', 'iCCP', 'IDAT', 'IEND']);
    expect(toldBy(stored)).toEqual([]);
    expect(await strippedPng(stored)).toEqual(stored);
  });

  it('reads the first profile and the first way up alone, however many follow', async () => {
    const [red, green] = ['red.', 'grn.'].map((said) => colourProfile({ rXYZ: asciiBytes(said) }));
    const [first, second] = [await profileChunk(red!), await profileChunk(green!)];
    const alone = await strippedPng(png([...first, ...pngChunk('eXIf', tiff(6))]));
    const several = [
      ...first,
      ...second,
      ...pngChunk('eXIf', tiff(6)),
      ...pngChunk('eXIf', tiff(3)),
    ];
    expect(await strippedPng(png(several))).toEqual(alone);
  });

  it.each([
    ['is no profile', profileChunk(Uint8Array.from(asciiBytes(PLACE)))],
    ['does not unfold', pngChunk('iCCP', [...asciiBytes(PHONE), 0, 0, 1, 2, 3])],
    ['has no name', pngChunk('iCCP', [0, 0, 1])],
    ['is folded in a way nobody knows', pngChunk('iCCP', [65, 0, 9, 1])],
    // 5 MB of nothing in some 5 kB.
    ['unfolds to more than any profile holds', profileChunk(new Uint8Array(5 * 1024 * 1024))],
  ])('drops a colour profile that %s', async (_, chunk) => {
    expect(await strippedPng(png(await chunk))).toEqual(png());
  });

  it('keeps one cut off as far as it goes, and ends it', async () => {
    const whole = png();
    const stored = (await strippedPng(whole.subarray(0, whole.length - 20)))!;
    expect(chunksOf(stored)).toEqual(['IHDR', 'IDAT', 'IEND']);
    const noted = png([], pngChunk('tEXt', asciiBytes(PLACE)));
    expect(await strippedPng(noted.subarray(0, noted.length - 20))).toEqual(png());
  });

  it('is refused where it holds no pixels', async () => {
    expect(await strippedPng(png().subarray(0, 40))).toBeNull();
  });
});
