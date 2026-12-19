// organising-pages.md "In the file", "Moving and duplicating": inserted pages are written at the end of the file, a
// blank one empty at its size, a copy with its content copied and its fonts shared, its marks renamed for the copy
// without their comments, its fields each a field of its own renamed "name#<copy>", no signature field among them.
import { PdfArray, PdfDict, PdfRef, PdfStream, type PDF } from '@libpdf/core';
import { beforeAll, describe, expect, it } from 'vitest';
import type { PdfEngine } from '../engine-contract';
import { PdfLiveChanges } from '../live-changes';
import { PageCopy } from '../page-copy';
import type { PageName } from '../page-name';
import { PageOrder } from '../page-order';
import { PdfChange, PdfChangeset } from '../pdf-change';
import { protectedPdf, rawPdf, readerWasm, stream } from '../testing/fixtures';
import { createPdfEngine } from './index';
import { insertPages, pageNamesOf } from './insert-pages';
import { withPagesWritten } from './pages-written';
import { openWriter } from './writer';

const WORDS = 'Words of page one';

/**
 * Two pages under a tree that holds their resources and turn. Page one has its words, a note with a comment, its
 * pop-up and a reply, a FreeText, a link, the field "name" as its own widget, a widget of the field "split" (its other
 * on page two) and a signature field.
 */
const formPages = () =>
  rawPdf([
    '<< /Type /Catalog /Pages 2 0 R /AcroForm << /Fields [10 0 R 11 0 R 13 0 R] >> >>',
    '<< /Type /Pages /Kids [3 0 R 4 0 R] /Count 2 /Resources << /Font << /F1 14 0 R >> >> /MediaBox [0 0 400 500] /Rotate 90 >>',
    '<< /Type /Page /Parent 2 0 R /Contents 5 0 R /Annots [6 0 R 7 0 R 8 0 R 9 0 R 15 0 R 10 0 R 12 0 R 13 0 R] /StructParents 0 >>',
    '<< /Type /Page /Parent 2 0 R /Annots [16 0 R] >>',
    stream('', `BT /F1 12 Tf 72 400 Td (${WORDS}) Tj ET`),
    '<< /Type /Annot /Subtype /Text /Rect [10 10 30 30] /Contents (A comment) /NM (note-1) /Popup 7 0 R >>',
    '<< /Type /Annot /Subtype /Popup /Rect [40 10 140 60] /Parent 6 0 R >>',
    '<< /Type /Annot /Subtype /Text /Rect [10 10 30 30] /Contents (A reply) /IRT 6 0 R >>',
    '<< /Type /Annot /Subtype /FreeText /Rect [50 50 150 80] /Contents (Typed words) /DA (/Helv 12 Tf 0 g) >>',
    '<< /Type /Annot /Subtype /Widget /FT /Tx /T (name) /V (Ada) /Rect [72 300 272 320] /P 3 0 R /AP << /N 17 0 R >> >>',
    '<< /FT /Tx /T (split) /Kids [12 0 R 16 0 R] >>',
    '<< /Type /Annot /Subtype /Widget /Parent 11 0 R /Rect [72 200 272 220] /P 3 0 R >>',
    '<< /Type /Annot /Subtype /Widget /FT /Sig /T (signature) /Rect [72 100 272 140] /P 3 0 R >>',
    '<< /Type /Font /Subtype /Type1 /BaseFont /Helvetica >>',
    '<< /Type /Annot /Subtype /Link /Rect [72 380 172 400] /Dest [4 0 R /Fit] >>',
    '<< /Type /Annot /Subtype /Widget /Parent 11 0 R /Rect [72 200 272 220] /P 4 0 R >>',
    stream('/Type /XObject /Subtype /Form /BBox [0 0 200 20]', 'BT /Helv 12 Tf (Ada) Tj ET'),
  ]);

async function opened(bytes: Uint8Array, password: string | null = null): Promise<PDF> {
  const pdf = await openWriter(bytes, password);
  if (!pdf) throw new Error('the file did not open');
  return pdf;
}

