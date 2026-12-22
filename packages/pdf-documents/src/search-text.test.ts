import { afterAll, beforeAll, describe, expect, it, vi } from 'vitest';
import { createPdfEngine } from './engine/index';
import type { PdfEngine } from './engine-contract';
import { PdfLiveChanges } from './live-changes';
import { Mark, type Quad } from './mark';
import { PdfChange } from './pdf-change';
import { RecognisedPage } from './recognised-page';
import { PDF_SEARCH_PAGE_BREAK, pdfSearchText } from './search-text';
import { readStoredText } from './stored-text-reading';
import { blankPagePdf, FIXTURE_LINE, protectedPdf, readerWasm, textPdf } from './testing/fixtures';
import { PdfThreads } from './threads';

// docs/specs/013-workspace/content-search.md "What is searched": a PDF tab's pages, in the order they stand, each its
// own text or recognised words, its Text marks and its comments, parted by a page break so a match names its page.

const QUAD: Quad = [72, 716, 300, 716, 72, 700, 300, 700];
const highlight = (id: string, page: `p:${number}`, text: string) =>
  Mark.highlight({
    id,
    page,
    quads: [QUAD],
    text,
    colour: '#fdf1a9',
    opacity: 1,
    author: 'Ada',
    createdAt: 1,
  })!;
const F = PDF_SEARCH_PAGE_BREAK;

describe('pdfSearchText', () => {
  const stored = { names: ['p:3', 'p:7'] as const, texts: ['First page', 'Second page'] };

  it('gives each page its own text, in the stored order, each opening with a page break', () => {
    expect(pdfSearchText(stored, PdfLiveChanges.load())).toBe(`${F}First page${F}Second page`);
  });

  it("adds a page's Text marks and comments to its own part", () => {
    const live = PdfLiveChanges.load();
    PdfLiveChanges.addMark(live, highlight('a', 'p:7', 'trace trees'));
    PdfThreads.begin(
      live,
      'a',
      { id: 'c1', text: 'Why?', at: 5, author: { key: 'k', name: 'Ada', colour: '#112233' } },
      null,
    );
    expect(pdfSearchText(stored, live)).toBe(`${F}First page${F}Second page\ntrace trees\nWhy?`);
  });

  it('reads the pages as they stand: a deleted page is gone', () => {
    const live = PdfLiveChanges.load();
    expect(PdfChange.apply(live, PdfChange.deletePage('p:3', null, 'Ada')!)).toBeNull();
    expect(pdfSearchText(stored, live)).toBe(`${F}Second page`);
  });

  it('gives recognised words to a page with no text of its own', () => {
    const live = PdfLiveChanges.load();
    const layer = RecognisedPage.of(
      [{ text: 'Scanned', box: [10, 10, 60, 20], confidence: 0.9, line: true }],
      ['eng'],
      300,
    )!;
    expect(PdfChange.apply(live, PdfChange.recognise('p:7', layer))).toBeNull();
    expect(pdfSearchText({ names: stored.names, texts: ['First page', ' '] }, live)).toBe(
      `${F}First page${F}Scanned`,
    );
  });

  it('keeps no page break of its own inside a part', () => {
    expect(pdfSearchText({ names: ['p:3'], texts: [`one${F}two`] }, PdfLiveChanges.load())).toBe(
      `${F}one two`,
    );
  });

  it("gives the marks' pages alone where the stored file's text is not known", () => {
    const live = PdfLiveChanges.load();
    PdfLiveChanges.addMark(live, highlight('a', 'p:7', 'trace trees'));
    expect(pdfSearchText(null, live)).toBe(`${F}trace trees`);
    expect(pdfSearchText(null, PdfLiveChanges.load())).toBe('');
  });
});

describe('readStoredText', () => {
  let engine: PdfEngine;
  beforeAll(async () => {
    engine = await createPdfEngine({ wasm: readerWasm() });
  });
  afterAll(() => engine.close());

  it("reads each page's text by its name, and that it holds no signature", async () => {
    const read = await readStoredText(engine, await textPdf(2));
    if (!read.ok) throw new Error(read.refusal);
    expect(read.names).toHaveLength(2);
    expect(read.texts.map((t) => t.replace(/\s+/g, ' '))).toEqual([
      `${FIXTURE_LINE} Page 1`,
      `${FIXTURE_LINE} Page 2`,
    ]);
    expect(read.signed).toBe(false);
  });

  // live-editing-and-storage.md "What the servers make": a drain reads at most a slice of the pages.
  it('reads a slice of the pages, and says where the next one starts', async () => {
    const between = vi.fn(() => Promise.resolve());
    const first = await readStoredText(engine, await textPdf(3), { from: 0, most: 2, between });
    expect(between).toHaveBeenCalledTimes(1);
    if (!first.ok) throw new Error(first.refusal);
    expect(first.names).toHaveLength(3);
    expect(first.texts.map((t) => t.replace(/\s+/g, ' '))).toEqual([
      `${FIXTURE_LINE} Page 1`,
      `${FIXTURE_LINE} Page 2`,
    ]);
    expect(first.next).toBe(2);
    const last = await readStoredText(engine, await textPdf(3), { from: 2, most: 2 });
    if (!last.ok) throw new Error(last.refusal);
    expect(last.texts.map((t) => t.replace(/\s+/g, ' '))).toEqual([`${FIXTURE_LINE} Page 3`]);
    expect(last.next).toBeNull();
  });

  it('reads a page with no text as empty', async () => {
    const read = await readStoredText(engine, blankPagePdf());
    expect(read).toMatchObject({ ok: true, names: ['p:3'], texts: [''], next: null });
  });

  it('names a protected file, and one that does not open', async () => {
    expect(
      await readStoredText(
        engine,
        await protectedPdf({ userPassword: 'secret', ownerPassword: 'owner' }),
      ),
    ).toEqual({
      ok: false,
      refusal: 'pdf_protected',
    });
    expect(
      await readStoredText(engine, new Uint8Array(new TextEncoder().encode('%PDF-1.7 broken'))),
    ).toEqual({
      ok: false,
      refusal: 'pdf_unreadable',
    });
  });
});
