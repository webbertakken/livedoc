import type { Protection } from '@livedoc/sheets';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import {
  applySheetWrite,
  cellKey,
  emptyLayout,
  namedRangeWrites,
  sheetFromJson,
  sheetToJson,
  type Sheet,
  type SheetJson,
  type SheetWrite,
  type NamedFunction,
  CellMap,
  SheetLimits,
  SPREADSHEET_THEMES,
} from '@livedoc/sheets';
import { ApiError } from '@/lib/api/core';
import type { FunctionsChange } from './functions-shrink';
import { setApiErrorReporter } from '@/lib/api/error-report';
import {
  SheetStore,
  sheetStoreFor,
  forgetSheetStores,
  SHEET_REFETCH_DEBOUNCE_MS,
} from './sheet-store-client';
import { inPlaceLink, type EngineLink } from './sheet-engine-link';
import type { LiveTabCopy, LiveTabCopyStore } from '@/lib/live-tab/live-tab-copies';
import { sheetRefusalMessage, writeRefusalMessage } from './sheet-refusals';

const by = { id: 'me', name: 'Me', color: '#000000' };
let seq = 3;
const rand = () => ((seq = (seq * 16807) % 2147483647) - 1) / 2147483646;

// A fake server: one sheet, writes applied in order, answers held until released.
function server(initial: SheetJson) {
  let sheet: Sheet = sheetFromJson(initial);
  const held: (() => void)[] = [];
  // Every write's room op, in the order the server stored them (the room relays them so).
  const ops: unknown[] = [];
  let hold = false;
  const api = {
    fetchSheets: vi.fn(async () => [sheetToJson(sheet)]),
    fetchWorkbook: vi.fn(async () => [
      { ...sheetToJson(sheet), cellCount: sheet.cells.size, rowsLoaded: sheet.layout.rows.length },
    ]),
    fetchSheetCells: vi.fn(),
    createSheet: vi.fn(
      async (_s: unknown, c: { id?: string; tabId: string; title: string; layout?: unknown }) => ({
        ...sheetToJson(sheet),
        id: c.id!,
        title: c.title,
      }),
    ),
    deleteSheet: vi.fn(async () => {}),
    writeSheet: vi.fn(
      async (_s: unknown, _id: string, req: { write: SheetWrite; wid?: string }) => {
        const r = applySheetWrite(sheet, req.write, { now: 1, by });
        sheet = r.sheet;
        ops.push({
          kind: 'sheets',
          sheetId: sheet.id,
          tabId: sheet.tabId,
          rev: sheet.rev,
          applied: r.applied,
          at: 1,
          by,
          wid: req.wid,
        });
        const answer = { applied: r.applied, rev: sheet.rev, cells: [] };
        if (!hold) return answer;
        return new Promise<typeof answer>((resolve) => held.push(() => resolve(answer)));
      },
    ),
  };
  return {
    api,
    get sheet() {
      return sheet;
    },
    // Someone else's write, straight into the server; returns its room op.
    external(write: SheetWrite) {
      const r = applySheetWrite(sheet, write, { now: 1, by });
      sheet = r.sheet;
      const op = {
        kind: 'sheets' as const,
        sheetId: sheet.id,
        tabId: sheet.tabId,
        rev: sheet.rev,
        applied: r.applied,
        at: 1,
        by,
      };
      ops.push(op);
      return op;
    },
    // The room's ops so far, delivered and forgotten.
    drain() {
      return ops.splice(0) as never[];
    },
    hold(on: boolean) {
      hold = on;
    },
    release() {
      while (held.length) held.shift()!();
    },
  };
}

const initial = (): SheetJson => ({
  id: 'sheet0001',
  tabId: 't1',
  title: 'Sheet 1',
  layout: emptyLayout(rand, 5, 3),
  cells: [],
  rev: 0,
  createdAt: 0,
  updatedAt: 0,
  updatedBy: by,
});

function store(
  api: ReturnType<typeof server>['api'],
  extra: Partial<{
    toast: (m: string) => void;
    pushUndo: (s: unknown) => void;
    wait: (ms: number) => Promise<void>;
    functions: readonly NamedFunction[];
    changeFunctions: (change: FunctionsChange) => void;
    writeCopies: LiveTabCopyStore;
  }> = {},
) {
  return new SheetStore({
    scope: { documentId: 'd1', ownerId: 'o', shareCode: null, tabId: null },
    self: () => by,
    locale: 'en-GB',
    pushUndo: extra.pushUndo ?? (() => {}),
    toast: extra.toast ?? (() => {}),
    api: api,
    ...(extra.wait ? { wait: extra.wait } : {}),
    ...(extra.functions ? { functions: extra.functions } : {}),
    ...(extra.changeFunctions ? { changeFunctions: extra.changeFunctions } : {}),
    ...(extra.writeCopies ? { writeCopies: extra.writeCopies } : {}),
  });
}

const flush = () => new Promise((r) => setTimeout(r, 0));

