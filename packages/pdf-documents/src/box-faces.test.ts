import { describe, expect, it } from 'vitest';
import {
  BoxFaces,
  FileFontNames,
  boxFaceFile,
  boxFaceFiles,
  nearestStyle,
  rangePairs,
} from './box-faces';

// editing-text.md "Missing glyphs": a file's font is known by its name, and a character it lacks is looked for in the
// same family, its stand-in, the default family, then the mark faces, each at the face nearest its weight and slant.

const families = (base: string, bold = false, italic = false) =>
  BoxFaces.chain({
    ...FileFontNames.read(base),
    ...(bold ? { bold } : {}),
    ...(italic ? { italic } : {}),
  }).map((step) => `${step.answer}:${step.family}`);

const firstFiles = (base: string) =>
  BoxFaces.chain(FileFontNames.read(base))[0]!.files.map((each) => each.file);

describe('a file font’s name', () => {
  it.each([
    ['Helvetica', { family: 'Helvetica', bold: false, italic: false }],
    ['ABCDEF+Arial-BoldMT', { family: 'Arial', bold: true, italic: false }],
    ['Arial,BoldItalic', { family: 'Arial', bold: true, italic: true }],
    ['TimesNewRomanPS-ItalicMT', { family: 'TimesNewRomanPS', bold: false, italic: true }],
    ['Helvetica-Oblique', { family: 'Helvetica', bold: false, italic: true }],
    ['Times-Roman', { family: 'Times', bold: false, italic: false }],
    ['  ', { family: '', bold: false, italic: false }],
  ])('reads %s as its family, weight and slant', (base, read) => {
    expect(FileFontNames.read(base)).toEqual(read);
  });
});

