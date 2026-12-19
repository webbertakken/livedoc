// organising-pages.md "Combining files": each file's pages chosen, in the list's order, with their marks, links and
// fields; a field whose name a file before it took renamed "name#2"; a signature field emptied; a link to a named
// place led to its page; one bookmark a file holding the file's own; protection lifted, permissions honoured.
import { PdfArray, PdfDict, PdfRef, PdfString, type PDF } from '@libpdf/core';
import { describe, expect, it } from 'vitest';
import { outlinePdf, protectedPdf, rawPdf, stream, textPdf } from '../testing/fixtures';
import type { CombineSource } from '../engine-contract';
import { combinePdfs } from './combine-pdfs';
import { openWriter } from './writer';

const source = (
  bytes: Uint8Array,
  pages: number[],
  title: string,
  password: string | null = null,
): CombineSource => ({
  bytes,
  pages,
  title,
  password,
  own: false,
});

const opened = async (bytes: Uint8Array): Promise<PDF> => (await openWriter(bytes, null))!;

const textOf = async (bytes: Uint8Array) =>
  (await opened(bytes)).getPages().map((page) => page.extractText().text);

const dictOf = (pdf: PDF, value: unknown): PdfDict | null => {
  const read = value instanceof PdfRef ? pdf.getObject(value) : value;
  return read instanceof PdfDict ? read : null;
};

const titleOf = (dict: PdfDict) => (dict.get('Title') as PdfString).asString();

/** The outline as titles, each with the bookmarks under it. */
type Tree = { title: string; kids: Tree[] };
function outlineOf(pdf: PDF): Tree[] {
  const walk = (parent: PdfDict | null, depth: number): Tree[] => {
    const items: Tree[] = [];
    for (
      let at = dictOf(pdf, parent?.get('First'));
      at && depth < 10;
      at = dictOf(pdf, at.get('Next'))
    )
      items.push({ title: titleOf(at), kids: walk(at, depth + 1) });
    return items;
  };
  return walk(dictOf(pdf, pdf.getCatalog().get('Outlines')), 0);
}

/** A page with the words given and a text field of the name given, filled. */
const fieldPdf = (words: string, name: string, value: string) =>
  rawPdf([
    '<< /Type /Catalog /Pages 2 0 R /AcroForm << /Fields [4 0 R] /DA (/Helv 0 Tf 0 g) /DR << /Font << /Helv 6 0 R >> >> >> >>',
    '<< /Type /Pages /Kids [3 0 R] /Count 1 >>',
    '<< /Type /Page /Parent 2 0 R /MediaBox [0 0 612 792] /Contents 5 0 R /Annots [4 0 R] >>',
    `<< /Type /Annot /Subtype /Widget /FT /Tx /T (${name}) /V (${value}) /Rect [72 700 272 720] /P 3 0 R >>`,
    stream('', `BT /F1 12 Tf 72 720 Td (${words}) Tj ET`),
    '<< /Type /Font /Subtype /Type1 /BaseFont /Helvetica >>',
  ]);

/** Two pages: a link on page one to the named place "end" on page two, and a signed signature field on page two. */
const placesAndSignature = () =>
  rawPdf([
    '<< /Type /Catalog /Pages 2 0 R /Names << /Dests 5 0 R >> /AcroForm << /Fields [7 0 R] /SigFlags 3 >> >>',
    '<< /Type /Pages /Kids [3 0 R 4 0 R] /Count 2 >>',
    '<< /Type /Page /Parent 2 0 R /MediaBox [0 0 612 792] /Annots [6 0 R] >>',
    '<< /Type /Page /Parent 2 0 R /MediaBox [0 0 612 792] /Annots [7 0 R] >>',
    '<< /Names [(end) [4 0 R /XYZ 0 400 0]] >>',
    '<< /Type /Annot /Subtype /Link /Rect [72 700 172 720] /Dest (end) /P 3 0 R >>',
    '<< /Type /Annot /Subtype /Widget /FT /Sig /T (signed) /V 8 0 R /Rect [72 100 272 140] /P 4 0 R /AP << /N 9 0 R >> >>',
    '<< /Type /Sig /Filter /Adobe.PPKLite /Contents <00> /ByteRange [0 0 0 0] >>',
    stream('/Type /XObject /Subtype /Form /BBox [0 0 200 40]', '0 0 1 rg 0 0 200 40 re f'),
  ]);

