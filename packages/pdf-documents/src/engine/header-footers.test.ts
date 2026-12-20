import { PDF, PdfArray, PdfRef, PdfStream } from '@libpdf/core';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import type { PdfEngine } from '../engine-contract';
import type { HeaderFooterSet } from '../header-footer';
import { PdfLiveChanges } from '../live-changes';
import { PdfChange } from '../pdf-change';
import { markFaceFiles, pageNamesOf, readerWasm, textPdf } from '../testing/fixtures';
import { createPdfEngine } from './index';
import { PdfReader, startReader } from './reader';

// document-tools.md "A set", "In the file": a set is drawn into the pages it stands on as pagination artifacts naming
// it, written whole with the pages, kept in the catalog's page-piece dictionary so it is found again; updated or taken
// out, its marked content leaves every page.

let engine: PdfEngine;
let reader: PdfReader;
const logged: string[] = [];

beforeAll(async () => {
  engine = await createPdfEngine({
    wasm: readerWasm(),
    faces: markFaceFiles,
    log: (line) => logged.push(line),
  });
  reader = new PdfReader(await startReader(readerWasm()));
});

afterAll(() => reader.close());

const footer = (over: Partial<HeaderFooterSet> = {}): HeaderFooterSet => ({
  boxes: { footerCentre: 'Folio <<page>> / <<pages>>' },
  font: 'Arimo',
  size: 10,
  colour: '#000000',
  margins: [36, 36, 72, 72],
  pages: {},
  date: '2026-12-20',
  dateFormat: 'dd/mm/yyyy',
  name: 'Report',
  title: '',
  added: 1,
  ...over,
});

/** `stored` baked with `change` made on it. */
async function baked(stored: Uint8Array<ArrayBuffer>, ...changes: (PdfChange | null)[]) {
  const opened = await engine.open(stored);
  expect(opened.ok).toBe(true);
  const doc = PdfLiveChanges.load();
  for (const change of changes) if (change) expect(PdfChange.apply(doc, change)).toBeNull();
  const result = await engine.bake(PdfLiveChanges.encode(doc));
  if (!result.ok) throw new Error(`not baked: ${JSON.stringify(result)}`);
  return result.bytes;
}

const textsOf = (bytes: Uint8Array): string[] => {
  const opened = reader.open(bytes);
  if (!opened.ok) throw new Error('not opened');
  const texts = opened.pages.map((_, index) => reader.pageText(index)!.text);
  reader.close();
  return texts;
};

/** Each page's content as text, every stream it draws from. */
async function contentsOf(bytes: Uint8Array): Promise<string[]> {
  const pdf = await PDF.load(bytes);
  const resolve = (value: unknown) => (value instanceof PdfRef ? pdf.getObject(value) : value);
  return pdf.getPages().map((page) => {
    const contents = resolve(page.dict.get('Contents'));
    const list = contents instanceof PdfArray ? [...contents] : [contents];
    return list
      .map((each) => resolve(each))
      .filter((each): each is PdfStream => each instanceof PdfStream)
      .map((stream) => new TextDecoder('latin1').decode(stream.getDecodedData()))
      .join('\n');
  });
}

/** How many dark pixels the first page's footer band, its bottom 60 points, holds as the engine draws it. */
async function footerInk(): Promise<number> {
  const { rgba, width, height } = (await engine.drawPage(0, 1))!;
  let dark = 0;
  for (let y = height - 60; y < height; y += 1)
    for (let x = 0; x < width; x += 1) if (rgba[(y * width + x) * 4]! < 128) dark += 1;
  return dark;
}