describe('the sheet store client', () => {
  let srv: ReturnType<typeof server>;
  let s: SheetStore;
  let rows: string[];
  let cols: string[];
  const set = (r: number, c: number, n: number): SheetWrite => ({
    kind: 'cells',
    cells: [{ r: rows[r]!, c: cols[c]!, i: { n } }],
  });
  const value = (r: number, c: number) => s.workbook('t1').value('sheet0001', r, c);

  beforeEach(async () => {
    srv = server(initial());
    rows = srv.sheet.layout.rows;
    cols = srv.sheet.layout.cols;
    s = store(srv.api);
    await s.loadTab('t1');
  });

  // formatting.md "Themes": the engine draws in the workbook's theme, the views told once a theme changes.
  it('sets the engine’s theme, telling the views only of a new one', () => {
    const before = s.getVersion();
    s.setTheme('t1', SPREADSHEET_THEMES[2]!);
    s.setTheme('t1', SPREADSHEET_THEMES[2]!);
    expect(s.workbook('t1').theme).toBe(SPREADSHEET_THEMES[2]);
    expect(s.getVersion()).toBe(before + 1);
  });

  it('loads a tab once and computes values', async () => {
    expect(s.status('t1')).toBe('ready');
    await s.loadTab('t1');
    expect(srv.api.fetchSheets).toHaveBeenCalledTimes(1);
    s.write('sheet0001', set(0, 0, 4));
    expect(value(0, 0)).toBe(4);
    await s.settle();
    expect(srv.sheet.rev).toBe(1);
  });
  // sheet-store.md "Changing a sheet" (write batching): writes made in one moment go as one, each its own undo step.
  it('sends the writes made in one moment as one, each still undone on its own', async () => {
    const steps: { undo: () => void }[] = [];
    const b = store(srv.api, { pushUndo: (st) => steps.push(st as never) });
    await b.loadTab('t1');
    b.write('sheet0001', set(0, 0, 1));
    b.write('sheet0001', set(0, 1, 2));
    expect([
      b.workbook('t1').value('sheet0001', 0, 0),
      b.workbook('t1').value('sheet0001', 0, 1),
    ]).toEqual([1, 2]);
    await b.settle();
    expect(srv.api.writeSheet).toHaveBeenCalledOnce();
    expect(srv.sheet.rev).toBe(1);
    for (const op of srv.drain()) b.receive(op);
    steps.pop()!.undo();
    await b.settle();
    expect([
      b.workbook('t1').value('sheet0001', 0, 0),
      b.workbook('t1').value('sheet0001', 0, 1),
    ]).toEqual([1, null]);
    expect(srv.sheet.cells.size).toBe(1);
  });

  // data-tools.md "Tables": a value typed in the row below a table grows it, one undo taking both back.
  it('grows a table by a value typed below it, and one undo takes the value and the growth back', async () => {
    const steps: { undo: () => void }[] = [];
    const b = store(srv.api, { pushUndo: (st) => steps.push(st as never) });
    await b.loadTab('t1');
    const table = {
      id: 'tbl001',
      name: 'Sales',
      r1: rows[0]!,
      c1: cols[0]!,
      r2: rows[1]!,
      c2: cols[1]!,
    };
    b.write('sheet0001', { kind: 'layout', changes: [{ k: 'table', id: 'tbl001', table }] });
    b.write('sheet0001', set(2, 1, 7));
    await b.settle();
    expect(srv.sheet.layout.tables).toEqual([{ ...table, r2: rows[2] }]);
    for (const op of srv.drain()) b.receive(op);
    steps.pop()!.undo();
    await b.settle();
    expect(srv.sheet.layout.tables).toEqual([table]);
    expect(b.workbook('t1').value('sheet0001', 2, 1)).toBeNull();
  });

  it('shows a write at once, sends writes in order, and converges with others', async () => {
    srv.hold(true);
    s.write('sheet0001', set(0, 0, 1));
    // A moment apart, so they go as two writes (writes made in one moment go as one: sheet-send-batch.ts).
    await flush();
    s.write('sheet0001', set(0, 1, 2));
    expect([value(0, 0), value(0, 1)]).toEqual([1, 2]);
    // Someone else writes C1 while ours are in flight; the room relays every write in the server's order.
    await flush();
    srv.external(set(0, 2, 9));
    for (const op of srv.drain()) s.receive(op);
    srv.hold(false);
    srv.release();
    await flush();
    await s.settle();
    for (const op of srv.drain()) s.receive(op);
    expect([value(0, 0), value(0, 1)]).toEqual([1, 2]);
    expect(srv.sheet.rev).toBe(3);
    // The server's order (ours, theirs, ours) shows the same.
    expect(s.sheet('sheet0001')!.cells.size).toBe(3);
  });
  it('drops repeats, applies the room in order and refetches after a gap', async () => {
    vi.useFakeTimers();
    const a = srv.external(set(1, 0, 5));
    s.receive(a);
    s.receive(a);
    srv.drain();
    expect(value(1, 0)).toBe(5);
    srv.external(set(1, 1, 6));
    const c = srv.external(set(1, 2, 7));
    s.receive(c);
    expect(value(1, 2)).toBeNull();
    await vi.advanceTimersByTimeAsync(500);
    vi.useRealTimers();
    await flush();
    expect(value(1, 2)).toBe(7);
    expect(value(1, 1)).toBe(6);
  });
  it('refuses a write past the limits at once, and reverts one the server refuses', async () => {
    const toast = vi.fn();
    s = store(srv.api, { toast });
    await s.loadTab('t1');
    expect(
      s.write('sheet0001', {
        kind: 'cells',
        cells: [{ r: rows[0]!, c: cols[0]!, i: { s: 'x'.repeat(10_001) } }],
      }),
    ).toBe('input_too_long');
    expect(toast).toHaveBeenCalledWith('A cell holds up to 10,000 characters');
    srv.api.writeSheet.mockRejectedValueOnce(new ApiError('sheet write', 413, 'sheet_full'));
    s.write('sheet0001', set(2, 0, 1));
    await s.settle();
    await flush();
    expect(toast).toHaveBeenLastCalledWith('This sheet holds the most cells it can');
    expect(value(2, 0)).toBeNull();
    expect(s.write('nope', set(0, 0, 1))).toBe('write_invalid');
  });
  it('keeps a write the server could not take for now and sends it again, waiting longer each time', async () => {
    const toast = vi.fn();
    const waits: number[] = [];
    s = store(srv.api, { toast, wait: async (ms) => void waits.push(ms) });
    await s.loadTab('t1');
    srv.api.writeSheet
      .mockRejectedValueOnce(new TypeError('Failed to fetch'))
      .mockRejectedValueOnce(new ApiError('sheet write', 503, null))
      .mockRejectedValueOnce(new ApiError('sheet write', 429, 'rate_limited'));
    s.write('sheet0001', set(2, 0, 4));
    await s.settle();
    expect(waits).toEqual([500, 1000, 2000]);
    expect(srv.api.writeSheet).toHaveBeenCalledTimes(4);
    expect(toast).not.toHaveBeenCalled();
    expect(value(2, 0)).toBe(4);
    expect(srv.sheet.cells.get(cellKey(rows[2]!, cols[0]!))?.input).toEqual({ n: 4 });
  });
  it('sends nothing again once the room has confirmed a write whose answer was lost', async () => {
    srv.api.writeSheet.mockImplementationOnce(async (...args) => {
      await srv.api.writeSheet.getMockImplementation()!(...args);
      throw new TypeError('Failed to fetch');
    });
    s = store(srv.api, {
      wait: async () => {
        for (const op of srv.drain()) s.receive(op);
      },
    });
    await s.loadTab('t1');
    s.write('sheet0001', set(2, 0, 4));
    await s.settle();
    expect(srv.api.writeSheet).toHaveBeenCalledTimes(1);
    expect(srv.sheet.rev).toBe(1);
    expect(value(2, 0)).toBe(4);
  });
  it('pushes an undo step that puts the cells back', async () => {
    const steps: { undo: () => void; redo: () => void }[] = [];
    s = store(srv.api, { pushUndo: (st) => steps.push(st as never) });
    await s.loadTab('t1');
    s.write('sheet0001', set(0, 0, 3));
    expect(steps).toHaveLength(1);
    steps[0]!.undo();
    expect(value(0, 0)).toBeNull();
    steps[0]!.redo();
    expect(value(0, 0)).toBe(3);
    await s.settle();
    expect(steps).toHaveLength(1);
  });
  it('undoes and redoes a change made alongside a write in the same step', async () => {
    const steps: { undo: () => void; redo: () => void }[] = [];
    s = store(srv.api, { pushUndo: (st) => steps.push(st as never) });
    await s.loadTab('t1');
    const alongside = { undo: vi.fn(), redo: vi.fn() };
    s.write('sheet0001', set(0, 0, 3), { alongside });
    expect(steps).toHaveLength(1);
    expect(alongside.redo).not.toHaveBeenCalled();
    steps[0]!.undo();
    expect(value(0, 0)).toBeNull();
    expect(alongside.undo).toHaveBeenCalledTimes(1);
    steps[0]!.redo();
    expect(value(0, 0)).toBe(3);
    expect(alongside.redo).toHaveBeenCalledTimes(1);
  });
  it('takes several writes as one change: one undo step puts them all back, a refusal applies none', async () => {
    const steps: { undo: () => void; redo: () => void }[] = [];
    s = store(srv.api, { pushUndo: (st) => steps.push(st as never) });
    await s.loadTab('t1');
    s.write('sheet0001', set(1, 0, 1));
    steps.length = 0;
    expect(
      s.writeAll([
        { sheetId: 'sheet0001', write: set(0, 0, 5) },
        { sheetId: 'sheet0001', write: set(1, 0, 6) },
      ]),
    ).toBeNull();
    expect([value(0, 0), value(1, 0)]).toEqual([5, 6]);
    expect(steps).toHaveLength(1);
    steps[0]!.undo();
    expect([value(0, 0), value(1, 0)]).toEqual([null, 1]);
    steps[0]!.redo();
    expect([value(0, 0), value(1, 0)]).toEqual([5, 6]);
    // One bad write refuses the whole change.
    expect(
      s.writeAll([
        { sheetId: 'sheet0001', write: set(2, 0, 7) },
        { sheetId: 'nope', write: set(0, 0, 1) },
      ]),
    ).toBe('write_invalid');
    expect(value(2, 0)).toBeNull();
    await s.settle();
  });
  // data-tools.md "Named ranges and named functions": a name moved to another sheet is one change.
  it('moves a named range to another sheet as one change, one undo step putting it back', async () => {
    const steps: { undo: () => void; redo: () => void }[] = [];
    s = store(srv.api, { pushUndo: (st) => steps.push(st as never) });
    await s.loadTab('t1');
    s.create({ id: 'sheet0002', tabId: 't1', title: 'Two', layout: emptyLayout(rand, 2, 2) });
    const one = s.sheet('sheet0001')!.layout;
    const two = s.sheet('sheet0002')!.layout;
    const cell = (l: typeof one) => ({
      r1: l.rows[0]!,
      c1: l.cols[0]!,
      r2: l.rows[0]!,
      c2: l.cols[0]!,
    });
    s.write('sheet0001', {
      kind: 'layout',
      changes: [{ k: 'name', name: 'Rate', range: cell(one) }],
    });
    steps.length = 0;
    const move = namedRangeWrites({
      was: { name: 'Rate', sheetId: 'sheet0001' },
      name: 'Rate',
      sheetId: 'sheet0002',
      range: cell(two),
    });
    expect(s.writeAll(move)).toBeNull();
    expect(s.sheet('sheet0001')!.layout.names).toBeUndefined();
    expect(s.sheet('sheet0002')!.layout.names).toEqual([{ name: 'Rate', ...cell(two) }]);
    expect(steps).toHaveLength(1);
    steps[0]!.undo();
    expect(s.sheet('sheet0001')!.layout.names).toEqual([{ name: 'Rate', ...cell(one) }]);
    expect(s.sheet('sheet0002')!.layout.names).toBeUndefined();
    await s.settle();
  });
  it('creates, deletes and hears sheets come and go', async () => {
    s.create({ id: 'sheet0002', tabId: 't1', title: 'Two', layout: emptyLayout(rand, 2, 2) });
    expect(s.titlesOn('t1').sort()).toEqual(['Sheet 1', 'Two']);
    await s.settle();
    s.receive({ kind: 'sheets', sheetId: 'sheet0002', tabId: 't1', rev: 1, deleted: true });
    expect(s.sheet('sheet0002')).toBeUndefined();
    s.receive({ kind: 'sheets', sheetId: 'sheet0001', tabId: 't1', rev: 9, created: true });
    s.receive({ kind: 'sheets', sheetId: 'unknown1', tabId: 't1', rev: 1, refetch: true });
    srv.api.createSheet.mockRejectedValueOnce(
      new ApiError('sheet create', 409, 'sheet_title_taken'),
    );
    s.create({ id: 'sheet0003', tabId: 't1', title: 'Sheet 1', layout: emptyLayout(rand, 2, 2) });
    await s.settle();
    expect(s.sheet('sheet0003')).toBeUndefined();
  });
  it('waits for a new tab to be saved: a create refused as tab_not_found is tried again', async () => {
    vi.useFakeTimers();
    try {
      srv.api.createSheet.mockRejectedValueOnce(new ApiError('sheet create', 404, 'tab_not_found'));
      s.create({ id: 'sheet0004', tabId: 't9', title: 'New', layout: emptyLayout(rand, 2, 2) });
      await vi.advanceTimersByTimeAsync(0);
      expect(s.sheet('sheet0004')).toBeTruthy();
      await vi.advanceTimersByTimeAsync(1000);
      await s.settle();
      expect(srv.api.createSheet).toHaveBeenCalledTimes(2);
      // Each try before the last says its tab may not be saved yet, so the race is not reported as an error.
      expect((srv.api.createSheet.mock.calls[0] as unknown[])[3]).toEqual({
        tabMayBeUnsaved: true,
      });
      expect(s.sheet('sheet0004')).toBeTruthy();
    } finally {
      vi.useRealTimers();
    }
  });
  it('deletes a sheet with its element, and Undo makes it again as it was', async () => {
    s.write('sheet0001', set(0, 0, 7));
    await s.settle();
    s.release(['sheet0001', 'notloaded']);
    expect(s.sheet('sheet0001')).toBeUndefined();
    await s.settle();
    expect(srv.api.deleteSheet).toHaveBeenCalledTimes(1);
    expect(srv.api.deleteSheet).toHaveBeenCalledWith(expect.anything(), 'sheet0001', {
      whenUnreferenced: true,
    });
    // A new sheet took the title meanwhile: the restored one takes the next free title.
    s.create({ id: 'sheet0009', tabId: 't1', title: 'Sheet 1', layout: emptyLayout(rand, 2, 2) });
    expect(s.restoreReleased('sheet0001')).toBe(true);
    // Back at once, as it was.
    expect(s.sheet('sheet0001')!.title).toBe('Sheet 1 2');
    expect(value(0, 0)).toBe(7);
    // Once: a second Undo of the same element has nothing to make.
    expect(s.restoreReleased('sheet0001')).toBe(false);
    await s.settle();
    const create = srv.api.createSheet.mock.calls.at(-1)![1] as Record<string, unknown>;
    expect(create).toMatchObject({ id: 'sheet0001', restore: true, title: 'Sheet 1 2' });
    expect((create.cells as unknown[]).length).toBe(1);
  });
  it('lets the caller take a refused create over', async () => {
    const toast = vi.fn();
    const own = store(srv.api, { toast });
    await own.loadTab('t1');
    srv.api.createSheet.mockRejectedValueOnce(new ApiError('sheet create', 404, 'sheet_not_found'));
    const onRefused = vi.fn((code: string | null) => code === 'sheet_not_found');
    own.create({ id: 'sheet0004', tabId: 't1', title: 'Copy', copyOf: 'gone00001' }, undefined, {
      onRefused,
    });
    await own.settle();
    expect(onRefused).toHaveBeenCalledWith('sheet_not_found');
    expect(toast).not.toHaveBeenCalled();
    expect(own.sheet('sheet0004')).toBeUndefined();
  });
  it('makes a second load while one is in flight wait for it, never settling on the empty tab', async () => {
    let answer!: (sheets: SheetJson[]) => void;
    const slow = store({
      ...srv.api,
      fetchSheets: vi.fn(() => new Promise<SheetJson[]>((resolve) => (answer = resolve))),
    });
    const first = slow.loadTab('t1');
    let secondDone = false;
    const second = slow.loadTab('t1').then(() => (secondDone = true));
    await flush();
    expect(secondDone).toBe(false);
    answer([sheetToJson(srv.sheet)]);
    await Promise.all([first, second]);
    expect(slow.sheet('sheet0001')).toBeDefined();
  });
  it('fails a tab load quietly and resyncs', async () => {
    const bad = store({
      ...srv.api,
      fetchSheets: vi.fn(async () => {
        throw new ApiError('sheets', 500, null);
      }),
    });
    await bad.loadTab('t1');
    expect(bad.status('t1')).toBe('error');
    s.resync();
    await flush();
    expect(srv.api.fetchSheets).toHaveBeenCalledTimes(2);
  });
  // docs/specs/013-workspace/workbench-embeds.md WB70: a sheet that cannot load logs, and a failure the api client did
  // not report is a recent error a bug report carries.
  it('logs a failed tab load and reports what the api client did not', async () => {
    const warn = vi.spyOn(console, 'warn').mockImplementation(() => {});
    const seen: string[] = [];
    setApiErrorReporter((t) => seen.push(t));
    const broken = store({
      ...srv.api,
      fetchSheets: vi.fn(async () => {
        throw new TypeError('not iterable');
      }),
    });
    await broken.loadTab('t1');
    expect(warn).toHaveBeenCalledWith('[sheets] sheets.load.failed', {
      status: 0,
      name: 'TypeError',
    });
    expect(seen).toEqual(['LoadFailed.Sheets.TypeError']);
    setApiErrorReporter(null);
    warn.mockRestore();
  });
  it('keeps one store per document and names refusals', () => {
    forgetSheetStores();
    const deps = {
      scope: { documentId: 'dX', ownerId: 'o', shareCode: null, tabId: null },
      self: () => by,
      locale: 'en',
      pushUndo: () => {},
      toast: () => {},
    };
    expect(sheetStoreFor(deps)).toBe(sheetStoreFor(deps));
    expect(sheetRefusalMessage(null)).toBe("Couldn't save that change");
    // A spreadsheet's limits in its own words, and the rest as a Plan Sheet's.
    expect(sheetRefusalMessage('workbook_full', true)).toBe(
      'This spreadsheet holds up to 1,000,000 rows and 20,000,000 cells',
    );
    expect(sheetRefusalMessage('sheet_too_large', true)).toBe(
      'A sheet holds up to 18,278 columns (A to ZZZ)',
    );
    expect(sheetRefusalMessage('sheet_too_large')).toBe(
      'A sheet holds up to 10,000 rows and 200 columns',
    );
    expect(sheetRefusalMessage('sheet_full', true)).toBe('This sheet holds the most cells it can');
    expect(cellKey('a', 'b')).toBe('a:b');
  });
});