const dictAt = (pdf: PDF, value: unknown): PdfDict => {
  const read = value instanceof PdfRef ? pdf.getObject(value) : value;
  if (!(read instanceof PdfDict)) throw new Error('not a dictionary');
  return read;
};

const annotationsOf = (pdf: PDF, page: PdfDict): PdfDict[] => {
  const list = page.get('Annots');
  const read = list instanceof PdfRef ? pdf.getObject(list) : list;
  return read instanceof PdfArray ? read.toArray().map((each) => dictAt(pdf, each)) : [];
};

const fieldNames = (pdf: PDF): string[] =>
  (pdf.getForm()?.getFields() ?? []).map((field) => field.name).sort();

describe('writing inserted pages', () => {
  it('appends a blank page at its size and a copy of a page, and counts a copy of no page lost', async () => {
    const pdf = await opened(formPages());
    const own = pageNamesOf(pdf, new Map());
    const written = insertPages(pdf, own, [
      { name: 'n:copy', from: { page: own[0]! }, copy: 2 },
      { name: 'n:blank', from: { size: [200, 300] } },
      { name: 'n:lost', from: { page: 'p:999' } },
    ]);
    expect(written).toMatchObject({ count: 2, copies: 1, blank: 1, lost: 1, fields: 2, marks: 3 });
    expect(pageNamesOf(pdf, written.names)).toEqual([...own, 'n:copy', 'n:blank']);
    const [, , copy, blank] = pdf.getPages();
    expect([blank!.width, blank!.height]).toEqual([200, 300]);
    // The copy takes what its tree gave the page, its resources shared and its content copied.
    // Shown turned a quarter, as the page it copies.
    expect([copy!.width, copy!.height]).toEqual([500, 400]);
    expect((copy!.dict.get('Rotate') as { value: number }).value).toBe(90);
    const own0 = pdf.getPages()[0]!;
    expect(copy!.dict.get('Resources')).toBe(dictAt(pdf, own0.dict.get('Parent')).get('Resources'));
    expect(copy!.dict.get('Contents')).not.toBe(own0.dict.get('Contents'));
    const content = pdf.getObject(copy!.dict.get('Contents') as PdfRef);
    expect(content instanceof PdfStream && new TextDecoder().decode(content.data)).toContain(WORDS);
    expect(copy!.dict.has('StructParents')).toBe(false);
  });

  it('copies the marks without their comments, each named for the copy, and no signature field', async () => {
    const pdf = await opened(formPages());
    const own = pageNamesOf(pdf, new Map());
    insertPages(pdf, own, [{ name: 'n:copy', from: { page: own[0]! }, copy: 2 }]);
    const copy = pdf.getPages()[2]!;
    const annotations = annotationsOf(pdf, copy.dict);
    const kinds = annotations.map((each) => each.getName('Subtype')?.value);
    expect(kinds).toEqual(['Text', 'FreeText', 'Link', 'Widget', 'Widget']);
    const [note, typed, link] = annotations;
    expect(note!.getString('NM')?.asString()).toBe(PageCopy.markName('n:copy', 'note-1'));
    expect(note!.has('Contents')).toBe(false);
    expect(note!.has('Popup')).toBe(false);
    expect(typed!.getString('Contents')?.asString()).toBe('Typed words');
    expect(link!.getString('NM')?.asString()).toBe(PageCopy.markName('n:copy', 'o:15'));
    for (const each of annotations) expect(each.get('P')).toBe(copy.ref);
  });

  it('makes each field on the copy a field of its own, renamed, its appearance its own', async () => {
    const pdf = await opened(formPages());
    const own = pageNamesOf(pdf, new Map());
    insertPages(pdf, own, [
      { name: 'n:a', from: { page: own[0]! }, copy: 2 },
      { name: 'n:b', from: { page: own[0]! }, copy: 2 },
    ]);
    expect(fieldNames(pdf)).toEqual([
      'name',
      'name#2',
      'name#2-2',
      'signature',
      'split',
      'split#2',
      'split#2-2',
    ]);
    const form = pdf.getForm()!;
    expect(form.getTextField('name#2')?.getValue()).toBe('Ada');
    const widgets = annotationsOf(pdf, pdf.getPages()[2]!.dict).filter(
      (each) => each.getName('Subtype')?.value === 'Widget',
    );
    const original = dictAt(pdf, PdfRef.of(10));
    expect(dictAt(pdf, widgets[0]!.get('AP')).get('N')).not.toBe(
      dictAt(pdf, original.get('AP')).get('N'),
    );
    // The field "split" keeps its own two widgets; its copy holds the one on the copy.
    expect((dictAt(pdf, PdfRef.of(11)).get('Kids') as PdfArray).length).toBe(2);
    expect(form.getField('split#2')).toBeDefined();
  });

  it('writes a copy of a copy from the copy, naming its marks from the names on the copy', async () => {
    const pdf = await opened(formPages());
    const own = pageNamesOf(pdf, new Map());
    insertPages(pdf, own, [
      { name: 'n:a', from: { page: own[0]! }, copy: 2 },
      { name: 'n:b', from: { page: 'n:a' }, copy: 3 },
    ]);
    const [note] = annotationsOf(pdf, pdf.getPages()[3]!.dict);
    expect(note!.getString('NM')?.asString()).toBe(
      PageCopy.markName('n:b', PageCopy.markName('n:a', 'note-1')),
    );
    expect(fieldNames(pdf)).toContain('name#2#3');
  });

  it('writes into a protected file with its password, the stored bytes untouched', async () => {
    const stored = await protectedPdf({ userPassword: 'open', ownerPassword: 'owner' });
    const before = stored.slice();
    const written = await withPagesWritten(
      stored,
      'open',
      (own) => ({ inserted: [{ name: 'n:copy', from: { page: own[1]! }, copy: 2 }] }),
      () => {},
    );
    expect(written?.inserted.count).toBe(1);
    expect(stored).toEqual(before);
    const engine = await createPdfEngine({ wasm: readerWasm() });
    const first = await engine.open(written!.bytes);
    expect(first.ok).toBe(false);
    const read = await engine.unlock('open');
    expect(read.ok && read.pages).toHaveLength(3);
    expect((await engine.pageText(2))?.text).toContain('Page 2');
  });

  it('hands the stored file back untouched where no page is inserted', async () => {
    const stored = formPages();
    const written = await withPagesWritten(stored, null, () => ({}));
    expect(written?.bytes).toBe(stored);
  });
});

