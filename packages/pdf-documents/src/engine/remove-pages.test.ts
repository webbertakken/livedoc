// organising-pages.md "In the file": a deleted page leaves the baked file with what only it reaches, its fields'
// widgets, its structure, the named places on it, the links to it and an open action to it; a bookmark to it keeps
// its title; anything else naming it names nothing; and no byte of it is written.
import { PdfArray, PdfDict, PdfRef, type PDF } from '@libpdf/core';
import { describe, expect, it } from 'vitest';
import { rawPdf, stream, textPdf } from '../testing/fixtures';
import { removePages } from './remove-pages';
import { openWriter } from './writer';

const SECRET = 'Secret words of page two';

/**
 * Three pages. Page two holds the field "two", one widget of the field "split" (its other on page three), its own
 * words, and a structure element; page one links to it by its page, page three by its named place "two"; a bookmark,
 * the open action and a private entry of the catalogue name it.
 */
const threePages = () =>
  rawPdf([
    '<< /Type /Catalog /Pages 2 0 R /AcroForm << /Fields [8 0 R 9 0 R] /CO [8 0 R] >> /Outlines 10 0 R /Names << /Dests 12 0 R >> /OpenAction [4 0 R /Fit] /StructTreeRoot 13 0 R /Private << /Seen 4 0 R >> >>',
    '<< /Type /Pages /Kids [3 0 R 4 0 R 5 0 R] /Count 3 >>',
    '<< /Type /Page /Parent 2 0 R /MediaBox [0 0 612 792] /Contents 6 0 R /Annots [7 0 R] /StructParents 0 >>',
    '<< /Type /Page /Parent 2 0 R /MediaBox [0 0 612 792] /Contents 14 0 R /Annots [8 0 R 16 0 R] /StructParents 1 >>',
    '<< /Type /Page /Parent 2 0 R /MediaBox [0 0 612 792] /Annots [15 0 R 17 0 R] >>',
    stream('', 'BT /F1 12 Tf 72 720 Td (Page one) Tj ET'),
    '<< /Type /Annot /Subtype /Link /Rect [72 700 172 720] /Dest [4 0 R /Fit] >>',
    '<< /Type /Annot /Subtype /Widget /FT /Tx /T (two) /Rect [72 600 272 620] /P 4 0 R >>',
    '<< /FT /Tx /T (split) /Kids [16 0 R 17 0 R] >>',
    '<< /Type /Outlines /First 11 0 R /Last 11 0 R /Count 1 >>',
    '<< /Title (Page two) /Parent 10 0 R /Dest [4 0 R /Fit] >>',
    '<< /Names [(three) [5 0 R /Fit] (two) [4 0 R /XYZ 0 792 0]] >>',
    '<< /Type /StructTreeRoot /K 18 0 R /ParentTree << /Nums [0 [19 0 R] 1 [20 0 R]] >> >>',
    stream('', `BT /F1 12 Tf 72 720 Td (${SECRET}) Tj ET`),
    '<< /Type /Annot /Subtype /Link /Rect [72 700 172 720] /Dest (two) >>',
    '<< /Type /Annot /Subtype /Widget /Parent 9 0 R /Rect [72 500 272 520] /P 4 0 R >>',
    '<< /Type /Annot /Subtype /Widget /Parent 9 0 R /Rect [72 500 272 520] /P 5 0 R >>',
    '<< /Type /StructElem /S /Document /P 13 0 R /K [19 0 R 20 0 R] >>',
    '<< /Type /StructElem /S /P /P 18 0 R /Pg 3 0 R /K 0 >>',
    '<< /Type /StructElem /S /P /P 18 0 R /Pg 4 0 R /K 0 >>',
  ]);

const holds = (bytes: Uint8Array, text: string): boolean =>
  new TextDecoder('latin1').decode(bytes).includes(text);

async function opened(bytes: Uint8Array): Promise<PDF> {
  const pdf = await openWriter(bytes, null);
  if (!pdf) throw new Error('the file did not open');
  return pdf;
}

