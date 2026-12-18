// organising-pages.md "Moving and duplicating", "Together", "In the file": the engine shows the pages in the live
// order, and a bake writes them so, each page keeping what is on it.
import { beforeAll, describe, expect, it } from 'vitest';
import type { PageInfo, PdfEngine, PdfOpened } from '../engine-contract';
import { PdfLiveChanges } from '../live-changes';
import { Mark } from '../mark';
import type { PageName } from '../page-name';
import { PageOrder } from '../page-order';
import { PdfChange, PdfChangeset } from '../pdf-change';
import { readerWasm, textPdf } from '../testing/fixtures';
import { createPdfEngine } from './index';

let engine: PdfEngine;
let stored: Uint8Array<ArrayBuffer>;

beforeAll(async () => {
  engine = await createPdfEngine({ wasm: readerWasm() });
  stored = await textPdf(4);
});

const pagesOf = (result: PdfOpened): readonly PageInfo[] => {
  if (!result.ok) throw new Error('the fixture did not open');
  return result.pages;
};

/** Each page's number as its text says it ("Page 3"), in the order the engine holds them. */
async function numbers(of: PdfEngine, count: number): Promise<string[]> {
  const read: string[] = [];
  for (let index = 0; index < count; index += 1)
    read.push(/Page (\d+)/.exec((await of.pageText(index))?.text ?? '')?.[1] ?? '?');
  return read;
}

/** The live changes with `moving` moved to the gap `to`. */
function movedTo(names: readonly PageName[], moving: PageName[], to: number) {
  const doc = PdfLiveChanges.load();
  const ranks = PageOrder.moveRanks(PageOrder.ranked(names, new Map()), moving, to);
  const result = PdfChangeset.apply(
    doc,
    [...ranks].map(([page, rank]) => PdfChange.movePage(page, null, rank)!),
  );
  if (!result.ok) throw new Error('the move was refused');
  return doc;
}

describe('the page order in the engine', () => {
  it('reads and draws the pages by their places in the order, and back', async () => {
    const pages = pagesOf(await engine.open(stored));
    const names = pages.map(({ name }) => name);
    const order = PdfLiveChanges.pageOrder(movedTo(names, [names[3]!], 0), names);
    const arranged = await engine.arrangePages(order);
    expect(arranged?.map(({ name }) => name)).toEqual(order);
    expect(await numbers(engine, 4)).toEqual(['4', '1', '2', '3']);
    expect(await engine.drawPage(0, 0.1)).not.toBeNull();
    await engine.arrangePages(names);
    expect(await numbers(engine, 4)).toEqual(['1', '2', '3', '4']);
  });

  it('refuses an order of other pages than the file has', async () => {
    const pages = pagesOf(await engine.open(stored));
    const names = pages.map(({ name }) => name);
    expect(await engine.arrangePages(names.slice(1))).toBeNull();
    expect(await engine.arrangePages([...names.slice(1), 'p:9999'])).toBeNull();
    expect(await engine.arrangePages([names[0]!, ...names.slice(0, 3)])).toBeNull();
    expect(await numbers(engine, 4)).toEqual(['1', '2', '3', '4']);
  });

  it('writes the pages in the order, a mark on the page it was made on', async () => {
    const pages = pagesOf(await engine.open(stored));
    const names = pages.map(({ name }) => name);
    const doc = movedTo(names, [names[0]!, names[1]!], 4);
    const selection = await engine.selectText(1, { x: 74, y: 724 }, { x: 180, y: 724 });
    const mark = Mark.highlight({
      id: 'on-two',
      page: names[1]!,
      quads: selection!.quads,
      text: selection!.text,
      colour: '#fdf1a9',
      opacity: 1,
      author: 'Ada',
      createdAt: Date.UTC(2026, 11, 18, 9, 0, 0),
    })!;
    PdfLiveChanges.addMark(doc, mark);
    const baked = await engine.bake(PdfLiveChanges.encode(doc));
    if (!baked.ok) throw new Error(`the bake was refused: ${baked.refusal}`);
    expect(baked.kind).toBe('rewrite');
    const check = await createPdfEngine({ wasm: readerWasm() });
    pagesOf(await check.open(baked.bytes));
    expect(await numbers(check, 4)).toEqual(['3', '4', '1', '2']);
    // The highlight made on page 2 stands on page 2, now the fourth.
    expect((await check.fileMarks(3)).map(({ id }) => id)).toEqual(['on-two']);
    expect(await check.fileMarks(1)).toEqual([]);
  });
});
