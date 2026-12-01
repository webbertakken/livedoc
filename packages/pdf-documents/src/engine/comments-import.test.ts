// docs/specs/035-pdf-documents/comments.md "Import comments": a comments file's annotations read onto this PDF's pages
// through a reader of its own, as marks LiveDoc makes and their threads, every comment the file's; an annotation for a
// page this PDF lacks, or of a kind LiveDoc does not make, skipped and counted; a file past the cap, not XFDF, or
// holding none, refused.
import { beforeAll, describe, expect, it } from 'vitest';
import { XFDF_NAMESPACE } from '../comments-file';
import { PDF_IMPORT_COMMENTS_MAX_BYTES } from '../limits';
import { readerWasm, reviewedPdf, rotatedPdf, textPdf } from '../testing/fixtures';
import { exportComments } from './comments-export';
import { importComments, importedName, type ImportPage } from './comments-import';
import { blankAnnotation } from '../comments-file';
import { PdfReader, startReader, type Pdfium } from './reader';

let pdfium: Pdfium;
beforeAll(async () => {
  pdfium = await startReader(readerWasm());
});

/** The pages of a PDF as an import lays them out. */
function pagesOf(bytes: Uint8Array): ImportPage[] {
  const reader = new PdfReader(pdfium);
  const opened = reader.open(bytes);
  reader.close();
  if (!opened.ok) throw new Error('unopened');
  return opened.pages.map((info) => ({ info, box: [0, 0, info.width, info.height] }));
}

const xfdf = (annots: string) =>
  new TextEncoder().encode(
    `<?xml version="1.0"?><xfdf xmlns="${XFDF_NAMESPACE}"><annots>${annots}</annots></xfdf>`,
  );

