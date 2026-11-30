// docs/specs/029-sheets/files-and-print.md "Import" (D591, D592): a file's sheets after the open one, or in place of
// every sheet, as the sheet bar's own changes in order; one undo step; a refusal takes back what was made.
import { describe, expect, it, vi } from 'vitest';
import type { SheetFromFile } from '@livedoc/sheets/files';
import type { SheetBarBackend, SheetBarEntry } from './sheet-bar-backend';
import { importSheets, type SheetImportDeps } from './sheet-bar-import';

type Tab = { id: string; name: string };

const seed = (id: string, title: string): SheetFromFile => ({
  id,
  title,
  layout: { rows: ['r'], cols: ['c'] },
  cells: [],
});

// A backend over a tab list it changes as the api would, recording each call.
function setup(start: Tab[], open: string, refuse?: (call: string) => boolean) {
  let tabs = [...start];
  const calls: string[] = [];
  const at = (after: string | null) =>
    after === null ? 0 : tabs.findIndex((t) => t.id === after) + 1;
  const backend: SheetBarBackend = {
    put: vi.fn(async (e: SheetBarEntry) => {
      const call = `put ${e.name}${e.restore ? ' (back)' : ''} after ${e.after ?? '-'}`;
      if (refuse?.(call)) throw Object.assign(new Error('no'), { code: 'sheets_full' });
      calls.push(call);
      tabs.splice(at(e.after), 0, { id: e.tabId, name: e.name });
    }),
    take: vi.fn(async (e: Pick<SheetBarEntry, 'tabId' | 'sheetId'>) => {
      calls.push(`take ${tabs.find((t) => t.id === e.tabId)?.name}`);
      tabs = tabs.filter((t) => t.id !== e.tabId);
    }),
    move: vi.fn(async () => {}),
    rename: vi.fn(async (e: Pick<SheetBarEntry, 'tabId' | 'sheetId' | 'name'>) => {
      calls.push(`rename ${e.name}`);
      tabs = tabs.map((t) => (t.id === e.tabId ? { ...t, name: e.name } : t));
    }),
  };
  let n = 0;
  const opened: string[] = [];
  const refused = vi.fn();
  const deps: SheetImportDeps = {
    // The room's tab list, caught up at once; the changes still place sheets by their own reckoning.
    tabs: () => tabs,
    openTabId: () => open,
    sheetOf: (tabId) => ({ id: `s-${tabId}` }),
    fetchSheet: async () => {},
    backend: () => backend,
    newIds: () => ({ tabId: `new${++n}`, sheetId: `unused${n}` }),
    open: (id) => opened.push(id),
    refused,
  };
  return { deps, calls, names: () => tabs.map((t) => t.name), opened, refused };
}

const START: Tab[] = [
  { id: 't1', name: 'Data' },
  { id: 't2', name: 'Totals' },
  { id: 't3', name: 'Notes' },
];
const flush = () => new Promise((r) => setTimeout(r, 0));

describe('importSheets', () => {
  it('adds the file’s sheets after the open one in order, keeping their ids, one step (D591)', async () => {
    const s = setup(START, 't2');
    const progress: number[] = [];
    const done = await importSheets(s.deps, [seed('a', 'Q1'), seed('b', 'Q2')], false, (p) =>
      progress.push(p),
    );
    expect(s.names()).toEqual(['Data', 'Totals', 'Q1', 'Q2', 'Notes']);
    expect(done.placed).toEqual([
      { tabId: 'new1', sheetId: 'a' },
      { tabId: 'new2', sheetId: 'b' },
    ]);
    expect(progress).toEqual([1 / 3, 2 / 3, 1]);
    expect(s.opened).toEqual(['new1']);
    await done.step.undo();
    await flush();
    expect(s.names()).toEqual(['Data', 'Totals', 'Notes']);
    await done.step.redo();
    await flush();
    expect(s.names()).toEqual(['Data', 'Totals', 'Q1', 'Q2', 'Notes']);
    expect(s.calls.slice(-2)).toEqual(['put Q1 (back) after t2', 'put Q2 (back) after new1']);
    // The first opened, the one open before back on Undo, and the first again on Redo.
    expect(s.opened).toEqual(['new1', 't2', 'new1']);
  });

  it('replaces every sheet, the open one last, named aside when a file sheet takes its name (D592)', async () => {
    const s = setup(START, 't2');
    const done = await importSheets(s.deps, [seed('a', 'Totals'), seed('b', 'Q2')], true);
    expect(s.calls).toEqual([
      'take Data',
      'take Notes',
      'rename Totals 2',
      'put Totals after t2',
      'put Q2 after new1',
      'take Totals 2',
    ]);
    expect(s.names()).toEqual(['Totals', 'Q2']);
    await done.step.undo();
    await flush();
    expect(s.names()).toEqual(['Data', 'Totals', 'Notes']);
    await done.step.redo();
    await flush();
    expect(s.names()).toEqual(['Totals', 'Q2']);
  });

  it('takes back what it made when a change is refused, and throws the refusal', async () => {
    const s = setup(START, 't1', (call) => call.startsWith('put Q2'));
    await expect(
      importSheets(s.deps, [seed('a', 'Q1'), seed('b', 'Q2')], true),
    ).rejects.toMatchObject({ code: 'sheets_full' });
    expect(s.names()).toEqual(['Data', 'Totals', 'Notes']);
  });

  it('says an undo the api refuses, never a step of its own', async () => {
    let refuseNow = false;
    const s = setup(START, 't1', (call) => refuseNow && call.includes('(back)'));
    const done = await importSheets(s.deps, [seed('a', 'Q1')], true);
    refuseNow = true;
    await done.step.undo();
    await flush();
    expect(s.refused).toHaveBeenCalledWith('ReplaceSpreadsheet', expect.anything());
  });
});
