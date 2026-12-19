// organising-pages.md "In the file": A page of another file is copied from the file's blob as Combine files copies a
// file's pages: its content, its marks renamed for the inserted page, its fields joining the form ("name#<copy>" where
// the name is taken), a signature field emptied; a page of a file not to hand is lost, and the bake refused by name.
import type { BlobKey } from '@livedoc/document';
import { describe, expect, it } from 'vitest';
import { PdfLiveChanges } from '../live-changes';
import { PageCopy } from '../page-copy';
import { PageOrder } from '../page-order';
import { PdfChange, PdfChangeset } from '../pdf-change';
import { protectedPdf, rawPdf, readerWasm, stream } from '../testing/fixtures';
import { createPdfEngine } from './index';
import { pdfFilePlain } from './pdf-file-facts';
import { pageNamesOf } from './insert-pages';
import { withPagesWritten } from './pages-written';
import { openWriter } from './writer';

const FILE = 'f'.repeat(64) as BlobKey;

/** One page with the field "name", the file this inserts into. */
const target = () =>
  rawPdf([
    '<< /Type /Catalog /Pages 2 0 R /AcroForm << /Fields [4 0 R] >> >>',
    '<< /Type /Pages /Kids [3 0 R] /Count 1 /MediaBox [0 0 400 500] >>',
    '<< /Type /Page /Parent 2 0 R /Annots [4 0 R] >>',
    '<< /Type /Annot /Subtype /Widget /FT /Tx /T (name) /Rect [72 300 272 320] /P 3 0 R >>',
  ]);

/**
 * Three pages, each saying its number. Page two has a note, the field "name", a signature field holding a value and a
 * link to the named place "end" on page three.
 */
const other = () =>
  rawPdf([
    '<< /Type /Catalog /Pages 2 0 R /AcroForm << /Fields [9 0 R 10 0 R] >> /Names << /Dests 12 0 R >> >>',
    '<< /Type /Pages /Kids [3 0 R 4 0 R 5 0 R] /Count 3 /MediaBox [0 0 300 300] >>',
    '<< /Type /Page /Parent 2 0 R /Contents 6 0 R /Resources << /Font << /F1 13 0 R >> >> >>',
    '<< /Type /Page /Parent 2 0 R /Contents 7 0 R /Resources << /Font << /F1 13 0 R >> >> /Annots [8 0 R 9 0 R 10 0 R 11 0 R] >>',
    '<< /Type /Page /Parent 2 0 R /Contents 14 0 R /Resources << /Font << /F1 13 0 R >> >> >>',
    stream('', 'BT /F1 12 Tf 20 200 Td (Other page one) Tj ET'),
    stream('', 'BT /F1 12 Tf 20 200 Td (Other page two) Tj ET'),
    '<< /Type /Annot /Subtype /Text /Rect [10 10 30 30] /Contents (Theirs) /NM (their-note) >>',
    '<< /Type /Annot /Subtype /Widget /FT /Tx /T (name) /Rect [20 100 220 120] /P 4 0 R >>',
    '<< /Type /Annot /Subtype /Widget /FT /Sig /T (signed) /V << /Type /Sig >> /Rect [20 40 220 80] /P 4 0 R >>',
    '<< /Type /Annot /Subtype /Link /Rect [20 250 120 270] /Dest (end) >>',
    '<< /Names [(end) [5 0 R /Fit]] >>',
    '<< /Type /Font /Subtype /Type1 /BaseFont /Helvetica >>',
    stream('', 'BT /F1 12 Tf 20 200 Td (Other page three) Tj ET'),
  ]);

const files = () => new Map<string, Uint8Array>([[FILE, other()]]);

