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
    expect(logged).toContain('[pdf] pages-inserted-files files=1 pages=2 renamed=1 bookmarks=0');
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

// organising-pages.md "Inserting": Include bookmarks; "In the file": a branch after the outline's last bookmark.
describe('the bookmarks of a file inserted', () => {
  const MARKED = 'e'.repeat(64) as BlobKey;

  /** Two pages; "Intro" leads to the first, "Detail" to the second, holding "Deep", which leads to it too. */
  const marked = () =>
    rawPdf([
      '<< /Type /Catalog /Pages 2 0 R /Outlines 5 0 R >>',
      '<< /Type /Pages /Kids [3 0 R 4 0 R] /Count 2 /MediaBox [0 0 300 300] >>',
      '<< /Type /Page /Parent 2 0 R >>',
      '<< /Type /Page /Parent 2 0 R >>',
      '<< /Type /Outlines /First 6 0 R /Last 7 0 R /Count 3 >>',
      '<< /Title (Intro) /Parent 5 0 R /Next 7 0 R /Dest [3 0 R /Fit] >>',
      '<< /Title (Detail) /Parent 5 0 R /Prev 6 0 R /First 8 0 R /Last 8 0 R /Count 1 /Dest [4 0 R /Fit] >>',
      '<< /Title (Deep) /Parent 7 0 R /Dest [4 0 R /XYZ 0 200 0] >>',
    ]);

  /** One page with one bookmark, "Mine", to it. */
  const ownMarked = () =>
    rawPdf([
      '<< /Type /Catalog /Pages 2 0 R /Outlines 4 0 R >>',
      '<< /Type /Pages /Kids [3 0 R] /Count 1 /MediaBox [0 0 400 500] >>',
      '<< /Type /Page /Parent 2 0 R >>',
      '<< /Type /Outlines /First 5 0 R /Last 5 0 R /Count 1 >>',
      '<< /Title (Mine) /Parent 4 0 R /Dest [3 0 R /Fit] >>',
    ]);

  async function outlineOf(
    stored: Uint8Array<ArrayBuffer>,
    inserted: readonly { name: `n:${string}`; index: number; bookmark?: string }[],
  ) {
    const logged: string[] = [];
    const written = await withPagesWritten(
      stored,
      null,
      () => ({
        inserted: inserted.map(({ name, index, bookmark }) => ({
          name,
          from: { file: MARKED, index },
          copy: 2,
          ...(bookmark ? { bookmark } : {}),
        })),
      }),
      (line) => logged.push(line),
      new Map([[MARKED, marked()]]),
    );
    const engine = await createPdfEngine({ wasm: readerWasm() });
    const read = await engine.open(written!.bytes);
    if (!read.ok) throw new Error('the written file did not open');
    const { items } = await engine.outline();
    // Where each bookmark leads, by the page's place in the written file.
    const at = (target: unknown) =>
      read.pages.findIndex(({ name }) => name === (target as { page?: string } | null)?.page);
    return {
      logged,
      items: items.map(({ title, depth, target }) => ({ title, depth, page: at(target) })),
    };
  }

  it('puts them under a bookmark of its title to the first page, those to pages not inserted left out', async () => {
    const { logged, items } = await outlineOf(target(), [
      { name: 'n:a', index: 1, bookmark: 'Report' },
    ]);
    expect(items.map(({ title, depth }) => [title, depth])).toEqual([
      ['Report', 0],
      ['Detail', 1],
      ['Deep', 2],
    ]);
    expect(items.map(({ page }) => page)).toEqual([1, 1, 1]);
    expect(logged).toContain('[pdf] pages-inserted-files files=1 pages=1 renamed=0 bookmarks=3');
  });

  it('puts the branch after the file’s own last bookmark, leading to the page that asks', async () => {
    const { items } = await outlineOf(ownMarked(), [
      { name: 'n:b', index: 1 },
      { name: 'n:a', index: 0, bookmark: 'Report' },
    ]);
    expect(items.map(({ title, depth }) => [title, depth])).toEqual([
      ['Mine', 0],
      ['Report', 0],
      ['Intro', 1],
      ['Detail', 1],
      ['Deep', 2],
    ]);
    // n:a (the file's first page) is written first of the two: the second page of the file written.
    expect(items.map(({ page }) => page)).toEqual([0, 1, 1, 2, 2]);
  });

  it('leaves the bookmarks behind where no page asks for them', async () => {
    const { logged, items } = await outlineOf(ownMarked(), [{ name: 'n:a', index: 0 }]);
    expect(items.map(({ title }) => title)).toEqual(['Mine']);
    expect(logged).toContain('[pdf] pages-inserted-files files=1 pages=1 renamed=0 bookmarks=0');
  });
});

describe('the bookmarks of a file inserted, in the engine', () => {
  const MARKED = 'e'.repeat(64) as BlobKey;
  const marked = () =>
    rawPdf([
      '<< /Type /Catalog /Pages 2 0 R /Outlines 4 0 R >>',
      '<< /Type /Pages /Kids [3 0 R] /Count 1 /MediaBox [0 0 300 300] >>',
      '<< /Type /Page /Parent 2 0 R >>',
      '<< /Type /Outlines /First 5 0 R /Last 5 0 R /Count 1 >>',
      '<< /Title (Theirs) /Parent 4 0 R /Dest [3 0 R /Fit] >>',
    ]);

  it('shows the branch once the insert asks for it, leading to the inserted page, and drops it on undo', async () => {
    const engine = await createPdfEngine({ wasm: readerWasm() });
    const read = await engine.open(target());
    if (!read.ok) throw new Error('the fixture did not open');
    const names = read.pages.map(({ name }) => name);
    const doc = PdfLiveChanges.load();
    const rank = PageOrder.insertRanks(PageOrder.ranked(names, new Map()), 1, 1).ranks[0]!;
    PdfChangeset.apply(doc, [
      PdfChange.insertPage('n:a', {
        rank,
        from: { file: MARKED, index: 0 },
        copy: 2,
        bookmark: 'Scan',
      }),
    ]);
    const given = new Map([[MARKED, marked()]]);
    const inserted = PdfLiveChanges.insertedPages(doc, names);
    expect(inserted).toEqual([
      { name: 'n:a', from: { file: MARKED, index: 0 }, copy: 2, bookmark: 'Scan' },
    ]);
    await engine.arrangePages(PdfLiveChanges.pageOrder(doc, names), {}, { inserted }, given);
    const { items } = await engine.outline();
    expect(items.map(({ title, depth }) => [title, depth])).toEqual([
      ['Scan', 0],
      ['Theirs', 1],
    ]);
    expect(items[0]!.target).toMatchObject({ page: 'n:a' });
    await engine.arrangePages(names, {}, { inserted: [] }, given);
    expect((await engine.outline()).items).toEqual([]);
  });
});
