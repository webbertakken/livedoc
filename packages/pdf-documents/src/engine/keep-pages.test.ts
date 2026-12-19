// organising-pages.md "Deleting, extracting and replacing": an extracted document is the bake with only the pages
// extracted, the other pages gone as a delete takes them, so the fields of the pages kept travel with them.
import { describe, expect, it } from 'vitest';
import { protectedPdf, rawPdf, stream, textPdf } from '../testing/fixtures';
import { keepPages } from './keep-pages';
import { openWriter } from './writer';

const textOf = async (bytes: Uint8Array, password: string | null = null) => {
  const pdf = (await openWriter(bytes, password))!;
  return pdf.getPages().map((page) => page.extractText().text);
};

/** Two pages, each with its own words and its own text field. */
const twoFields = () =>
  rawPdf([
    '<< /Type /Catalog /Pages 2 0 R /AcroForm << /Fields [5 0 R 6 0 R] >> >>',
    '<< /Type /Pages /Kids [3 0 R 4 0 R] /Count 2 >>',
    '<< /Type /Page /Parent 2 0 R /MediaBox [0 0 612 792] /Contents 7 0 R /Annots [5 0 R] >>',
    '<< /Type /Page /Parent 2 0 R /MediaBox [0 0 612 792] /Contents 8 0 R /Annots [6 0 R] >>',
    '<< /Type /Annot /Subtype /Widget /FT /Tx /T (one) /V (Ada) /Rect [72 700 272 720] /P 3 0 R >>',
    '<< /Type /Annot /Subtype /Widget /FT /Tx /T (two) /V (Grace) /Rect [72 700 272 720] /P 4 0 R >>',
    stream('', 'BT /F1 12 Tf 72 720 Td (Words of page one) Tj ET'),
    stream('', 'BT /F1 12 Tf 72 720 Td (Words of page two) Tj ET'),
  ]);

const holds = (bytes: Uint8Array, text: string): boolean =>
  new TextDecoder('latin1').decode(bytes).includes(text);

describe('keepPages', () => {
  it('is a new PDF of the pages kept, in the file order, the file untouched', async () => {
    const file = await textPdf(4);
    const before = file.slice();
    const kept = (await keepPages(file, [1, 3], null))!;
    expect(kept.of).toBe(4);
    expect(await textOf(kept.bytes)).toEqual([
      expect.stringContaining('Page 2'),
      expect.stringContaining('Page 4'),
    ]);
    expect(file).toEqual(before);
  });

  it('keeps the fields of the pages kept, and none of the pages gone', async () => {
    const kept = (await keepPages(twoFields(), [1], null))!;
    const pdf = (await openWriter(kept.bytes, null))!;
    expect(
      pdf
        .getForm()
        ?.getFields()
        .map((field) => field.name),
    ).toEqual(['two']);
    expect(holds(kept.bytes, 'Words of page one')).toBe(false);
    expect(holds(kept.bytes, 'Words of page two')).toBe(true);
  });

  it('keeps every page where all are asked for', async () => {
    const kept = (await keepPages(await textPdf(2), [0, 1], null))!;
    expect(await textOf(kept.bytes)).toHaveLength(2);
  });

  it('opens a protected file with its password, and keeps it protected', async () => {
    const file = await protectedPdf({ userPassword: 'open sesame' });
    const kept = (await keepPages(file, [0], 'open sesame'))!;
    expect(await openWriter(kept.bytes, null)).toBeNull();
    expect(await openWriter(kept.bytes, 'open sesame')).not.toBeNull();
    expect(await keepPages(file, [0], 'wrong')).toBeNull();
  });

  it('is none for no page, a page not there, or a file it cannot read', async () => {
    const file = await textPdf(2);
    expect(await keepPages(file, [], null)).toBeNull();
    expect(await keepPages(file, [2], null)).toBeNull();
    expect(await keepPages(file, [-1], null)).toBeNull();
    expect(await keepPages(file, [0.5], null)).toBeNull();
    expect(await keepPages(new Uint8Array([1, 2, 3]), [0], null)).toBeNull();
  });
});