describe('writing pages of another file', () => {
  it('writes the pages chosen, their marks renamed and their fields joined, the taken name renamed', async () => {
    const logged: string[] = [];
    const written = await withPagesWritten(
      target(),
      null,
      () => ({
        inserted: [
          { name: 'n:b', from: { file: FILE, index: 2 }, copy: 2 },
          { name: 'n:a', from: { file: FILE, index: 1 }, copy: 2 },
        ],
      }),
      (line) => logged.push(line),
      files(),
    );
    expect(written?.inserted).toMatchObject({ count: 2, lost: 0, files: { files: 1, pages: 2 } });
    expect(logged).toContain('[pdf] pages-inserted-files files=1 pages=2 renamed=1');
    const pdf = (await openWriter(written!.bytes, null))!;
    expect(pageNamesOf(pdf, written!.inserted.names)).toEqual(['p:3', 'n:a', 'n:b']);
    const fields = (pdf.getForm()?.getFields() ?? []).map(({ name }) => name).sort();
    expect(fields).toEqual(['name', `${PageCopy.fieldName('name', 2)}`, 'signed']);

    const engine = await createPdfEngine({ wasm: readerWasm() });
    const read = await engine.open(written!.bytes);
    expect(read.ok && read.pages).toHaveLength(3);
    expect((await engine.pageText(1))?.text).toContain('Other page two');
    expect((await engine.pageText(2))?.text).toContain('Other page three');
    expect((await engine.fileMarks(1)).map(({ id }) => id)).toContain(
      PageCopy.markName('n:a', 'their-note'),
    );
    // The signature belongs to the file it signed: the field comes empty.
    const signed = (await engine.fields(1)).find(({ name }) => name === 'signed');
    expect(signed?.value ?? '').toBe('');
    // The link to the named place leads to that place's page, copied too.
    const [link] = await engine.links(1);
    expect(link?.target).toMatchObject({ kind: 'place', page: read.ok ? read.pages[2]!.name : '' });
  });

  it('writes a page asked twice in one copy number twice, and counts the pages of a file not to hand lost', async () => {
    const written = await withPagesWritten(
      target(),
      null,
      () => ({
        inserted: [
          { name: 'n:a', from: { file: FILE, index: 0 }, copy: 2 },
          { name: 'n:b', from: { file: FILE, index: 0 }, copy: 2 },
          { name: 'n:c', from: { file: 'e'.repeat(64) as BlobKey, index: 0 }, copy: 3 },
        ],
      }),
      () => {},
      files(),
    );
    expect(written?.inserted).toMatchObject({ count: 2, lost: 1 });
    const pdf = (await openWriter(written!.bytes, null))!;
    expect(pageNamesOf(pdf, written!.inserted.names)).toEqual(['p:3', 'n:a', 'n:b']);
  });
});

describe('a file kept for inserting', () => {
  it('is the file as given where unprotected, and its protection lifted where its password is given', async () => {
    const plain = other();
    expect((await pdfFilePlain(plain, null))?.bytes).toEqual(plain);
    const locked = await protectedPdf({ userPassword: 'open', ownerPassword: 'owner' });
    expect(await pdfFilePlain(locked, null)).toBeNull();
    expect(await pdfFilePlain(locked, 'wrong')).toBeNull();
    const kept = await pdfFilePlain(locked, 'open');
    expect(kept?.pages).toBe(2);
    const engine = await createPdfEngine({ wasm: readerWasm() });
    expect((await engine.open(kept!.bytes)).ok).toBe(true);
  });
});

describe('pages of another file in the engine', () => {
  /** The live changes with pages two and three of the other file after the target's page. */
  function inserting() {
    const doc = PdfLiveChanges.load();
    const ranks = PageOrder.insertRanks(PageOrder.ranked(['p:3'], new Map()), 2, 1).ranks;
    const result = PdfChangeset.apply(doc, [
      PdfChange.insertPage('n:a', { rank: ranks[0]!, from: { file: FILE, index: 1 }, copy: 2 }),
      PdfChange.insertPage('n:b', { rank: ranks[1]!, from: { file: FILE, index: 2 }, copy: 2 }),
    ]);
    if (!result.ok) throw new Error('the insert was refused');
    return doc;
  }

  it('shows them once their file is handed in, and bakes them with it', async () => {
    const engine = await createPdfEngine({ wasm: readerWasm() });
    const read = await engine.open(target());
    if (!read.ok) throw new Error('the fixture did not open');
    const names = read.pages.map(({ name }) => name);
    const doc = inserting();
    const order = PdfLiveChanges.pageOrder(doc, names);
    const inserted = PdfLiveChanges.insertedPages(doc, names);
    // Not to hand, the pages are not shown, and the order that names them is refused.
    expect(await engine.arrangePages(order, {}, { inserted })).toBeNull();
    const now = await engine.arrangePages(order, {}, { inserted }, files());
    expect(now?.map(({ name }) => name)).toEqual(['p:3', 'n:a', 'n:b']);
    expect((await engine.pageText(1))?.text).toContain('Other page two');

    const refused = await engine.bake(PdfLiveChanges.encode(doc));
    expect(refused).toMatchObject({ ok: false, refusal: 'pictures-unavailable' });
    const baked = await engine.bake(PdfLiveChanges.encode(doc), files());
    if (!baked.ok) throw new Error(`the bake was refused: ${baked.refusal}`);
    const check = await createPdfEngine({ wasm: readerWasm() });
    const again = await check.open(baked.bytes);
    expect(again.ok && again.pages).toHaveLength(3);
    expect((await check.pageText(2))?.text).toContain('Other page three');
  });
});
