import { MARK_FACE_DATA, MARK_FONT_DATA, MarkFaceSlices } from '@livedoc/pdf-documents';
import { afterEach, describe, expect, it, vi } from 'vitest';
import {
  addMarkFaces,
  addMarkFont,
  addMarkFontMenuFaces,
  facesStackOf,
  MARK_FONT_MENU,
  markFacesStack,
} from './pdf-mark-faces';
import { TYPED_FACES } from './pdf-typed';

/** The FontFace a browser makes, as the test needs it: what it was made with. */
class FakeFontFace {
  readonly family: string;
  readonly source: string;
  readonly descriptors: FontFaceDescriptors;
  constructor(family: string, source: string, descriptors: FontFaceDescriptors) {
    this.family = family;
    this.source = source;
    this.descriptors = descriptors;
  }
}

const added = (add: ReturnType<typeof vi.fn>) =>
  add.mock.calls.map(([face]) => face as FakeFontFace);

afterEach(() => {
  vi.unstubAllGlobals();
  vi.restoreAllMocks();
});

// marks.md "Laying out": the surface draws the mark faces too, from the same files, added once; a mark in Chinese,
// Japanese or Korean in its region's family alone, its slices added the first time a mark in it is drawn.
describe('the mark faces on the surface', () => {
  it('draws a mark in the mark faces, its region alone before symbols, or in Helvetica', () => {
    // Each family once, in the order a character is looked for: Noto Sans first, the further scripts, the region,
    // then symbols and emoji, then the browser's own.
    expect(markFacesStack('jp')).toMatch(
      /^"LiveDoc Noto Sans", "LiveDoc Noto Sans Hebrew", "LiveDoc Noto Sans Arabic", .+, "LiveDoc Noto Sans JP", "LiveDoc Noto Sans Symbols", "LiveDoc Noto Sans Symbols 2", "LiveDoc Noto Emoji", sans-serif$/,
    );
    expect(markFacesStack('jp').split(', ')).toHaveLength(24);
    expect(markFacesStack('kr')).not.toContain('Noto Sans SC');
    expect(facesStackOf({ faces: 'embedded', region: 'sc' })).toBe(markFacesStack('sc'));
    expect(facesStackOf({ faces: 'helvetica', region: 'sc' })).toBe(TYPED_FACES);
  });

  it('adds every face once a page, each with its range and weight, from its file', async () => {
    vi.stubGlobal('FontFace', FakeFontFace);
    const add = vi.fn();
    const fonts = { add } as unknown as FontFaceSet;
    await addMarkFaces(null, fonts);
    await addMarkFaces(null, fonts);
    expect(add).toHaveBeenCalledTimes(MARK_FACE_DATA.length);
    const [greek] = added(add).filter((face) => face.source.includes('noto-sans-greek-700-normal'));
    expect(greek).toMatchObject({
      family: 'LiveDoc Noto Sans',
      descriptors: {
        weight: '700',
        display: 'swap',
        unicodeRange: expect.stringMatching(/U\+37/),
      },
    });
    expect(greek!.source).toMatch(/^url\(".+\.woff2"\) format\("woff2"\)$/);
  });

  it('adds a region slices once, the first time a mark in it is drawn', async () => {
    vi.stubGlobal('FontFace', FakeFontFace);
    const add = vi.fn();
    const fonts = { add } as unknown as FontFaceSet;
    await addMarkFaces('kr', fonts);
    await addMarkFaces('kr', fonts);
    const slices = await MarkFaceSlices.load('kr');
    expect(add).toHaveBeenCalledTimes(MARK_FACE_DATA.length + slices.length);
    const korean = added(add).filter((face) => face.family === 'LiveDoc Noto Sans KR');
    expect(korean).toHaveLength(slices.length);
    expect(korean[0]!.descriptors).toMatchObject({ weight: '400', unicodeRange: slices[0]!.range });
  });

  it('tries a region again where its slices did not load', async () => {
    vi.stubGlobal('FontFace', FakeFontFace);
    const add = vi.fn();
    const fonts = { add } as unknown as FontFaceSet;
    const load = vi.spyOn(MarkFaceSlices, 'load').mockRejectedValueOnce(new Error('offline'));
    await addMarkFaces('sc', fonts);
    expect(added(add).some((face) => face.family === 'LiveDoc Noto Sans SC')).toBe(false);
    await addMarkFaces('sc', fonts);
    expect(load).toHaveBeenCalledTimes(2);
    expect(added(add).some((face) => face.family === 'LiveDoc Noto Sans SC')).toBe(true);
  });
});

// marks.md "Laying out": a mark in a chosen font is drawn in its family first, from the files the bake embeds.
describe('a chosen font on the surface', () => {
  it('draws a mark in its family first, then the mark faces', () => {
    expect(facesStackOf({ faces: 'embedded', region: 'jp', font: 'Lora' })).toBe(
      `"LiveDoc Lora", ${markFacesStack('jp')}`,
    );
  });

  it('adds the family once a page, each subset with its range, regular, from its file', () => {
    vi.stubGlobal('FontFace', FakeFontFace);
    const add = vi.fn();
    const fonts = { add } as unknown as FontFaceSet;
    addMarkFont('Lora', fonts);
    addMarkFont('Lora', fonts);
    const lora = MARK_FONT_DATA.filter((face) => face.family === 'Lora');
    expect(add).toHaveBeenCalledTimes(lora.length);
    expect(added(add)[0]).toMatchObject({
      family: 'LiveDoc Lora',
      descriptors: { weight: '400', display: 'swap', unicodeRange: lora[0]!.range },
    });
    expect(added(add)[0]!.source).toMatch(/lora-latin-400-normal.*\.woff2"\) format\("woff2"\)$/);
    addMarkFont('Caveat', fonts);
    expect(added(add).at(-1)!.family).toBe('LiveDoc Caveat');
  });

  // marks.md "Changing a mark": the Font menu lists Helvetica, then the served families, each in its own face.
  it('adds every served family of the Font menu as it opens, Helvetica first in the menu', () => {
    vi.stubGlobal('FontFace', FakeFontFace);
    const add = vi.fn();
    addMarkFontMenuFaces({ add } as unknown as FontFaceSet);
    expect(new Set(added(add).map((face) => face.family))).toEqual(
      new Set(MARK_FONT_MENU.slice(1).map((family) => `LiveDoc ${family}`)),
    );
    expect(MARK_FONT_MENU[0]).toBe('Helvetica');
  });
});
