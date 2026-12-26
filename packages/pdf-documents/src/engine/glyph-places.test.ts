// redaction-and-protection.md "What each row reads and removes" (Hidden text: the letters that do not show): how far
// each letter of a text carries, by every way a font says it.
import { PDF, PdfDict, PdfStream } from '@libpdf/core';
import { beforeAll, describe, expect, it } from 'vitest';
import { hidingPage } from '../testing/hidden-ways';
import { glyphBoxes, glyphsShownBy, movedBetween } from './glyph-places';
import { Contents } from './page-leaves';

const FONTS: Readonly<Record<string, string>> = {
  listed:
    '<< /Type /Font /Subtype /TrueType /FirstChar 65 /Widths [500 600] /FontDescriptor << /MissingWidth 250 >> >>',
  drawn:
    '<< /Type /Font /Subtype /Type3 /FontMatrix [.01 0 0 .01 0 0] /FirstChar 65 /Widths [50 60] >>',
  standard: '<< /Type /Font /Subtype /Type1 /BaseFont /Helvetica >>',
  symbols: '<< /Type /Font /Subtype /Type1 /BaseFont /Symbol >>',
  unknown: '<< /Type /Font /Subtype /Type1 /BaseFont /Nowhere >>',
  composed:
    '<< /Type /Font /Subtype /Type0 /Encoding /Identity-H /DescendantFonts [<< /DW 900 /W [1 [300 400] 5 7 200] >>] >>',
  mapped: '<< /Type /Font /Subtype /Type0 /Encoding /UniJIS-UCS2-H /DescendantFonts [<< >>] >>',
  headless: '<< /Type /Font /Subtype /Type0 /Encoding /Identity-H >>',
};

const streamOf = (content: string): PdfStream =>
  PdfStream.fromDict({}, new TextEncoder().encode(content));

let pdf: PDF;
let contents: Contents;

/** How far each letter of `shown` carries in a font, `setting` said before it. */
function advances(font: string, shown: string, setting = ''): number[] | null {
  const page = pdf.getPages()[0]!.dict;
  const resources = contents.page(page)!.resources;
  const read = new Contents(pdf).page(
    PdfDict.of({ Contents: pdf.register(streamOf(`BT /${font} 10 Tf ${setting} ${shown} ET`)) }),
  )!;
  const glyphs = glyphsShownBy(pdf, { drawn: read.drawn, resources }, 0);
  return glyphs && glyphs.items.map((item) => (typeof item === 'number' ? item : item.advance));
}

beforeAll(async () => {
  const named = Object.entries(FONTS).map(([name, font]) => `/${name} ${font}`);
  pdf = await PDF.load(hidingPage('', { resources: `/Font << ${named.join(' ')} >>` }));
  contents = new Contents(pdf);
});

describe('glyphsShownBy', () => {
  it.each([
    ['listed', '(ABC)', '', [500, 600, 250]],
    ['drawn', '(AB)', '', [500, 600]],
    ['standard', '(A i)', '', [667, 278, 222]],
    ['standard', '(A i)', '1 Tc 2 Tw', [767, 578, 322]],
    ['listed', '[-20 (A) 30 (B)]', '', null],
    ['composed', '<00010002000600080001>', '', [300, 400, 200, 900, 300]],
  ])('says how far letters of a %s font carry: %s', (font, shown, setting, expected) => {
    const word = shown.startsWith('[') ? 'TJ' : 'Tj';
    expect(advances(font, `${shown} ${word}`, setting)).toEqual(expected ?? [-20, 500, 30, 600]);
  });

  it.each(['symbols', 'unknown', 'mapped', 'headless', 'nowhere'])(
    'says nothing of a font that is not plain to read: %s',
    (font) => {
      expect(advances(font, '(AB) Tj')).toBeNull();
    },
  );

  it('says nothing of codes cut short, or of none a reader draws by themselves', () => {
    expect(advances('composed', '<000100> Tj')).toBeNull();
    expect(advances('standard', '<01> Tj')).toBeNull();
    expect(advances('standard', '(A) Tj', '/G gs')).toBeNull();
  });
});

describe('where letters stand', () => {
  it('starts at the first letter, whatever the text is moved by before it', () => {
    const items = [-500, { code: [65], advance: 500 }, 100, { code: [66], advance: 600 }];
    expect(glyphBoxes({ items }, 10, [1, 0, 0, 1, 100, 50])).toEqual([
      [100, 47, 105, 60],
      [104, 47, 110, 60],
    ]);
  });

  it('measures how far apart two texts start by the later’s own size', () => {
    expect(movedBetween([1, 0, 0, 1, 10, 5], [2, 0, 0, 2, 30, 5], 10)).toBe(-1000);
    expect(movedBetween([1, 0, 0, 1, 10, 5], [0, 0, 0, 0, 30, 5], 10)).toBeNull();
  });
});
