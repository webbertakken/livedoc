// fields.md "Filling": a page's fields are answered in its tab order, as the page says by its Tabs; a page that says
// none keeps its declared order; the orders read are logged once per open.
import { beforeAll, describe, expect, it } from 'vitest';
import type { PdfEngine, PdfOpened } from '../engine-contract';
import { fillablePdf, tabbedPdf, readerWasm } from '../testing/fixtures';
import { createPdfEngine } from './index';

let engine: PdfEngine;
const logged: string[] = [];

beforeAll(async () => {
  engine = await createPdfEngine({ wasm: readerWasm(), log: (line) => logged.push(line) });
});

const opened = (result: PdfOpened) => {
  if (!result.ok) throw new Error('the fixture did not open');
};
const names = async (index: number) => (await engine.fields(index)).map((field) => field.name);

describe('a page’s tab order', () => {
  it('answers a page that says rows in its rows, tops a point apart on one row', async () => {
    opened(await engine.open(tabbedPdf()));
    expect(await names(0)).toEqual(['given', 'surname', 'town', 'ref']);
  });

  it('keeps the declared order of a page that says none', async () => {
    opened(await engine.open(tabbedPdf()));
    expect(await names(1)).toEqual(['email', 'phone']);
  });

  it('logs the orders once per open, as they are first read', async () => {
    opened(await engine.open(tabbedPdf()));
    logged.length = 0;
    await engine.fields(0);
    await engine.fields(1);
    expect(logged.filter((line) => line.startsWith('[pdf] field-tab-orders'))).toEqual([
      '[pdf] field-tab-orders declared=1 rows=1 columns=0 structure=0',
    ]);
  });

  it('reads another file’s orders afresh', async () => {
    opened(await engine.open(tabbedPdf()));
    await engine.fields(0);
    opened(await engine.open(fillablePdf()));
    expect((await names(0))[0]).toBe('name');
  });
});

// building-fields.md "Tab order and calculation order": an order set while fields are built is read in place of the
// page's own Tabs.
describe('a page’s tab order set', () => {
  it('answers the page in the order set, the others as they say', async () => {
    const result = await engine.open(tabbedPdf());
    opened(result);
    if (!result.ok) return;
    const order = result.pages.map(({ name }) => name);
    await engine.arrangePages(order, {}, { tabs: new Map([[order[0]!, 'columns']]) });
    expect(await names(0)).toEqual(['given', 'town', 'ref', 'surname']);
    expect(await names(1)).toEqual(['email', 'phone']);
    await engine.arrangePages(order, {}, { tabs: new Map([[order[0]!, 'structure']]) });
    expect(await names(0)).toEqual(['town', 'surname', 'given', 'ref']);
  });
});

// building-fields.md "Tab order and calculation order": By hand.
describe('a page’s order by hand', () => {
  it('answers the places it names first, in it, the rest after as declared', async () => {
    const result = await engine.open(tabbedPdf());
    opened(result);
    if (!result.ok) return;
    const order = result.pages.map(({ name }) => name);
    await engine.arrangePages(
      order,
      {},
      { tabs: new Map([[order[0]!, { hand: ['ref#0', 'town#0'] }]]) },
    );
    expect(await names(0)).toEqual(['ref', 'town', 'surname', 'given']);
  });
});