// A change past one write's size (a big paste, fill or CSV import) is split before it is checked, so the per-write
// cap never refuses what the sheet allows; the parts go in order, as one undo step.
describe('a write past one write size', () => {
  it('is accepted, shown at once, sent as parts in order, and undone in one step', async () => {
    const big: SheetJson = {
      ...initial(),
      id: 'sheetBIG1',
      layout: emptyLayout(rand, 120, 100),
    };
    const sent: SheetWrite[] = [];
    const steps: { undo: () => void; redo: () => void }[] = [];
    const toast = vi.fn();
    const s = new SheetStore({
      scope: { documentId: 'dBig', ownerId: 'o', shareCode: null, tabId: null },
      self: () => by,
      locale: 'en-GB',
      pushUndo: (st) => steps.push(st),
      toast,
      api: {
        fetchSheets: async () => [big],
        writeSheet: vi.fn(async (_s: unknown, _id: string, req: { write: SheetWrite }) => {
          sent.push(req.write);
          return { applied: req.write, rev: sent.length, cells: [] };
        }),
      } as never,
    });
    await s.loadTab('t1');
    const { rows, cols } = big.layout;
    const cells = rows.flatMap((r, ri) =>
      cols.map((c, ci) => ({ r, c, i: { n: ri * 100 + ci + 1 } })),
    );
    expect(cells).toHaveLength(12_000);
    expect(s.write('sheetBIG1', { kind: 'cells', cells })).toBeNull();
    expect(toast).not.toHaveBeenCalled();
    const wb = () => s.workbook('t1');
    expect([wb().value('sheetBIG1', 0, 0), wb().value('sheetBIG1', 119, 99)]).toEqual([1, 12_000]);
    expect(s.sheet('sheetBIG1')!.cells.size).toBe(12_000);
    await s.settle();
    expect(sent).toHaveLength(3);
    const sentCells = sent.flatMap((w) => (w.kind === 'cells' ? w.cells : []));
    expect(sentCells.map((x) => cellKey(x.r, x.c))).toEqual(cells.map((x) => cellKey(x.r, x.c)));
    expect(sent.every((w) => w.kind === 'cells' && w.cells.length <= 5_000)).toBe(true);
    expect(steps).toHaveLength(1);
    steps[0]!.undo();
    expect(s.sheet('sheetBIG1')!.cells.size).toBe(0);
    expect([wb().value('sheetBIG1', 0, 0), wb().value('sheetBIG1', 119, 99)]).toEqual([null, null]);
    expect(steps).toHaveLength(1);
    await s.settle();
    expect(sent).toHaveLength(6);
  });
});