describe('importComments', () => {
  it("reads another PDF's exported comments as marks and threads on this PDF's pages", async () => {
    const exported = (await exportComments(await reviewedPdf(), 'xfdf', null, 'a.pdf', null))!;
    // The fixture's highlight names no glyphs; one a reader writes does.
    const file = new TextDecoder()
      .decode(exported.bytes)
      .replace('<highlight ', '<highlight coords="72,730,180,730,72,700,180,700" ');
    const pages = pagesOf(await textPdf(2));
    const imported = await importComments(new TextEncoder().encode(file), 'xfdf', pages, pdfium);
    if (!imported.ok) throw new Error(imported.refusal);
    expect(imported.skippedPages).toBe(0);
    expect(imported.skipped).toBe(0);
    const marks = imported.marks.map((m) => [m.id, m.kind, m.page]);
    expect(marks).toEqual(
      expect.arrayContaining([
        ['h1', 'highlight', pages[0]!.info.name],
        ['box', 'text', pages[0]!.info.name],
        ['member', 'rectangle', pages[0]!.info.name],
        ['sq2', 'rectangle', pages[1]!.info.name],
      ]),
    );
    // The loose note named by its object in the file it came from takes a name of its own.
    const note = imported.marks.find((m) => m.kind === 'note')!;
    expect(note.id).toMatch(/^imported:[0-9a-f]{16}$/);
    const threads = new Map(imported.threads.map((t) => [t.mark, t]));
    const h1 = threads.get('h1')!;
    expect(h1.resolved).toBe(true);
    expect(h1.comments.map((c) => [c.comment.author.name, c.comment.author.fromFile])).toEqual([
      ['Kim', true],
      ['Kim', true],
      ['Lee', true],
    ]);
    expect(threads.get('box2')!.comments.map((c) => c.comment.text)).toEqual(['About the box']);
    expect(threads.get(note.id)!.comments[0]!.comment.text).toBe('A loose note');
    expect(threads.get('sq2')!.page).toBe(pages[1]!.info.name);
  });

  it("reads another PDF's comments exported as FDF as it reads XFDF", async () => {
    const pages = pagesOf(await textPdf(2));
    const fdf = (await exportComments(await reviewedPdf(), 'fdf', null, 'a.pdf', null))!;
    const xfdfFile = (await exportComments(await reviewedPdf(), 'xfdf', null, 'a.pdf', null))!;
    const fromFdf = await importComments(fdf.bytes, 'fdf', pages, pdfium);
    const fromXfdf = await importComments(xfdfFile.bytes, 'xfdf', pages, pdfium);
    if (!fromFdf.ok || !fromXfdf.ok) throw new Error('refused');
    expect(fromFdf.marks.map((m) => [m.id, m.kind])).toEqual(
      fromXfdf.marks.map((m) => [m.id, m.kind]),
    );
    expect(fromFdf.threads.map((t) => [t.mark, t.resolved, t.comments.length])).toEqual(
      fromXfdf.threads.map((t) => [t.mark, t.resolved, t.comments.length]),
    );
    expect(fromFdf.threads.length).toBeGreaterThan(0);
  });

  it('skips and counts an annotation for a page this PDF lacks and a kind LiveDoc does not make; a caret is an Insert text', async () => {
    const pages = pagesOf(await textPdf(1));
    const imported = await importComments(
      xfdf(
        '<square page="0" rect="10,10,50,50" name="a"/>' +
          '<square page="3" rect="10,10,50,50" name="b"/>' +
          '<caret page="0" rect="10,10,20,20" name="c"><contents>Insert here</contents></caret>' +
          '<sound page="0" rect="0,0,1,1"/>',
      ),
      'xfdf',
      pages,
      pdfium,
    );
    expect(imported).toEqual({
      ok: true,
      marks: [
        expect.objectContaining({ id: 'a', kind: 'rectangle' }),
        expect.objectContaining({ id: 'c', kind: 'insert' }),
      ],
      threads: [expect.objectContaining({ mark: 'c' })],
      skippedPages: 1,
      already: 0,
      skipped: 1,
    });
  });

  it('reads nothing where every annotation is for a page this PDF lacks', async () => {
    const imported = await importComments(
      xfdf('<square page="5" rect="10,10,50,50"/>'),
      'xfdf',
      pagesOf(await textPdf(1)),
      pdfium,
    );
    expect(imported).toEqual({
      ok: true,
      marks: [],
      threads: [],
      skippedPages: 1,
      already: 0,
      skipped: 0,
    });
  });

  it('leaves out a mark the open file holds by its id, with its thread', async () => {
    const imported = await importComments(
      xfdf(
        '<square page="0" rect="10,10,50,50" name="a"><contents>Mine</contents></square>' +
          '<square page="0" rect="10,10,50,50" name="b"/>',
      ),
      'xfdf',
      pagesOf(await textPdf(1)),
      pdfium,
      new Set(['a']),
    );
    expect(imported).toMatchObject({ ok: true, already: 1, threads: [] });
    expect(imported.ok && imported.marks.map((m) => m.id)).toEqual(['b']);
  });

  it('names a mark the file names by its object, or not at all, by all it says, the same each time', () => {
    const square = blankAnnotation('Square', 0, [1, 2, 3, 4]);
    expect(importedName({ ...square, name: 'own' })).toBe('own');
    const named = importedName(square);
    expect(importedName({ ...square, name: 'o:12' })).toBe(named);
    expect(importedName({ ...square, contents: 'other' })).not.toBe(named);
  });

  it('lays a turned page out as this PDF turns it', async () => {
    const pages = pagesOf(rotatedPdf());
    const imported = await importComments(
      xfdf('<square page="0" rect="10,10,50,50" name="a"/>'),
      'xfdf',
      pages,
      pdfium,
    );
    expect(imported.ok && imported.marks.map((m) => m.page)).toEqual([pages[0]!.info.name]);
  });

  it('refuses a file past the cap, one it cannot read, one not UTF-8, and one holding none', async () => {
    const pages = pagesOf(await textPdf(1));
    const big = new Uint8Array(PDF_IMPORT_COMMENTS_MAX_BYTES + 1);
    expect(await importComments(big, 'xfdf', pages, pdfium)).toEqual({
      ok: false,
      refusal: 'size',
    });
    expect(await importComments(xfdf(''), 'xfdf', pages, pdfium)).toEqual({
      ok: false,
      refusal: 'empty',
    });
    expect(await importComments(Uint8Array.of(0xff, 0xfe), 'xfdf', pages, pdfium)).toEqual({
      ok: false,
      refusal: 'format',
    });
    const fdf = (text: string) =>
      importComments(new TextEncoder().encode(text), 'fdf', pages, pdfium);
    expect(await fdf('%FDF-1.2\n(open')).toEqual({ ok: false, refusal: 'format' });
    expect(await fdf('%FDF-1.2\n%%EOF')).toEqual({ ok: false, refusal: 'empty' });
  });
});
