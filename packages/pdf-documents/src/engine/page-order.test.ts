// organising-pages.md "Moving and duplicating", "Together", "In the file": the engine shows the pages in the live
// order, and a bake writes them so, each page keeping what is on it.
import { beforeAll, describe, expect, it } from 'vitest';
import type { PageInfo, PdfEngine, PdfOpened } from '../engine-contract';
import { PdfLiveChanges } from '../live-changes';
import { Mark } from '../mark';
import type { PageName } from '../page-name';
import { PageOrder } from '../page-order';
import { PdfChange, PdfChangeset } from '../pdf-change';
import { linksPdf, outlinePdf, readerWasm, textPdf } from '../testing/fixtures';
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

  // organising-pages.md "Deleting, extracting and replacing": a page left out of the order is deleted, and returns.
  it('hides the pages the order leaves out, and shows them again', async () => {
    const pages = pagesOf(await engine.open(stored));
    const names = pages.map(({ name }) => name);
    const kept = [names[3]!, names[0]!, names[2]!];
    expect((await engine.arrangePages(kept))?.map(({ name }) => name)).toEqual(kept);
    expect(await numbers(engine, 3)).toEqual(['4', '1', '3']);
    expect(await engine.pageText(3)).toBeNull();
    expect(await engine.drawPage(3, 0.1)).toBeNull();
    expect((await engine.arrangePages(names))?.map(({ name }) => name)).toEqual(names);
    expect(await numbers(engine, 4)).toEqual(['1', '2', '3', '4']);
  });

  it('refuses an order of other pages than the file has', async () => {
    const pages = pagesOf(await engine.open(stored));
    const names = pages.map(({ name }) => name);
    expect(await engine.arrangePages([])).toBeNull();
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

  // organising-pages.md "Deleting, extracting and replacing": the bookmarks and links that lead to pages counted.
  it('counts the bookmarks and the links on other pages that lead to the pages named', async () => {
    const outlined = pagesOf(await engine.open(outlinePdf())).map(({ name }) => name);
    expect(await engine.pointingAt([outlined[1]!])).toEqual({ bookmarks: 1, links: [] });
    expect(await engine.pointingAt(outlined)).toEqual({ bookmarks: 2, links: [] });
    const linked = pagesOf(await engine.open(linksPdf())).map(({ name }) => name);
    expect(await engine.pointingAt([linked[1]!])).toEqual({
      bookmarks: 0,
      links: [{ page: linked[0], id: 'o:5' }],
    });
    // A link on a page named leads nowhere once it goes with it.
    expect(await engine.pointingAt(linked)).toEqual({ bookmarks: 0, links: [] });
    expect(await engine.pointingAt([linked[0]!])).toEqual({ bookmarks: 0, links: [] });
  });

  // organising-pages.md "Deleting, extracting and replacing": a link that pointed at a page deleted goes nowhere, and an
  // undo brings its page back.
  it('keeps a link to a page deleted, however late the links are read', async () => {
    const names = pagesOf(await engine.open(linksPdf())).map(({ name }) => name);
    const before = await engine.links(0);
    await engine.arrangePages([names[0]!]);
    expect(await engine.links(0)).toEqual(before);
    await engine.arrangePages(names);
    expect(await engine.links(0)).toEqual(before);
  });

  it('writes no deleted page, nor what was made on it, and counts nothing lost', async () => {
    const logged: string[] = [];
    const logging = await createPdfEngine({ wasm: readerWasm(), log: (line) => logged.push(line) });
    const names = pagesOf(await logging.open(stored)).map(({ name }) => name);
    const doc = PdfLiveChanges.load();
    const highlight = (id: string, page: PageName) =>
      Mark.highlight({
        id,
        page,
        quads: [[74, 730, 180, 730, 74, 718, 180, 718]],
        text: 'Page',
        colour: '#fdf1a9',
        opacity: 1,
        author: 'Ada',
        createdAt: Date.UTC(2026, 11, 19, 9, 0, 0),
      })!;
    PdfLiveChanges.addMark(doc, highlight('kept', names[0]!));
    PdfLiveChanges.addMark(doc, highlight('gone', names[1]!));
    const result = PdfChangeset.apply(doc, [PdfChange.deletePage(names[1]!, null, 'Ada')!]);
    if (!result.ok) throw new Error('the delete was refused');
    expect(PdfLiveChanges.pageOrder(doc, names)).toEqual([names[0], names[2], names[3]]);
    await logging.arrangePages(PdfLiveChanges.pageOrder(doc, names));
    expect(logged).toContain(
      '[pdf] pages-arranged count=3 moved=2 deleted=1 turned=0 cropped=0 inserted=0',
    );
    const baked = await logging.bake(PdfLiveChanges.encode(doc));
    if (!baked.ok) throw new Error(`the bake was refused: ${baked.refusal}`);
    expect(baked).toMatchObject({ kind: 'rewrite', anchorsLost: 0, fieldsLost: 0 });
    expect(logged).toContain(
      '[pdf] pages-removed count=1 fields=0 links=0 bookmarks=0 places=0 other=0',
    );
    const check = await createPdfEngine({ wasm: readerWasm() });
    expect(pagesOf(await check.open(baked.bytes))).toHaveLength(3);
    expect(await numbers(check, 3)).toEqual(['1', '3', '4']);
    expect((await check.fileMarks(0)).map(({ id }) => id)).toEqual(['kept']);
  });

  // organising-pages.md "Rotating, cropping and resizing": a page turned in the file is shown turned, and back.
  it('shows each page at its turn, the file’s own where it has none', async () => {
    const logged: string[] = [];
    const turning = await createPdfEngine({ wasm: readerWasm(), log: (line) => logged.push(line) });
    const names = pagesOf(await turning.open(stored)).map(({ name }) => name);
    const turns = new Map([
      [names[1]!, 90 as const],
      [names[3]!, 180 as const],
    ]);
    const now = await turning.arrangePages(names, { turns });
    expect(now?.map(({ rotation }) => rotation)).toEqual([0, 90, 0, 180]);
    expect(logged).toContain(
      '[pdf] pages-arranged count=4 moved=0 deleted=0 turned=2 cropped=0 inserted=0',
    );
    const matrix = await turning.pageMatrix(1);
    expect(matrix).not.toBeNull();
    expect((await turning.arrangePages(names, {}))?.map(({ rotation }) => rotation)).toEqual([
      0, 0, 0, 0,
    ]);
  });
});