// The store's quieter paths: Plan cards handed to the workbooks, sheets made and gone in the room, refetches after
// a gap, answers that arrive after their sheet went, and refusals that drop a sheet.
describe('the sheet store client, edges', () => {
  let srv: ReturnType<typeof server>;
  let s: SheetStore;
  let toast: ReturnType<typeof vi.fn<(m: string) => void>>;
  const cellAt = (r: number, c: number, n: number): SheetWrite => ({
    kind: 'cells',
    cells: [{ r: srv.sheet.layout.rows[r]!, c: srv.sheet.layout.cols[c]!, i: { n } }],
  });

  beforeEach(async () => {
    srv = server(initial());
    toast = vi.fn();
    s = store(srv.api, { toast });
    await s.loadTab('t1');
  });

  it('hands Plan cards to its workbooks once, and knows when a formula reads them', () => {
    s.workbook('t1');
    expect(s.usesCards()).toBe(false);
    const v = s.version;
    s.setCards(null);
    expect(s.version).toBe(v);
    const cards = { items: [], types: [] };
    s.setCards(cards);
    expect(s.version).toBe(v + 1);
    s.setCards(cards);
    expect(s.version).toBe(v + 1);
    s.write('sheet0001', {
      kind: 'cells',
      cells: [
        {
          r: srv.sheet.layout.rows[0]!,
          c: srv.sheet.layout.cols[0]!,
          i: { f: { t: 'CARDCOUNT()', r: [] } },
        },
      ],
    });
    expect(s.usesCards()).toBe(true);
    // The Worker read the cards: none.
    expect(s.workbook('t1').value('sheet0001', 0, 0)).toBe(0);
  });

  it('fetches a sheet made in the room on a loaded tab, and ignores one on a tab not loaded', async () => {
    srv.api.fetchSheets.mockClear();
    s.receive({ kind: 'sheets', sheetId: 'sheet0009', tabId: 't2', rev: 0, created: true });
    expect(srv.api.fetchSheets).not.toHaveBeenCalled();
    srv.api.fetchSheets.mockResolvedValueOnce([
      { ...sheetToJson(srv.sheet), id: 'sheet0009', title: 'New' },
    ]);
    s.receive({ kind: 'sheets', sheetId: 'sheet0009', tabId: 't1', rev: 0, created: true });
    await flush();
    expect(srv.api.fetchSheets).toHaveBeenCalledWith(expect.anything(), { ids: ['sheet0009'] });
    expect(s.sheet('sheet0009')?.title).toBe('New');
    // Ops for a sheet it does not have, and a deletion of one it does not have, are ignored.
    s.receive({
      kind: 'sheets',
      sheetId: 'unknown1',
      tabId: 't1',
      rev: 3,
      applied: cellAt(0, 0, 1),
    });
    s.receive({ kind: 'sheets', sheetId: 'unknown1', tabId: 't1', rev: 3, deleted: true });
    expect(s.sheet('unknown1')).toBeUndefined();
  });

  // A sheet made while its tab's load is in flight may be missing from that load's answer: once the load lands, the
  // store fetches it, so a sheet bar listing it never opens on "no longer in this spreadsheet".
  it('fetches a sheet made in the room while its tab is still loading, once the load lands', async () => {
    let land!: (sheets: SheetJson[]) => void;
    srv.api.fetchSheets.mockClear();
    srv.api.fetchSheets.mockImplementationOnce(() => new Promise((resolve) => (land = resolve)));
    const loading = s.loadTab('t2');
    s.receive({ kind: 'sheets', sheetId: 'sheet0009', tabId: 't2', rev: 0, created: true });
    srv.api.fetchSheets.mockResolvedValueOnce([
      { ...sheetToJson(srv.sheet), id: 'sheet0009', tabId: 't2', title: 'New' },
    ]);
    land([]);
    await loading;
    await flush();
    expect(srv.api.fetchSheets).toHaveBeenLastCalledWith(expect.anything(), { ids: ['sheet0009'] });
    expect(s.sheet('sheet0009')?.title).toBe('New');
  });

  it('fetches a sheet just made once however many ask, and nothing for one it holds', async () => {
    srv.api.fetchSheets.mockClear();
    srv.api.fetchSheets.mockResolvedValueOnce([
      { ...sheetToJson(srv.sheet), id: 'sheet0010', title: 'Made' },
    ]);
    await Promise.all([s.fetchSheet('sheet0010'), s.fetchSheet('sheet0010')]);
    s.receive({ kind: 'sheets', sheetId: 'sheet0010', tabId: 't1', rev: 0, created: true });
    await s.fetchSheet('sheet0010');
    await flush();
    expect(srv.api.fetchSheets).toHaveBeenCalledTimes(1);
    expect(s.sheet('sheet0010')?.title).toBe('Made');
  });

  it('drops a sheet a refetch no longer finds, and keeps it when the refetch fails', async () => {
    vi.useFakeTimers();
    srv.api.fetchSheets.mockRejectedValueOnce(new Error('offline'));
    s.receive({ kind: 'sheets', sheetId: 'sheet0001', tabId: 't1', rev: 5, refetch: true });
    await vi.advanceTimersByTimeAsync(SHEET_REFETCH_DEBOUNCE_MS);
    expect(s.sheet('sheet0001')).toBeDefined();
    srv.api.fetchSheets.mockResolvedValueOnce([]);
    s.receive({ kind: 'sheets', sheetId: 'sheet0001', tabId: 't1', rev: 5, refetch: true });
    await vi.advanceTimersByTimeAsync(SHEET_REFETCH_DEBOUNCE_MS);
    vi.useRealTimers();
    expect(s.sheet('sheet0001')).toBeUndefined();
  });

  it('settles its own pending write when the room says to refetch it', async () => {
    vi.useFakeTimers();
    srv.hold(true);
    s.write('sheet0001', cellAt(0, 0, 4));
    await vi.advanceTimersByTimeAsync(0);
    const [op] = srv.drain() as { wid: string }[];
    s.receive({
      kind: 'sheets',
      sheetId: 'sheet0001',
      tabId: 't1',
      rev: 1,
      refetch: true,
      wid: op!.wid,
    });
    await vi.advanceTimersByTimeAsync(SHEET_REFETCH_DEBOUNCE_MS);
    srv.release();
    await vi.advanceTimersByTimeAsync(0);
    vi.useRealTimers();
    await s.settle();
    expect(s.workbook('t1').value('sheet0001', 0, 0)).toBe(4);
  });

  it('refetches when its own answer skips a rev (someone else wrote in between)', async () => {
    vi.useFakeTimers();
    srv.external(cellAt(1, 0, 7));
    srv.drain();
    s.write('sheet0001', cellAt(0, 0, 1));
    await vi.advanceTimersByTimeAsync(0);
    await vi.advanceTimersByTimeAsync(SHEET_REFETCH_DEBOUNCE_MS);
    vi.useRealTimers();
    await flush();
    expect([
      s.workbook('t1').value('sheet0001', 0, 0),
      s.workbook('t1').value('sheet0001', 1, 0),
    ]).toEqual([1, 7]);
  });

  it('ignores an answer that arrives after its sheet went', async () => {
    srv.hold(true);
    s.write('sheet0001', cellAt(0, 0, 4));
    await flush();
    s.receive({ kind: 'sheets', sheetId: 'sheet0001', tabId: 't1', rev: 9, deleted: true });
    srv.release();
    await s.settle();
    expect(s.sheet('sheet0001')).toBeUndefined();
  });

  it('drops a sheet the server says is gone when a write is refused', async () => {
    srv.api.writeSheet.mockRejectedValueOnce(new ApiError('sheet write', 404, 'sheet_not_found'));
    srv.api.fetchSheets.mockResolvedValueOnce([]);
    s.write('sheet0001', cellAt(0, 0, 4));
    await s.settle();
    await flush();
    expect(toast).toHaveBeenCalledWith('This sheet is no longer in this document');
    expect(s.sheet('sheet0001')).toBeUndefined();
  });

  it('drops a refused create whose source has gone, saying so', async () => {
    srv.api.createSheet.mockRejectedValueOnce(new ApiError('sheet create', 404, 'sheet_not_found'));
    s.create({ id: 'sheet0005', tabId: 't1', title: 'Copy', copyOf: 'gone00001' });
    await s.settle();
    expect(toast).toHaveBeenCalledWith('This sheet is no longer in this document');
    expect(s.sheet('sheet0005')).toBeUndefined();
  });

  it('says a refused delete, but not one already gone', async () => {
    srv.api.deleteSheet.mockRejectedValueOnce(new ApiError('sheet delete', 403, 'forbidden'));
    s.release(['sheet0001']);
    await s.settle();
    expect(toast).toHaveBeenCalledWith("Couldn't save that change");
    toast.mockClear();
    srv.api.deleteSheet.mockRejectedValueOnce(new ApiError('sheet delete', 404, 'sheet_not_found'));
    s.restoreReleased('sheet0001');
    await s.settle();
    s.release(['sheet0001']);
    await s.settle();
    expect(toast).not.toHaveBeenCalled();
  });
});