describe('a header and footer set written', () => {
  it('draws its words on every page, numbered, as pagination artifacts naming the set', async () => {
    const bytes = await baked(await textPdf(3), PdfChange.headerFooter('s1', footer()));
    const texts = textsOf(bytes);
    expect(texts[0]).toContain('Folio 1 / 3');
    expect(texts[2]).toContain('Folio 3 / 3');
    const contents = await contentsOf(bytes);
    for (const content of contents) {
      expect(content).toMatch(/\/Artifact\s*<</);
      expect(content).toMatch(/\/Type\s*\/Pagination/);
      expect(content).toMatch(/\/Subtype\s*\/Footer/);
      expect(content).toMatch(/\/LiveDocSet\s*\(s1\)/);
      expect(content).not.toMatch(/\(Pagination\)/);
    }
    expect(logged.some((line) => line.startsWith('[pdf] headers-written sets=1 pages=3'))).toBe(
      true,
    );
  });

  it('keeps the set in the file, found again as it opens', async () => {
    const bytes = await baked(await textPdf(1), PdfChange.headerFooter('s1', footer()));
    expect((await engine.open(bytes)).ok).toBe(true);
    const read = await engine.headerFooters();
    expect(read?.unreadable).toBe(0);
    expect([...(read?.sets ?? new Map())]).toEqual([['s1', footer()]]);
  });

  it('stands only on the pages it is set for', async () => {
    const bytes = await baked(
      await textPdf(4),
      PdfChange.headerFooter('s1', footer({ pages: { only: 'even', notFirst: true } })),
    );
    const texts = textsOf(bytes);
    expect(texts.map((text) => text.includes('Folio'))).toEqual([false, true, false, true]);
  });

  it('numbers the pages as they will stand, a deleted page left out', async () => {
    const stored = await textPdf(3);
    const [first] = await pageNamesOf(stored);
    const bytes = await baked(
      stored,
      PdfChange.deletePage(first!, null, 'Ada'),
      PdfChange.headerFooter('s1', footer()),
    );
    const texts = textsOf(bytes);
    expect(texts).toHaveLength(2);
    expect(texts[0]).toContain('Folio 1 / 2');
  });
});

describe('page numbers and even pages written', () => {
  it('numbers in roman numerals from the start, and draws the even six on even pages', async () => {
    const bytes = await baked(
      await textPdf(3),
      PdfChange.headerFooter(
        's1',
        footer({
          numbers: { style: 'I', start: 4 },
          boxes: { footerRight: 'Odd <<page>>' },
          evenBoxes: { footerLeft: 'Even <<page>>' },
        }),
      ),
    );
    const texts = textsOf(bytes);
    expect(texts[0]).toContain('Odd IV');
    expect(texts[1]).toContain('Even V');
    expect(texts[1]).not.toContain('Odd');
    expect(texts[2]).toContain('Odd VI');
  });
});

describe('a set of the file updated or taken out', () => {
  it('takes its marked content out of every page and the set out of the file', async () => {
    const once = await baked(await textPdf(2), PdfChange.headerFooter('s1', footer()));
    const removed = await baked(once, PdfChange.removeHeaderFooter('s1', true));
    expect(textsOf(removed).some((text) => text.includes('Folio'))).toBe(false);
    expect(textsOf(removed)[0]).toContain('Page 1');
    expect((await engine.open(removed)).ok).toBe(true);
    expect((await engine.headerFooters())?.sets.size).toBe(0);
  });

  it('draws the update in place of what the set drew', async () => {
    const once = await baked(await textPdf(2), PdfChange.headerFooter('s1', footer()));
    const updated = await baked(
      once,
      PdfChange.headerFooter('s1', footer({ boxes: { headerRight: 'Draft' } })),
    );
    const texts = textsOf(updated);
    expect(texts.some((text) => text.includes('Folio'))).toBe(false);
    expect(texts.every((text) => text.includes('Draft'))).toBe(true);
  });
});

describe('a set shown live', () => {
  it('draws its words into the page, and draws them no more once taken away', async () => {
    const stored = await textPdf(1);
    expect((await engine.open(stored)).ok).toBe(true);
    expect(await footerInk()).toBe(0);
    await engine.showHeaderFooters([{ id: 's1', set: footer() }], []);
    expect(await footerInk()).toBeGreaterThan(0);
    await engine.showHeaderFooters([], []);
    expect(await footerInk()).toBe(0);
  });

  it("draws a file's own set no more once it is hidden", async () => {
    const bytes = await baked(await textPdf(1), PdfChange.headerFooter('s1', footer()));
    expect((await engine.open(bytes)).ok).toBe(true);
    expect(await footerInk()).toBeGreaterThan(0);
    await engine.showHeaderFooters([], ['s1']);
    expect(await footerInk()).toBe(0);
  });
});
