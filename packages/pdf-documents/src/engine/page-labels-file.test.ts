// organising-pages.md "Page labels", "In the file": a file's own ranges read as the reader reads them, written anew in
// the live order where a range was set here or the pages moved, an extracted document's pages keeping theirs.
import { beforeAll, describe, expect, it } from 'vitest';
import type { PageInfo, PdfEngine, PdfOpened } from '../engine-contract';
import { PdfLiveChanges } from '../live-changes';
import { PageLabels } from '../page-labels';
import { PageOrder } from '../page-order';
import { PdfChange, PdfChangeset } from '../pdf-change';
import { labelledPdf, rawPdf, readerWasm, textPdf } from '../testing/fixtures';
import { createPdfEngine } from './index';
import { keepPages } from './keep-pages';
import { readPageLabels, writePageLabels } from './page-labels-file';
import { openWriter } from './writer';

let engine: PdfEngine;
let check: PdfEngine;

beforeAll(async () => {
  engine = await createPdfEngine({ wasm: readerWasm() });
  check = await createPdfEngine({ wasm: readerWasm() });
});

const pagesOf = (result: PdfOpened): readonly PageInfo[] => {
  if (!result.ok) throw new Error('the fixture did not open');
  return result.pages;
};

/** Each page's label as the reader reads the file. */
const labelsOf = async (bytes: Uint8Array<ArrayBuffer>) =>
  pagesOf(await check.open(bytes)).map(({ label }) => label);

const PAGE = '<< /Type /Page /Parent 2 0 R /MediaBox [0 0 612 792] >>';

/** Four pages whose labels lie in a tree of two leaves: a style the format does not name, then no range at all. */
const treePdf = () =>
  rawPdf([
    '<< /Type /Catalog /Pages 2 0 R /PageLabels << /Kids [7 0 R 8 0 R] >> >>',
    '<< /Type /Pages /Kids [3 0 R 4 0 R 5 0 R 6 0 R] /Count 4 >>',
    PAGE,
    PAGE,
    PAGE,
    PAGE,
    '<< /Nums [0 << /S /Q /P (Cover) >> 1 << /S /R /St 0 >>] >>',
    '<< /Nums [3 (not a range) 9 << /S /D >>] >>',
  ]);

describe('readPageLabels', () => {
  it('reads each range at its first page, as the reader reads it', async () => {
    const pdf = (await openWriter(labelledPdf(), null))!;
    expect(readPageLabels(pdf, 3)).toEqual([
      { at: 0, range: { style: 'i', prefix: '', start: 1 } },
      { at: 2, range: { style: '1', prefix: 'A-', start: 1 } },
    ]);
  });

  it('walks a tree, reading what the format does not name as the reader does', async () => {
    const pdf = (await openWriter(treePdf(), null))!;
    expect(readPageLabels(pdf, 4)).toEqual([
      { at: 0, range: { style: 'none', prefix: 'Cover', start: 1 } },
      { at: 1, range: { style: 'I', prefix: '', start: 0 } },
      { at: 3, range: { style: '1', prefix: '', start: 4 } },
    ]);
    // The reader writes a roman 0 as nothing: the page is called by its number.
    expect(await labelsOf(treePdf())).toEqual(['Cover', null, 'I', '4']);
    // LiveDoc's labels of the ranges read are the reader's.
    const names = (['p:3', 'p:4', 'p:5', 'p:6'] as const).slice();
    const starts = PageLabels.fileStarts(names, readPageLabels(pdf, 4));
    expect(PageLabels.labels(names, starts)).toEqual(await labelsOf(treePdf()));
  });

  it('reads none where the file has none', async () => {
    expect(readPageLabels((await openWriter(await textPdf(2), null))!, 2)).toEqual([]);
  });
});

describe('writePageLabels', () => {
  it('writes ranges the reader reads back, and takes them all away', async () => {
    const pdf = (await openWriter(await textPdf(4), null))!;
    writePageLabels(pdf, [
      { at: 0, range: { style: 'I', prefix: '', start: 3 } },
      { at: 2, range: { style: 'a', prefix: 'S-', start: 1 } },
      { at: 3, range: { style: 'none', prefix: 'End', start: 1 } },
    ]);
    const written = (await pdf.save()) as Uint8Array<ArrayBuffer>;
    expect(await labelsOf(written)).toEqual(['III', 'IV', 'S-a', 'End']);
    const again = (await openWriter(written, null))!;
    writePageLabels(again, []);
    expect(await labelsOf((await again.save()) as Uint8Array<ArrayBuffer>)).toEqual([
      null,
      null,
      null,
      null,
    ]);
  });
});

describe('a bake of page labels', () => {
  it('writes a range set here as an addition', async () => {
    const pages = pagesOf(await engine.open(labelledPdf()));
    const doc = PdfLiveChanges.load();
    const change = PdfChange.labelPage(pages[1]!.name, null, {
      style: 'A',
      prefix: 'P',
      start: 5,
    })!;
    expect(PdfChangeset.apply(doc, [change]).ok).toBe(true);
    const baked = await engine.bake(PdfLiveChanges.encode(doc));
    if (!baked.ok || baked.kind === 'unchanged') throw new Error('the bake was refused');
    expect(baked.kind).toBe('addition');
    // A-1 starts a range of its own: it stays.
    expect(await labelsOf(baked.bytes)).toEqual(['i', 'PE', 'A-1']);
  });

  it('writes the ranges anew where pages moved, each keeping to its first page', async () => {
    const pages = pagesOf(await engine.open(labelledPdf()));
    const names = pages.map(({ name }) => name);
    const doc = PdfLiveChanges.load();
    // The last page, A-1, the first of its range, moved to the front.
    const ranks = PageOrder.moveRanks(PageOrder.ranked(names, new Map()), [names[2]!], 0);
    const moved = [...ranks].map(([page, rank]) => PdfChange.movePage(page, null, rank)!);
    expect(PdfChangeset.apply(doc, moved).ok).toBe(true);
    const baked = await engine.bake(PdfLiveChanges.encode(doc));
    if (!baked.ok || baked.kind === 'unchanged') throw new Error('the bake was refused');
    expect(await labelsOf(baked.bytes)).toEqual(['A-1', 'i', 'ii']);
  });

  it('leaves the file’s own ranges alone where nothing about them changed', async () => {
    const pages = pagesOf(await engine.open(labelledPdf()));
    const doc = PdfLiveChanges.load();
    expect(PdfChangeset.apply(doc, [PdfChange.turnPage(pages[0]!.name, null, 90)!]).ok).toBe(true);
    const baked = await engine.bake(PdfLiveChanges.encode(doc));
    if (!baked.ok || baked.kind === 'unchanged') throw new Error('the bake was refused');
    expect(await labelsOf(baked.bytes)).toEqual(['i', 'ii', 'A-1']);
  });

  it('reads the file’s ranges for the surface', async () => {
    pagesOf(await engine.open(labelledPdf()));
    expect(await engine.pageLabels()).toEqual([
      { at: 0, range: { style: 'i', prefix: '', start: 1 } },
      { at: 2, range: { style: '1', prefix: 'A-', start: 1 } },
    ]);
  });
});

describe('an extracted document', () => {
  it('keeps each page its label', async () => {
    const kept = (await keepPages(labelledPdf(), [1, 2], null))!;
    expect(await labelsOf(kept.bytes)).toEqual(['ii', 'A-1']);
  });
});