describe('the faces a missing character is looked for in', () => {
  it('starts with the family itself where LiveDoc serves it', () => {
    expect(families('ABCDEF+Lora-Regular')).toEqual([
      'family:Lora',
      'default:Arimo',
      'script:Noto Sans',
    ]);
  });

  it('takes a named family’s stand-in, PostScript endings and spacing ignored', () => {
    expect(families('Helvetica')).toEqual(['substitute:Arimo', 'script:Noto Sans']);
    expect(families('TimesNewRomanPSMT')[0]).toBe('substitute:Tinos');
    expect(families('Times-Bold')[0]).toBe('substitute:Tinos');
    expect(families('Courier')[0]).toBe('substitute:Cousine');
    expect(families('Calibri,Bold')[0]).toBe('substitute:Carlito');
    expect(families('ComicSansMS')[0]).toBe('substitute:Comic Neue');
  });

  it('falls to the default family for one the catalogue does not know, or one with no stand-in', () => {
    expect(families('Frutiger-Light')).toEqual(['default:Arimo', 'script:Noto Sans']);
    expect(families('Verdana')).toEqual(['default:Arimo', 'script:Noto Sans']);
  });

  it('takes the face nearest the fragment’s weight and slant, Latin first', () => {
    expect(firstFiles('Arial-BoldItalicMT')).toEqual([
      'arimo/files/arimo-latin-700-italic.woff2',
      'arimo/files/arimo-latin-ext-700-italic.woff2',
    ]);
    // Oswald has no italic: its bold upright stands in.
    expect(firstFiles('Oswald-BoldItalic')).toEqual([
      'oswald/files/oswald-latin-700-normal.woff2',
      'oswald/files/oswald-latin-ext-700-normal.woff2',
    ]);
    // Comic Neue is served in Latin alone.
    expect(firstFiles('ComicSansMS')).toEqual([
      'comic-neue/files/comic-neue-latin-400-normal.woff2',
    ]);
  });

  it('looks in the mark faces last, their bold for a bold fragment', () => {
    const regular = BoxFaces.chain(FileFontNames.read('Helvetica')).at(-1)!.files;
    const bold = BoxFaces.chain(FileFontNames.read('Helvetica-Bold')).at(-1)!.files;
    expect(regular.map((each) => each.file)).toContain(
      'noto-sans/files/noto-sans-greek-400-normal.woff2',
    );
    expect(bold.map((each) => each.file)).toContain(
      'noto-sans/files/noto-sans-greek-700-normal.woff2',
    );
    // A script with no bold face takes its regular.
    expect(bold.map((each) => each.file)).toContain(
      'noto-sans-hebrew/files/noto-sans-hebrew-hebrew-400-normal.woff2',
    );
  });

  it('knows each face’s range, and every served style’s files', () => {
    const [latin] = BoxFaces.chain(FileFontNames.read('Helvetica'))[0]!.files;
    expect(latin!.within.some(([first, last]) => 0x41 >= first && 0x41 <= last)).toBe(true);
    expect(rangePairs('U+0000-00FF,U+0131')).toEqual([
      [0, 0xff],
      [0x131, 0x131],
    ]);
    expect(boxFaceFile('lora', 'latin', '700-italic')).toBe(
      'lora/files/lora-latin-700-italic.woff2',
    );
    expect(boxFaceFiles()).toContain('anton/files/anton-latin-ext-400-normal.woff2');
    expect(nearestStyle(['400-normal'], true, true)).toBe('400-normal');
    expect(nearestStyle(['700-normal'], false, false)).toBe('700-normal');
  });

  // editing-text.md "Formatting" (Font): a run in a chosen family looks there first, every character; then on.
  it('starts with a chosen family, every character, at the fragment’s weight and slant', () => {
    const steps = BoxFaces.chain(FileFontNames.read('Helvetica-Bold'), { font: 'Lora' });
    expect(steps.map((step) => [step.answer, step.family])).toEqual([
      ['chosen', 'Lora'],
      ['default', 'Arimo'],
      ['script', 'Noto Sans'],
    ]);
    expect(steps[0]!.files[0]!.file).toBe('lora/files/lora-latin-700-normal.woff2');
  });

  // "The Default font is kept with the box": the box's fallback stands for the default family.
  it('takes the box’s fallback as the default family', () => {
    const steps = BoxFaces.chain(FileFontNames.read('Nonesuch'), { fallback: 'Roboto' });
    expect(steps.map((step) => [step.answer, step.family])).toEqual([
      ['default', 'Roboto'],
      ['script', 'Noto Sans'],
    ]);
    const known = BoxFaces.chain(FileFontNames.read('Helvetica'), { fallback: 'Roboto' });
    expect(known.map((step) => step.family)).toEqual(['Arimo', 'Roboto', 'Noto Sans']);
  });
});

// editing-text.md "Formatting" (Bold and italic): a family's face of a weight and slant is held by the page where the
// page has it, else by the document fonts where they serve the family or its stand-in in it; never faked.
describe('where a family’s face of a weight and slant is held', () => {
  const bold = { bold: true, italic: false };
  const italic = { bold: false, italic: true };
  const lora = { family: 'Lora', faces: [{ bold: false, italic: false }, bold] };

  it('is the page where the page holds that face, matched without regard to case', () => {
    expect(BoxFaces.held('lora', bold, [lora])).toBe('page');
    expect(BoxFaces.held('FooSans', bold, [{ family: 'FooSans', faces: [bold] }])).toBe('page');
  });

  it('is the document fonts where they serve the family or its stand-in in it', () => {
    expect(BoxFaces.held('Lora', italic, [lora])).toBe('served');
    expect(BoxFaces.held('Helvetica', bold, [])).toBe('served');
    expect(BoxFaces.held('ArialMT', italic, [])).toBe('served');
  });

  it('is nowhere where neither holds it', () => {
    expect(BoxFaces.held('Lobster', bold, [])).toBeNull();
    expect(BoxFaces.held('Verdana', bold, [])).toBeNull();
    expect(BoxFaces.held('FooSans', bold, [{ family: 'FooSans', faces: [italic] }])).toBeNull();
    expect(BoxFaces.held('FooSans', bold, [{ family: 'FooSans' }])).toBeNull();
  });
});