describe('validation rules in the store (docs/specs/029-sheets/data-validation.md)', () => {
  const ruled = (): SheetJson => {
    const json = initial();
    const { rows, cols } = json.layout;
    return {
      ...json,
      layout: {
        ...json.layout,
        rules: [
          {
            id: 'rule01',
            r1: rows[0]!,
            c1: cols[0]!,
            r2: rows[4]!,
            c2: cols[0]!,
            is: 'list',
            opts: [{ v: 'Done' }],
          },
        ],
      },
    };
  };
  it('refuses a value a Reject rule does not allow, naming the cell; saves an option in its spelling', async () => {
    const srv = server(ruled());
    const toasts: string[] = [];
    const s = store(srv.api, { toast: (m) => toasts.push(m) });
    await s.loadTab('t1');
    const { rows, cols } = s.sheet('sheet0001')!.layout;
    expect(
      s.write('sheet0001', {
        kind: 'cells',
        cells: [{ r: rows[1]!, c: cols[0]!, i: { s: 'Nope' } }],
      }),
    ).toBe('value_invalid');
    expect(toasts).toEqual(["A2: Choose one of the dropdown's options: Done"]);
    expect(
      s.write('sheet0001', {
        kind: 'cells',
        cells: [{ r: rows[1]!, c: cols[0]!, i: { s: 'done' } }],
      }),
    ).toBeNull();
    await flush();
    expect(srv.sheet.cells.get(`${rows[1]}:${cols[0]}`)?.input).toEqual({ s: 'Done' });
  });
  it('stores an import or a quiet write as it is, telling the api it is unchecked', async () => {
    const srv = server(ruled());
    const s = store(srv.api);
    await s.loadTab('t1');
    const { rows, cols } = s.sheet('sheet0001')!.layout;
    const cell = (v: string): SheetWrite => ({
      kind: 'cells',
      cells: [{ r: rows[2]!, c: cols[0]!, i: { s: v } }],
    });
    expect(s.write('sheet0001', cell('Imported'), { unchecked: true })).toBeNull();
    await flush();
    expect(s.write('sheet0001', cell('Synced'), { undoable: false })).toBeNull();
    await flush();
    await flush();
    const sent = srv.api.writeSheet.mock.calls.map((c) => c[2] as { unchecked?: boolean });
    expect(sent.map((r) => r.unchecked)).toEqual([true, true]);
  });
  it('shrinks another sheet’s range and dropdown into one whose rows go, in the same undo step', async () => {
    // Two sheets on the tab, each stored by a fake server that applies writes in order.
    const sheets = new Map<string, Sheet>([
      ['sheet0001', sheetFromJson(initial())],
      [
        'sheet0002',
        sheetFromJson({
          ...initial(),
          id: 'sheet0002',
          title: 'Sum',
          layout: emptyLayout(rand, 3, 2),
        }),
      ],
    ]);
    const sent: { id: string; write: SheetWrite }[] = [];
    const api = {
      fetchSheets: vi.fn(async () => [...sheets.values()].map(sheetToJson)),
      fetchWorkbook: vi.fn(),
      fetchSheetCells: vi.fn(),
      createSheet: vi.fn(),
      deleteSheet: vi.fn(async () => {}),
      writeSheet: vi.fn(async (_s: unknown, id: string, req: { write: SheetWrite }) => {
        sent.push({ id, write: req.write });
        const r = applySheetWrite(sheets.get(id)!, req.write, { now: 1, by });
        sheets.set(id, r.sheet);
        return { applied: r.applied, rev: r.sheet.rev, cells: [] };
      }),
    };
    const steps: { undo: () => void }[] = [];
    const two = store(api, { pushUndo: (st) => steps.push(st as never) });
    await two.loadTab('t1');
    const a = sheets.get('sheet0001')!.layout;
    const b = sheets.get('sheet0002')!.layout;
    const range = {
      s: 'sheet0001',
      r1: a.rows[0]!,
      c1: a.cols[0]!,
      r2: a.rows[2]!,
      c2: a.cols[0]!,
    };
    two.write('sheet0002', {
      kind: 'cells',
      cells: [{ r: b.rows[0]!, c: b.cols[0]!, i: { f: { t: 'SUM(@0)', r: [range] } } }],
    });
    // A Dropdown from a Range on sheet0002 reading the same cells.
    const rule = {
      id: 'rule01',
      r1: b.rows[1]!,
      c1: b.cols[0]!,
      r2: b.rows[2]!,
      c2: b.cols[0]!,
      is: 'range' as const,
      src: range,
    };
    two.write('sheet0002', { kind: 'layout', changes: [{ k: 'vrule', id: rule.id, rule }] });
    const src = () => two.sheet('sheet0002')!.layout.rules?.[0]?.src;
    two.write('sheet0001', {
      kind: 'cells',
      cells: [1, 2, 3].map((n, i) => ({ r: a.rows[i]!, c: a.cols[0]!, i: { n } })),
    });
    await two.settle();
    steps.length = 0;
    const sum = () => two.workbook('t1').value('sheet0002', 0, 0);
    expect(sum()).toBe(6);
    two.write('sheet0001', { kind: 'layout', changes: [{ k: 'deleteRows', ids: [a.rows[0]!] }] });
    expect(sum()).toBe(5);
    expect(src()).toEqual({ ...range, r1: a.rows[1] });
    expect(steps).toHaveLength(1);
    await two.settle();
    expect(sent.at(-1)?.id).toBe('sheet0002');
    steps[0]!.undo();
    await two.settle();
    expect(sum()).toBe(6);
    expect(src()).toEqual(range);
  });
  // D301 as ruled: the deletion's undo step carries the definitions it shrank.
  function shrinking() {
    const srv = server(initial());
    const { rows, cols } = srv.sheet.layout;
    const ref = { s: 'sheet0001', r1: rows[0]!, c1: cols[0]!, r2: rows[2]!, c2: cols[0]!, a: 15 };
    const picked: NamedFunction = { name: 'PICKED', params: [], body: '=SUM(@0)', refs: [ref] };
    const shrunk: NamedFunction = { ...picked, refs: [{ ...ref, r1: rows[1]! }] };
    const kept = { list: [picked] as readonly NamedFunction[] };
    const steps: { undo: () => void; redo: () => void }[] = [];
    const s = store(srv.api, {
      functions: [picked],
      changeFunctions: (change) => void (kept.list = change(kept.list) ?? kept.list),
      pushUndo: (st) => steps.push(st as never),
    });
    const del = () =>
      s.write('sheet0001', { kind: 'layout', changes: [{ k: 'deleteRows', ids: [rows[0]!] }] });
    return { s, rows, cols, picked, shrunk, kept, steps, del };
  }
  it('shrinks the named functions a deletion reaches; undo puts them back, redo shrinks again', async () => {
    const { s, picked, shrunk, kept, steps, del } = shrinking();
    await s.loadTab('t1');
    del();
    expect(kept.list).toEqual([shrunk]);
    steps[0]!.undo();
    await s.settle();
    await flush();
    expect(kept.list).toEqual([picked]);
    steps[0]!.redo();
    expect(kept.list).toEqual([shrunk]);
  });
  it('leaves a definition someone edited after the deletion when it is undone', async () => {
    const { s, shrunk, kept, steps, del } = shrinking();
    await s.loadTab('t1');
    del();
    const theirs = { ...shrunk, description: 'Theirs' };
    kept.list = [theirs];
    steps[0]!.undo();
    await s.settle();
    await flush();
    expect(kept.list).toEqual([theirs]);
  });
  it('changes no named function for a deletion none reads', async () => {
    const { s, cols, kept, steps } = shrinking();
    await s.loadTab('t1');
    const before = kept.list;
    s.write('sheet0001', { kind: 'layout', changes: [{ k: 'deleteCols', ids: [cols[1]!] }] });
    steps[0]!.undo();
    await s.settle();
    expect(kept.list).toBe(before);
  });
  it('words a refusal without a line as the store does', () => {
    expect(writeRefusalMessage({ error: 'rules_full' })).toBe(
      'This sheet holds the most rules it can',
    );
    expect(writeRefusalMessage({ error: 'value_invalid', line: 'Enter a date' })).toBe(
      'Enter a date',
    );
  });
});