let engine: PdfEngine;

beforeAll(async () => {
  engine = await createPdfEngine({ wasm: readerWasm() });
});

/** The live changes with one copy of `source` after it and a blank page at the end, as one changeset. */
function inserting(names: readonly PageName[], source: PageName) {
  const doc = PdfLiveChanges.load();
  const ranked = PageOrder.ranked(names, new Map());
  const at = names.indexOf(source) + 1;
  const copyRank = PageOrder.insertRanks(ranked, 1, at).ranks[0]!;
  const blankRank = PageOrder.insertRanks(ranked, 1, names.length).ranks[0]!;
  const result = PdfChangeset.apply(doc, [
    PdfChange.insertPage('n:copy', { rank: copyRank, from: { page: source }, copy: 2 }),
    PdfChange.insertPage('n:blank', { rank: blankRank, from: { size: [300, 200] } }),
  ]);
  if (!result.ok) throw new Error('the insert was refused');
  return doc;
}

describe('inserted pages in the engine', () => {
  it('shows a copy and a blank page where they stand, and writes them so', async () => {
    const logged: string[] = [];
    const logging = await createPdfEngine({ wasm: readerWasm(), log: (line) => logged.push(line) });
    const read = await logging.open(formPages());
    if (!read.ok) throw new Error('the fixture did not open');
    const names = read.pages.map(({ name }) => name);
    const doc = inserting(names, names[0]!);
    const order = PdfLiveChanges.pageOrder(doc, names);
    expect(order).toEqual([names[0], 'n:copy', names[1], 'n:blank']);
    const now = await logging.arrangePages(
      order,
      {},
      { inserted: PdfLiveChanges.insertedPages(doc, names) },
    );
    expect(now?.map(({ name }) => name)).toEqual(order);
    expect(now?.[3]).toMatchObject({ width: 300, height: 200, rotation: 0 });
    expect(logged).toContain(
      '[pdf] pages-inserted count=2 copies=1 blank=1 fields=2 marks=3 lost=0',
    );
    expect(logged).toContain(
      '[pdf] pages-arranged count=4 moved=3 deleted=0 turned=0 cropped=0 inserted=2',
    );
    expect((await logging.pageText(1))?.text).toContain(WORDS);
    expect((await logging.fileMarks(1)).map(({ id }) => id)).toContain(
      PageCopy.markName('n:copy', 'note-1'),
    );
    expect((await logging.fields(1)).map(({ name }) => name)).toContain('name#2');

    const baked = await logging.bake(PdfLiveChanges.encode(doc));
    if (!baked.ok) throw new Error(`the bake was refused: ${baked.refusal}`);
    expect(baked.kind).toBe('rewrite');
    const check = await createPdfEngine({ wasm: readerWasm() });
    const again = await check.open(baked.bytes);
    expect(again.ok && again.pages.map(({ width, height }) => [width, height])).toEqual([
      [500, 400],
      [500, 400],
      [500, 400],
      [300, 200],
    ]);
    expect((await check.pageText(1))?.text).toContain(WORDS);
    expect((await check.fileMarks(1)).map(({ id }) => id)).toContain(
      PageCopy.markName('n:copy', 'note-1'),
    );
  });

  it('hides an inserted page whose entry is taken away, and writes none of it', async () => {
    const read = await engine.open(formPages());
    if (!read.ok) throw new Error('the fixture did not open');
    const names = read.pages.map(({ name }) => name);
    const doc = inserting(names, names[0]!);
    await engine.arrangePages(
      PdfLiveChanges.pageOrder(doc, names),
      {},
      { inserted: PdfLiveChanges.insertedPages(doc, names) },
    );
    const undone = PdfChangeset.apply(doc, [
      { root: 'pages', id: 'n:blank', remove: true },
      PdfChange.deletePage('n:copy', PdfLiveChanges.pageEntry(doc, 'n:copy'), 'Ada')!,
    ]);
    if (!undone.ok) throw new Error('the change was refused');
    const order = PdfLiveChanges.pageOrder(doc, names);
    expect(order).toEqual(names);
    const now = await engine.arrangePages(
      order,
      {},
      { inserted: PdfLiveChanges.insertedPages(doc, names) },
    );
    expect(now?.map(({ name }) => name)).toEqual(names);
    const baked = await engine.bake(PdfLiveChanges.encode(doc));
    if (!baked.ok) throw new Error(`the bake was refused: ${baked.refusal}`);
    const check = await opened(baked.bytes);
    expect(check.getPageCount()).toBe(2);
    expect(fieldNames(check)).not.toContain('name#2');
  });

  it('takes a link out of the copy alone, by the name the copy gives it', async () => {
    const read = await engine.open(formPages());
    if (!read.ok) throw new Error('the fixture did not open');
    const names = read.pages.map(({ name }) => name);
    const doc = inserting(names, names[0]!);
    const order = PdfLiveChanges.pageOrder(doc, names);
    await engine.arrangePages(order, {}, { inserted: PdfLiveChanges.insertedPages(doc, names) });
    const removed = PdfChangeset.apply(doc, [
      PdfChange.removeFromFile(PageCopy.markName('n:copy', 'o:15'), 'link'),
    ]);
    expect(removed.ok).toBe(true);
    const baked = await engine.bake(PdfLiveChanges.encode(doc));
    if (!baked.ok) throw new Error(`the bake was refused: ${baked.refusal}`);
    const check = await opened(baked.bytes);
    expect(check.getPageCount()).toBe(4);
    const links = (at: number) =>
      annotationsOf(check, check.getPages()[at]!.dict).filter(
        (each) => each.getName('Subtype')?.value === 'Link',
      ).length;
    expect([links(0), links(1)]).toEqual([1, 0]);
  });
});