describe('combinePdfs', () => {
  it('holds each file\u2019s pages chosen, in the order given, the files untouched', async () => {
    const first = await textPdf(3);
    const second = await textPdf(2);
    const before = [first.slice(), second.slice()];
    const combined = await combinePdfs(
      [source(second, [1], 'Second'), source(first, [2, 0], 'First')],
      'Combined',
    );
    if (!combined.ok) throw new Error('not combined');
    expect(combined.pages).toBe(3);
    expect(await textOf(combined.bytes)).toEqual([
      expect.stringContaining('Page 2'),
      expect.stringContaining('Page 1'),
      expect.stringContaining('Page 3'),
    ]);
    expect([first, second]).toEqual(before);
  });

  it('copies each page once: its marks point at the page in the combined file', async () => {
    const combined = await combinePdfs(
      [
        source(fieldPdf('One', 'name', 'Ada'), [0], 'One'),
        source(fieldPdf('Two', 'other', 'Bo'), [0], 'Two'),
      ],
      'Combined',
    );
    if (!combined.ok) throw new Error('not combined');
    const pdf = await opened(combined.bytes);
    const pages = pdf.getPages();
    expect(pages).toHaveLength(2);
    for (const page of pages) {
      const widget = dictOf(pdf, (page.dict.get('Annots') as PdfArray).at(0))!;
      expect((widget.get('P') as PdfRef).objectNumber).toBe(page.ref.objectNumber);
    }
  });

  it('keeps every file\u2019s fields, renaming one whose name a file before it took', async () => {
    const combined = await combinePdfs(
      [
        source(fieldPdf('One', 'name', 'Ada'), [0], 'One'),
        source(fieldPdf('Two', 'name', 'Grace'), [0], 'Two'),
        source(fieldPdf('Three', 'name', 'Mary'), [0], 'Three'),
      ],
      'Combined',
    );
    if (!combined.ok) throw new Error('not combined');
    expect(combined.renamed).toBe(2);
    const form = (await opened(combined.bytes)).getForm()!;
    expect(form.getFields().map((field) => [field.name, field.getValue()])).toEqual([
      ['name', 'Ada'],
      ['name#2', 'Grace'],
      ['name#3', 'Mary'],
    ]);
  });

  it('bookmarks each file, holding its own bookmarks', async () => {
    const combined = await combinePdfs(
      [source(await textPdf(1), [0], 'Cover'), source(outlinePdf(), [0, 1], 'Guide')],
      'Combined',
    );
    if (!combined.ok) throw new Error('not combined');
    const pdf = await opened(combined.bytes);
    expect(outlineOf(pdf)).toEqual([
      { title: 'Cover', kids: [] },
      {
        title: 'Guide',
        kids: [
          { title: 'Chapter 1', kids: [{ title: 'Section 1.1', kids: [] }] },
          { title: 'Website', kids: [] },
          { title: 'Run it', kids: [] },
          { title: 'Elsewhere', kids: [] },
        ],
      },
    ]);
    const guide = dictOf(pdf, dictOf(pdf, pdf.getCatalog().get('Outlines'))!.get('Last'))!;
    const target = (guide.get('Dest') as PdfArray).at(0) as PdfRef;
    expect(target.objectNumber).toBe(pdf.getPages()[1]!.ref.objectNumber);
    expect(combined.bookmarks).toBe(7);
  });

  it('leaves out the bookmarks to pages not chosen', async () => {
    const combined = await combinePdfs([source(outlinePdf(), [0], 'Guide')], 'Combined');
    if (!combined.ok) throw new Error('not combined');
    const [guide] = outlineOf(await opened(combined.bytes));
    expect(guide!.kids[0]).toEqual({ title: 'Chapter 1', kids: [] });
  });

  it('leads a link to a named place to its page, and empties a signature field', async () => {
    const combined = await combinePdfs(
      [source(placesAndSignature(), [0, 1], 'Signed')],
      'Combined',
    );
    if (!combined.ok) throw new Error('not combined');
    const pdf = await opened(combined.bytes);
    const [one, two] = pdf.getPages();
    const linkDict = dictOf(pdf, (one!.dict.get('Annots') as PdfArray).at(0))!;
    const led = linkDict.get('Dest') as PdfArray;
    expect((led.at(0) as PdfRef).objectNumber).toBe(two!.ref.objectNumber);
    const signature = dictOf(pdf, (two!.dict.get('Annots') as PdfArray).at(0))!;
    expect(signature.has('V')).toBe(false);
    expect(signature.has('AP')).toBe(false);
  });

  it('opens a protected file with its password, and combines it unprotected', async () => {
    const file = await protectedPdf({ userPassword: 'open sesame' });
    const combined = await combinePdfs([source(file, [0, 1], 'Locked', 'open sesame')], 'Combined');
    if (!combined.ok) throw new Error('not combined');
    expect(await openWriter(combined.bytes, null)).not.toBeNull();
    expect(await combinePdfs([source(file, [0], 'Locked', 'wrong')], 'Combined')).toEqual({
      ok: false,
      file: 0,
    });
  });

  it('honours a file that asks not to have its pages organised, unless it is the file open', async () => {
    const file = await protectedPdf({ ownerPassword: 'owner', permissions: { assemble: false } });
    expect(
      await combinePdfs([source(await textPdf(1), [0], 'A'), source(file, [0], 'B')], 'Combined'),
    ).toEqual({
      ok: false,
      file: 1,
    });
    expect((await combinePdfs([source(file, [0], 'B', 'owner')], 'Combined')).ok).toBe(true);
    expect((await combinePdfs([{ ...source(file, [0], 'B'), own: true }], 'Combined')).ok).toBe(
      true,
    );
  });

  it('refuses a file it cannot read, or a page not there', async () => {
    const good = source(await textPdf(1), [0], 'Good');
    expect(
      await combinePdfs([good, source(new Uint8Array([1, 2, 3]), [0], 'Bad')], 'Combined'),
    ).toEqual({
      ok: false,
      file: 1,
    });
    expect(await combinePdfs([source(await textPdf(1), [1], 'Out')], 'Combined')).toEqual({
      ok: false,
      file: 0,
    });
    expect(await combinePdfs([source(await textPdf(1), [], 'None')], 'Combined')).toEqual({
      ok: false,
      file: 0,
    });
  });
});