// docs/specs/029-sheets/spreadsheet.md "The workbook shape": a spreadsheet's sheet tabs are one workbook, so a
// formula on one reads another, and one load brings them all.
describe('a spreadsheet’s store', () => {
  const one = emptyLayout(rand, 3, 2);
  const two = emptyLayout(rand, 3, 2);
  const sheets: SheetJson[] = [
    {
      ...sheetToJson({
        id: 'sheetOne',
        tabId: 'tabA',
        title: 'Sheet1',
        layout: one,
        cells: CellMap.from([[cellKey(one.rows[0]!, one.cols[0]!), { input: { n: 21 } }]]),
        rev: 1,
        createdAt: 0,
        updatedAt: 0,
        updatedBy: by,
      }),
    },
    {
      ...sheetToJson({
        id: 'sheetTwo',
        tabId: 'tabB',
        title: 'Costs',
        layout: two,
        cells: CellMap.from([
          [
            cellKey(two.rows[0]!, two.cols[0]!),
            {
              input: { f: { t: '@0*2', r: [{ s: 'sheetOne', r1: one.rows[0], c1: one.cols[0] }] } },
            },
          ],
        ]),
        rev: 1,
        createdAt: 0,
        updatedAt: 0,
        updatedBy: by,
      }),
    },
  ];
  function make(oneWorkbook: boolean, engine?: () => EngineLink) {
    const fetchSheets = vi.fn(async (_s: unknown, which: { tabId?: string }) =>
      sheets.filter((s) => s.tabId === which.tabId),
    );
    const fetchWorkbook = vi.fn(async () =>
      sheets.map((s) => ({ ...s, cellCount: s.cells.length, rowsLoaded: s.layout.rows.length })),
    );
    const store = new SheetStore({
      scope: { documentId: 'book', ownerId: 'o', shareCode: null, tabId: null },
      oneWorkbook,
      ...(engine ? { engine } : {}),
      self: () => by,
      locale: 'en-GB',
      pushUndo: vi.fn(),
      toast: vi.fn(),
      api: {
        fetchSheets,
        fetchWorkbook,
        fetchSheetCells: vi.fn(),
        createSheet: vi.fn(),
        // A write lands as sent, one rev on.
        writeSheet: vi.fn(async (_s: unknown, _id: string, req: { write: SheetWrite }) => ({
          applied: req.write,
          rev: 2,
          cells: [],
        })),
        deleteSheet: vi.fn(),
      } as never,
    });
    return { store, fetchSheets, fetchWorkbook };
  }

  it('loads every sheet with the first tab, and reads across them', async () => {
    const { store, fetchWorkbook } = make(true);
    await store.loadTab('tabB');
    expect(fetchWorkbook).toHaveBeenCalledWith(expect.anything(), { tabId: 'tabB' });
    expect(store.loading('sheetOne')).toBe(false);
    expect(store.status('tabA')).toBe('ready');
    expect(store.workbook('tabB').value('sheetTwo', 0, 0)).toBe(42);
    expect(store.workbook('tabA')).toBe(store.workbook('tabB'));
    expect(store.titlesOn('tabA')).toEqual(['Sheet1', 'Costs']);
  });

  // spreadsheet.md "Sheets in the sheet bar": a move reorders the engine's sheets, as SHEET counts them.
  it('counts its sheets in the tabs’ order, before and after its engine starts', async () => {
    const { store } = make(true);
    store.orderSheets(['tabB']);
    await store.loadTab('tabA');
    const ids = () =>
      store
        .workbook('tabA')
        .sheetList()
        .map((s) => s.id);
    expect(ids()).toEqual(['sheetTwo', 'sheetOne']);
    store.orderSheets(['tabA', 'tabB']);
    expect(ids()).toEqual(['sheetOne', 'sheetTwo']);
  });

  // spreadsheet.md "Limits": a spreadsheet's engine and checks take the workbook's limits, its refusals its words.
  it("holds a spreadsheet's sheets to the workbook's limits", async () => {
    const long = (store: SheetStore) => {
      const sheet = store.sheet('sheetOne')!;
      return store.write('sheetOne', {
        kind: 'cells',
        cells: [
          { r: sheet.layout.rows[1]!, c: sheet.layout.cols[1]!, i: { s: 'x'.repeat(20_000) } },
        ],
      });
    };
    const book = make(true).store;
    await book.loadTab('tabA');
    expect(book.workbook('tabA').limits).toBe(SheetLimits.spreadsheet);
    expect(long(book)).toBeNull();
    await book.settle();
    const plan = make(false).store;
    await plan.loadTab('tabA');
    expect(long(plan)).toBe('input_too_long');
  });

  // settings.md "Calculation": a spreadsheet's iterative calculation reaches its engine, and a change to it reworks it.
  it('gives the engine the workbook’s iterative calculation, and works values out afresh when it changes', async () => {
    const { store } = make(true);
    await store.loadTab('tabA');
    const wb = store.workbook('tabA');
    const setIteration = vi.spyOn(wb, 'setIteration');
    const deps = {
      scope: { documentId: 'book', ownerId: 'o', shareCode: null, tabId: null },
      oneWorkbook: true,
      self: () => by,
      locale: 'en-GB',
      pushUndo: vi.fn(),
      toast: vi.fn(),
    };
    const version = store.getVersion();
    store.update(deps);
    expect(setIteration).not.toHaveBeenCalled();
    expect(store.getVersion()).toBe(version);
    const on = { on: true, max: 10, threshold: 0.01 };
    store.update({ ...deps, iteration: on });
    expect(setIteration).toHaveBeenCalledWith(on);
    expect(store.getVersion()).toBe(version + 1);
    store.update({ ...deps, iteration: { ...on } });
    expect(setIteration).toHaveBeenCalledTimes(1);
  });

  // formulas.md "Locale": the spreadsheet's locale and time zone reach its engine, and a change to either reworks it.
  it('gives the engine the workbook’s locale and time zone, and starts it afresh when they change', async () => {
    const { store } = make(true);
    await store.loadTab('tabA');
    const deps = {
      scope: { documentId: 'book', ownerId: 'o', shareCode: null, tabId: null },
      oneWorkbook: true,
      self: () => by,
      locale: 'en-GB',
      pushUndo: vi.fn(),
      toast: vi.fn(),
    };
    store.update(deps);
    const before = store.workbook('tabA');
    expect(before.timeZone).toBeUndefined();
    const version = store.getVersion();
    store.update({ ...deps, locale: 'de-DE', timeZone: 'Asia/Tokyo' });
    expect(store.getVersion()).toBe(version + 1);
    const after = store.workbook('tabA');
    expect(after).not.toBe(before);
    expect(after.locale).toBe('de-DE');
    expect(after.timeZone).toBe('Asia/Tokyo');
    expect(store.status('tabA')).toBe('ready');
    store.update({ ...deps, locale: 'de-DE', timeZone: 'Asia/Tokyo' });
    expect(store.workbook('tabA')).toBe(after);
    // formulas.md, the file's meaning: a conversion's new meaning, or its undo, works every value out afresh.
    store.update({ ...deps, locale: 'de-DE', timeZone: 'Asia/Tokyo', meaning: 'openformula' });
    const converted = store.workbook('tabA');
    expect(converted).not.toBe(after);
    store.update({ ...deps, locale: 'de-DE', timeZone: 'Asia/Tokyo', meaning: 'openformula' });
    expect(store.workbook('tabA')).toBe(converted);
  });

  // formulas.md "Functions", settings.md "Calculation": volatile formulas tick while anyone reads the store, a Plan
  // Sheet every minute, a spreadsheet as its Recalculation says.
  it('ticks volatile formulas as the document’s Recalculation says, only while read', async () => {
    // Each store's engine, counting the ticks it is sent.
    const ticks = { plan: 0, book: 0 };
    const counting = (which: keyof typeof ticks) => (): EngineLink => {
      const link = inPlaceLink();
      return {
        ...link,
        send: (m) => {
          if (m.msg.t === 'tick') ticks[which]++;
          link.send(m);
        },
      };
    };
    const plan = make(false, counting('plan')).store;
    await plan.loadTab('tabA');
    const book = make(true, counting('book')).store;
    await book.loadTab('tabA');
    plan.workbook('tabA');
    book.workbook('tabA');
    // Their first values are in: readers heard of them.
    await Promise.resolve();
    vi.useFakeTimers();
    try {
      const stopPlan = plan.subscribe(() => undefined);
      const listener = vi.fn();
      const stopBook = book.subscribe(listener);
      vi.advanceTimersByTime(60_000);
      expect(ticks).toEqual({ plan: 1, book: 0 });
      stopPlan();
      book.update({
        scope: { documentId: 'book', ownerId: 'o', shareCode: null, tabId: null },
        oneWorkbook: true,
        recalc: 'hour',
        self: () => by,
        locale: 'en-GB',
        pushUndo: vi.fn(),
        toast: vi.fn(),
        engine: counting('book'),
      });
      vi.advanceTimersByTime(3_600_000);
      expect(ticks.book).toBe(1);
      // No formula here is volatile: the tick moves nothing, so readers hear nothing.
      await Promise.resolve();
      expect(listener).not.toHaveBeenCalled();
      stopBook();
      vi.advanceTimersByTime(3_600_000);
      expect(ticks).toEqual({ plan: 1, book: 1 });
    } finally {
      vi.useRealTimers();
    }
  });

  it('keeps a Plan Sheet tab’s sheets to their tab', async () => {
    const { store, fetchSheets } = make(false);
    await store.loadTab('tabB');
    expect(fetchSheets).toHaveBeenCalledWith(expect.anything(), { tabId: 'tabB' });
    expect(store.titlesOn('tabB')).toEqual(['Costs']);
  });
});