const dictAt = (pdf: PDF, value: unknown): PdfDict => {
  const read = value instanceof PdfRef ? pdf.getObject(value) : value;
  if (!(read instanceof PdfDict)) throw new Error('not a dictionary');
  return read;
};

const arrayAt = (pdf: PDF, value: unknown): PdfArray => {
  const read = value instanceof PdfRef ? pdf.getObject(value) : value;
  if (!(read instanceof PdfArray)) throw new Error('not an array');
  return read;
};

describe('removing pages', () => {
  it('takes the page and what only it reaches, and writes no byte of it', async () => {
    const stored = threePages();
    expect(holds(stored, SECRET)).toBe(true);
    const pdf = await opened(stored);
    const removed = removePages(pdf, [1]);
    expect(removed).toEqual({
      count: 1,
      fields: ['two'],
      links: 2,
      bookmarks: 1,
      places: 1,
      // The calculation order's entry for the field, and the catalogue's private entry.
      other: 2,
    });
    const written = await pdf.save();
    expect(holds(written, SECRET)).toBe(false);

    const read = await opened(written);
    expect(read.getPageCount()).toBe(2);
    const catalog = read.getCatalog();
    const form = dictAt(read, catalog.get('AcroForm'));
    const fields = arrayAt(read, form.get('Fields'));
    expect(fields.length).toBe(1);
    const split = dictAt(read, fields.at(0));
    expect(split.getString('T')?.asString()).toBe('split');
    expect(arrayAt(read, split.get('Kids')).length).toBe(1);
    expect(arrayAt(read, form.get('CO')).length).toBe(0);
    const bookmark = dictAt(read, dictAt(read, catalog.get('Outlines')).get('First'));
    expect(bookmark.getString('Title')?.asString()).toBe('Page two');
    expect(bookmark.has('Dest')).toBe(false);
    const places = dictAt(read, dictAt(read, catalog.get('Names')).get('Dests'));
    expect(arrayAt(read, places.get('Names')).length).toBe(2);
    expect(catalog.has('OpenAction')).toBe(false);
    expect(dictAt(read, catalog.get('Private')).has('Seen')).toBe(false);
    const [one, three] = read.getPages();
    expect(arrayAt(read, one!.dict.get('Annots')).length).toBe(0);
    expect(arrayAt(read, three!.dict.get('Annots')).length).toBe(1);
    const root = dictAt(read, catalog.get('StructTreeRoot'));
    const document = dictAt(read, root.get('K'));
    expect(arrayAt(read, document.get('K')).length).toBe(1);
    const nums = arrayAt(read, dictAt(read, root.get('ParentTree')).get('Nums'));
    expect(nums.length).toBe(2);
  });

  it('removes nothing where no page is named', async () => {
    const pdf = await opened(threePages());
    expect(removePages(pdf, [7, -1])).toEqual({
      count: 0,
      fields: [],
      links: 0,
      bookmarks: 0,
      places: 0,
      other: 0,
    });
    expect(pdf.getPageCount()).toBe(3);
  });

  it('keeps a structure element that lies on a page that stays too, without the content of the page removed', async () => {
    const pdf = await opened(
      rawPdf([
        '<< /Type /Catalog /Pages 2 0 R /StructTreeRoot 5 0 R >>',
        '<< /Type /Pages /Kids [3 0 R 4 0 R] /Count 2 >>',
        '<< /Type /Page /Parent 2 0 R /MediaBox [0 0 612 792] >>',
        '<< /Type /Page /Parent 2 0 R /MediaBox [0 0 612 792] >>',
        '<< /Type /StructTreeRoot /K 6 0 R >>',
        '<< /Type /StructElem /S /P /P 5 0 R /Pg 3 0 R /K [0 << /Type /MCR /Pg 4 0 R /MCID 0 >> << /MCID 1 /Pg 4 0 R >>] >>',
      ]),
    );
    removePages(pdf, [1]);
    const root = dictAt(pdf, pdf.getCatalog().get('StructTreeRoot'));
    const paragraph = dictAt(pdf, root.get('K'));
    expect(arrayAt(pdf, paragraph.get('K')).toArray()).toHaveLength(1);
  });

  it('follows every way a file leads to a page: names, older names, actions and nested fields', async () => {
    const pdf = await opened(
      rawPdf([
        '<< /Type /Catalog /Pages 2 0 R /Names << /Dests 6 0 R >> /Dests << /old [4 0 R /Fit] /kept [3 0 R /Fit] >> /Outlines 9 0 R /OpenAction << /S /GoTo /D (deep) >> /AcroForm << /Fields [11 0 R] >> /StructTreeRoot 15 0 R >>',
        '<< /Type /Pages /Kids [3 0 R 4 0 R 5 0 R] /Count 3 >>',
        '<< /Type /Page /Parent 2 0 R /MediaBox [0 0 612 792] /Annots [13 0 R 14 0 R 18 0 R] >>',
        '<< /Type /Page /Parent 2 0 R /MediaBox [0 0 612 792] /Annots [12 0 R] /StructParents 4 >>',
        '<< /Type /Page /Parent 2 0 R /MediaBox [0 0 612 792] >>',
        '<< /Kids [7 0 R 8 0 R] >>',
        '<< /Limits [(a) (b)] /Names [(a) [3 0 R /Fit] (b) << /D [5 0 R /Fit] >>] >>',
        '<< /Limits [(deep) (deep)] /Names [(deep) << /D [4 0 R /Fit] >>] >>',
        '<< /Type /Outlines /First 10 0 R /Last 10 0 R /Count 1 >>',
        '<< /Title (Deep) /Parent 9 0 R /A << /S /GoTo /D (deep) >> >>',
        '<< /T (form) /Kids [12 0 R] >>',
        '<< /Type /Annot /Subtype /Widget /FT /Tx /T (two) /Parent 11 0 R /Rect [0 0 10 10] /StructParent 7 >>',
        '<< /Type /Annot /Subtype /Widget /FT /Btn /Rect [0 0 10 10] /A << /S /GoTo /D /old >> >>',
        '<< /Type /Annot /Subtype /Link /Rect [0 0 10 10] /A << /S /URI /URI (https://example.com) >> >>',
        '<< /Type /StructTreeRoot /K [16 0 R 17 0 R] /ParentTree << /Kids [<< /Nums [4 [16 0 R] 7 17 0 R] >>] >> >>',
        '<< /Type /StructElem /S /P /K << /Type /MCR /Pg 4 0 R /MCID 0 >> >>',
        '<< /Type /StructElem /S /Form /Pg 3 0 R /K [<< /Type /OBJR /Obj 12 0 R >>] >>',
        '<< /Type /Annot /Subtype /Link /Rect [0 0 10 10] /Dest /old >>',
      ]),
    );
    const removed = removePages(pdf, [1, 1]);
    expect(removed).toMatchObject({
      count: 1,
      fields: ['form', 'form.two'],
      links: 1,
      bookmarks: 1,
      places: 2,
    });
    const catalog = pdf.getCatalog();
    expect(catalog.has('OpenAction')).toBe(false);
    expect([...dictAt(pdf, catalog.get('Dests')).keys()].map((key) => key.value)).toEqual(['kept']);
    expect(dictAt(pdf, dictAt(pdf, catalog.get('Outlines')).get('First')).has('A')).toBe(false);
    const [one] = pdf.getPages();
    const marks = arrayAt(pdf, one!.dict.get('Annots'));
    expect(marks.length).toBe(2);
    expect(dictAt(pdf, marks.at(0)).has('A')).toBe(false);
    expect(arrayAt(pdf, dictAt(pdf, catalog.get('AcroForm')).get('Fields')).length).toBe(0);
    const root = dictAt(pdf, catalog.get('StructTreeRoot'));
    expect(arrayAt(pdf, root.get('K')).length).toBe(0);
  });

  it('removes a page from a file with no form, no outline and no structure', async () => {
    const pdf = await opened(await textPdf(2));
    expect(removePages(pdf, [0])).toMatchObject({ count: 1, fields: [], links: 0 });
    expect(pdf.getPageCount()).toBe(1);
  });
});
