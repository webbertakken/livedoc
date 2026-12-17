import { describe, expect, it } from 'vitest';
import { MARK_FONTS } from '@livedoc/pdf-documents';
import { glyphsNote, pdfFontMenu } from './pdf-font-menu';

// editing-text.md "Formatting" (Font): the selection's own font first, then the page's other fonts, a family once each
// and each saying how many glyphs it holds, then the document fonts the page does not hold.
describe('a PDF text box’s Font menu', () => {
  const page = [
    { family: 'Helvetica', faces: [] },
    { family: 'Garamond', glyphs: 38, faces: [] },
    { family: 'lora', glyphs: 1, faces: [] },
  ];

  it('leads with the own font and the page’s others, then the document fonts the page does not hold', () => {
    const menu = pdfFontMenu('Garamond', page);
    expect(menu.families.slice(0, 3)).toEqual(['Garamond', 'Helvetica', 'lora']);
    expect(menu.families.slice(3)).toEqual(MARK_FONTS.filter((each) => each !== 'Lora'));
    expect(menu.layout).toEqual({ leading: 3, notes: { Garamond: '38 glyphs', lora: '1 glyph' } });
  });

  it('lists the own font alone where the page names no font, and the document fonts after it', () => {
    expect(pdfFontMenu('Helvetica', []).families).toEqual([
      'Helvetica',
      ...MARK_FONTS.filter((each) => each !== 'Helvetica'),
    ]);
    expect(pdfFontMenu('', []).families).toEqual(MARK_FONTS);
  });

  it('says a count in glyphs, one alone', () => {
    expect(glyphsNote(1)).toBe('1 glyph');
    expect(glyphsNote(2_048)).toBe('2,048 glyphs');
  });
});