describe('combinePdfs, the new document', () => {
  it('is titled with its name, and names no author', async () => {
    const combined = await combinePdfs([source(await textPdf(1), [0], 'A')], 'Contract combined');
    if (!combined.ok) throw new Error('not combined');
    const pdf = await opened(combined.bytes);
    expect(pdf.getTitle()).toBe('Contract combined');
    expect(pdf.getAuthor()).toBeUndefined();
  });

  it('joins the PDF layers its pages reach, hidden where the file hid them', async () => {
    const layered = rawPdf([
      '<< /Type /Catalog /Pages 2 0 R /OCProperties << /OCGs [5 0 R] /D << /OFF [5 0 R] /Order [5 0 R] >> >> >>',
      '<< /Type /Pages /Kids [3 0 R] /Count 1 >>',
      '<< /Type /Page /Parent 2 0 R /MediaBox [0 0 612 792] /Contents 4 0 R /Resources << /Properties << /L 5 0 R >> >> >>',
      stream('', '/OC /L BDC 0 0 10 10 re f EMC'),
      '<< /Type /OCG /Name (Notes) >>',
    ]);
    const combined = await combinePdfs(
      [source(layered, [0], 'Layered'), source(layered, [0], 'Again')],
      'Both',
    );
    if (!combined.ok) throw new Error('not combined');
    const pdf = await opened(combined.bytes);
    const layers = dictOf(pdf, pdf.getCatalog().get('OCProperties'))!;
    expect((layers.get('OCGs') as PdfArray).length).toBe(2);
    expect((dictOf(pdf, layers.get('D'))!.get('OFF') as PdfArray).length).toBe(2);
  });
});
