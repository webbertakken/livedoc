// document-tools.md "Fonts": a font named without its subset's tag, typed by its subtype, its descendant's and its
// font file's, embedded whole or as a subset or not at all, its encoding named; each listed once, by name.
import { describe, expect, it } from 'vitest';
import { FileFonts, type FontDescribed } from './file-fonts';

const font = (over: Partial<FontDescribed>): FontDescribed => ({
  base: 'Helvetica',
  subtype: 'Type1',
  descendant: null,
  file: null,
  fileSubtype: null,
  encoding: null,
  ...over,
});

describe('a font as listed', () => {
  it('takes the subset’s tag off its name, and names a font with none', () => {
    expect(FileFonts.nameOf('ABCDEF+Arial-BoldMT')).toBe('Arial-BoldMT');
    expect(FileFonts.nameOf('')).toBe('Unnamed');
  });

  it('types it by its subtype, its descendant and its font file', () => {
    expect(FileFonts.of(font({ subtype: 'TrueType', file: 'FontFile2' })).kind).toBe('truetype');
    expect(
      FileFonts.of(font({ subtype: 'Type1', file: 'FontFile3', fileSubtype: 'OpenType' })).kind,
    ).toBe('opentype');
    expect(FileFonts.of(font({ subtype: 'Type0', descendant: 'CIDFontType2' })).kind).toBe(
      'cid-truetype',
    );
    expect(FileFonts.of(font({ subtype: 'Type0', descendant: 'CIDFontType0' })).kind).toBe(
      'cid-type0',
    );
  });

  it('says whether it is embedded, whole or as a subset, and names its encoding', () => {
    expect(FileFonts.of(font({}))).toEqual({
      name: 'Helvetica',
      kind: 'type1',
      embedding: 'not-embedded',
      encoding: 'Built-in',
    });
    expect(
      FileFonts.of(
        font({ base: 'QWERTY+Inter', file: 'FontFile2', encoding: { name: 'Identity-H' } }),
      ),
    ).toMatchObject({ embedding: 'subset', encoding: 'Identity-H' });
    expect(FileFonts.of(font({ file: 'FontFile', encoding: 'custom' }))).toMatchObject({
      embedding: 'embedded',
      encoding: 'Custom',
    });
  });

  it('lists each once, by name', () => {
    const a = FileFonts.of(font({ base: 'Zapf' }));
    const b = FileFonts.of(font({ base: 'ABCDEF+Arial', file: 'FontFile2' }));
    expect(FileFonts.listed([a, b, a]).map(({ name }) => name)).toEqual(['Arial', 'Zapf']);
  });
});
