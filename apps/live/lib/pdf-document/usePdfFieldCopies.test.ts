import { describe, expect, it } from 'vitest';
import { FIELD_GRID_FORM, PdfFieldGridCopy, readGridForm } from './usePdfFieldCopies';

// building-fields.md "Arranging fields": The copies' grid.
describe('readGridForm', () => {
  it('reads counts and gaps, a comma as a point', () => {
    expect(readGridForm(FIELD_GRID_FORM)).toEqual({ across: 1, down: 2, gapAcross: 2, gapDown: 2 });
    expect(readGridForm({ across: ' 3 ', down: '20', gapAcross: '0', gapDown: '2,5' })).toEqual({
      across: 3,
      down: 20,
      gapAcross: 0,
      gapDown: 2.5,
    });
  });

  it('refuses a count that is no whole number from 1 to 20, naming its field', () => {
    for (const across of ['0', '21', '1.5', '', 'two'])
      expect(readGridForm({ ...FIELD_GRID_FORM, across })).toEqual({
        field: 'across',
        words: PdfFieldGridCopy.count,
      });
    expect(readGridForm({ ...FIELD_GRID_FORM, down: '-1' })).toMatchObject({ field: 'down' });
  });

  it('refuses a gap outside 0 to 100 mm', () => {
    for (const gapDown of ['-1', '101', '', 'wide'])
      expect(readGridForm({ ...FIELD_GRID_FORM, gapDown })).toEqual({
        field: 'gapDown',
        words: PdfFieldGridCopy.gap,
      });
    expect(readGridForm({ ...FIELD_GRID_FORM, gapAcross: 'x' })).toMatchObject({
      field: 'gapAcross',
    });
  });
});