// docs/specs/029-sheets/data-tools.md "Protected ranges" (D353): the store refuses at once what a protection would
// refuse in the room, and holds a change under a warning one until the person goes on, once a visit.
describe('protections in the store', () => {
  const guarded = (can: Protection['can']): SheetJson => {
    const sheet = initial();
    const range = {
      r1: sheet.layout.rows[0]!,
      c1: sheet.layout.cols[0]!,
      r2: sheet.layout.rows[1]!,
      c2: sheet.layout.cols[0]!,
    };
    return { ...sheet, layout: { ...sheet.layout, protections: [{ id: 'prot01', range, can }] } };
  };
  const setAt = (srv: ReturnType<typeof server>, r: number, n: number): SheetWrite => ({
    kind: 'cells',
    cells: [{ r: srv.sheet.layout.rows[r]!, c: srv.sheet.layout.cols[0]!, i: { n } }],
  });

  it('refuses a change a protection does not admit, saying why, and leaves the room to decide without a caller', async () => {
    const srv = server(guarded('editors'));
    const toasts: string[] = [];
    const s = store(srv.api, { toast: (m) => toasts.push(m) });
    await s.loadTab('t1');
    s.setProtection({ owner: false, editor: false }, null);
    expect(s.write('sheet0001', setAt(srv, 0, 1))).toBe('protected');
    expect(toasts).toEqual(['This range is protected: only Editors can change it.']);
    expect(s.write('sheet0001', setAt(srv, 3, 1))).toBeNull();
    s.setProtection({ owner: false, editor: true }, null);
    expect(s.write('sheet0001', setAt(srv, 0, 1))).toBeNull();
    s.setProtection(null, null);
    expect(s.write('sheet0001', setAt(srv, 1, 1))).toBeNull();
  });

  it('asks before a change under a warning one, writes it on OK, and asks no more for that range', async () => {
    const srv = server(guarded('warn'));
    const s = store(srv.api);
    await s.loadTab('t1');
    const asked: (() => void)[] = [];
    s.setProtection({ owner: false, editor: false }, (protections, proceed) => {
      expect(protections.map((p) => p.id)).toEqual(['prot01']);
      asked.push(proceed);
    });
    expect(s.write('sheet0001', setAt(srv, 0, 7))).toBe('protection_warning');
    expect(s.workbook('t1').value('sheet0001', 0, 0)).toBeNull();
    asked[0]!();
    expect(s.workbook('t1').value('sheet0001', 0, 0)).toBe(7);
    expect(s.write('sheet0001', setAt(srv, 1, 8))).toBeNull();
    expect(asked).toHaveLength(1);
    // Without a host, nothing asks.
    const other = store(server(guarded('warn')).api);
    await other.loadTab('t1');
    other.setProtection({ owner: false, editor: false }, null);
    expect(other.write('sheet0001', setAt(srv, 0, 1))).toBeNull();
  });

  it('never asks or refuses an undo, a redo or a quiet write: the room decides those', async () => {
    const srv = server(guarded('owner'));
    const s = store(srv.api);
    await s.loadTab('t1');
    s.setProtection({ owner: false, editor: true }, null);
    expect(s.write('sheet0001', setAt(srv, 0, 1), { unchecked: true })).toBeNull();
    expect(s.write('sheet0001', setAt(srv, 0, 2), { undoable: false })).toBeNull();
  });
});

// sheet-store.md "Leaving the page" (D579): unsent writes kept in this browser and sent again on the next open; the
// save status they give.
describe('the sheet store leaving the page', () => {
  function memoryCopies() {
    let held: LiveTabCopy | null = null;
    const store: LiveTabCopyStore = {
      read: async () => held,
      write: async (copy) => {
        held = copy;
      },
      remove: async () => {
        held = null;
      },
    };
    return { store, held: () => held };
  }
  const kept = (copy: LiveTabCopy | null) =>
    copy ? (JSON.parse(new TextDecoder().decode(copy.update)) as Record<string, unknown[]>) : null;

  it('keeps an unsent write, says Saving, and Saved with the copy gone once it lands', async () => {
    const srv = server(initial());
    const copies = memoryCopies();
    const s = store(srv.api, { writeCopies: copies.store });
    await s.loadTab('t1');
    const { rows, cols } = srv.sheet.layout;
    srv.hold(true);
    s.write('sheet0001', { kind: 'cells', cells: [{ r: rows[0]!, c: cols[0]!, i: { n: 7 } }] });
    await flush();
    expect(s.saveStatus()).toBe('saving');
    expect(s.unsent()).toBe(1);
    expect(kept(copies.held())?.sheet0001).toHaveLength(1);
    srv.release();
    await s.settle();
    await flush();
    expect(s.saveStatus()).toBe('saved');
    expect(copies.held()).toBeNull();
  });

  it('sends what the last page kept when the sheet opens again, ahead of new writes', async () => {
    const srv = server(initial());
    const copies = memoryCopies();
    const { rows, cols } = srv.sheet.layout;
    const write: SheetWrite = {
      kind: 'cells',
      cells: [{ r: rows[1]!, c: cols[1]!, i: { s: 'Kept' } }],
    };
    await copies.store.write({
      documentId: 'd1',
      tabId: 'sheets',
      update: new TextEncoder().encode(JSON.stringify({ sheet0001: [{ wid: 'wold', write }] })),
      savedAt: 1,
    });
    const info = vi.spyOn(console, 'info').mockImplementation(() => {});
    const s = store(srv.api, { writeCopies: copies.store });
    await flush();
    await s.loadTab('t1');
    await s.settle();
    await flush();
    expect(srv.api.writeSheet).toHaveBeenCalledWith(
      expect.anything(),
      'sheet0001',
      expect.objectContaining({ wid: 'wold', write }),
      expect.anything(),
    );
    expect(s.workbook('t1').value('sheet0001', 1, 1)).toBe('Kept');
    expect(info).toHaveBeenCalledWith('[sheets] sheets.writes.resent', {
      sheet: 'sheet0001',
      writes: 1,
    });
    expect(copies.held()).toBeNull();
    info.mockRestore();
  });

  it('drops what was kept for a sheet the workbook no longer holds', async () => {
    const srv = server(initial());
    const copies = memoryCopies();
    const write: SheetWrite = { kind: 'cells', cells: [{ r: 'r', c: 'c', i: { n: 1 } }] };
    await copies.store.write({
      documentId: 'd1',
      tabId: 'sheets',
      update: new TextEncoder().encode(JSON.stringify({ gone0001: [{ wid: 'w1', write }] })),
      savedAt: 1,
    });
    const info = vi.spyOn(console, 'info').mockImplementation(() => {});
    const s = new SheetStore({
      scope: { documentId: 'd1', ownerId: 'o', shareCode: null, tabId: null },
      oneWorkbook: true,
      self: () => by,
      locale: 'en-GB',
      pushUndo: () => {},
      toast: () => {},
      api: srv.api,
      writeCopies: copies.store,
    });
    await flush();
    await s.loadTab('t1');
    await flush();
    expect(info).toHaveBeenCalledWith('[sheets] sheets.writes.dropped', {
      sheet: 'gone0001',
      writes: 1,
      reason: 'sheet_gone',
    });
    expect(copies.held()).toBeNull();
    info.mockRestore();
  });

  it('says Offline while a write waits on no connection, Failed while it waits on the server', async () => {
    const srv = server(initial());
    let go: () => void = () => {};
    const s = store(srv.api, {
      writeCopies: memoryCopies().store,
      wait: () => new Promise<void>((r) => (go = r)),
    });
    await s.loadTab('t1');
    const { rows, cols } = srv.sheet.layout;
    srv.api.writeSheet
      .mockRejectedValueOnce(new ApiError('sheet write', 0, null))
      .mockRejectedValueOnce(new ApiError('sheet write', 503, null));
    s.write('sheet0001', { kind: 'cells', cells: [{ r: rows[0]!, c: cols[0]!, i: { n: 1 } }] });
    await flush();
    await flush();
    expect(s.saveStatus()).toBe('offline');
    go();
    await flush();
    await flush();
    expect(s.saveStatus()).toBe('failed');
    go();
    await s.settle();
    expect(s.saveStatus()).toBe('saved');
  });
});
