// @vitest-environment jsdom
import { act, renderHook } from '@testing-library/react';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { RM_REJECTION_COPY } from '@livedoc/remarkable';
import { rmdoc } from '@livedoc/remarkable/testing';
import { track } from '@/lib/telemetry';
import {
  REMARKABLE_UNEXPECTED,
  useRemarkableImport,
  type ImportNotebooks,
} from './useRemarkableImport';
// Loaded now, at collection: the hook imports it lazily.
import '@/lib/remarkable/notebook-files';

vi.mock('@/lib/telemetry', () => ({ track: vi.fn() }));
vi.spyOn(console, 'info').mockImplementation(() => {});

// docs/specs/020-import-export/remarkable-import.md "Where it lives": one notebook or several, several listed first,
// each notebook its own document, then the shared report; `track('Tab', 'Imported', 'Remarkable')` once per notebook
// imported ("Telemetry").

const notebook = (name: string, id: string, fileName = `${name}.rmdoc`) =>
  new File(
    [
      rmdoc({
        id,
        metadata: { visibleName: name, type: 'DocumentType', lastModified: '1764403600000' },
        pages: [{ id: 'p1' }, { id: 'p2' }],
      }),
    ],
    fileName,
  );
const junk = (name: string) => new File(['hello'], name);

const landedAll: ImportNotebooks = async (notebooks) => ({
  status: 'done',
  documents: notebooks.map((n, i) => ({ id: `d${i}`, name: n.name })),
});

function setup(importNotebooks: ImportNotebooks = landedAll) {
  const onDone = vi.fn();
  const spy = vi.fn<ImportNotebooks>(importNotebooks);
  const hook = renderHook(() => useRemarkableImport({ importNotebooks: spy, onDone }));
  return { hook, onDone, spy };
}

afterEach(() => vi.mocked(track).mockClear());

describe('useRemarkableImport', () => {
  it('imports a single notebook at once, and counts it', async () => {
    const { hook, onDone, spy } = setup();
    await act(() => hook.result.current.open([notebook('Ideas', 'a')]));
    expect(spy.mock.calls[0]![0].map((n) => n.name)).toEqual(['Ideas']);
    expect(onDone).toHaveBeenCalledWith({
      status: 'done',
      documents: [{ id: 'd0', name: 'Ideas' }],
    });
    expect(track).toHaveBeenCalledTimes(1);
    expect(track).toHaveBeenCalledWith('Tab', 'Imported', 'Remarkable');
    expect(hook.result.current.state).toEqual({ step: 'pick' });
  });

  it('lists several notebooks first, each with its date and pages, all ticked', async () => {
    const { hook, spy } = setup();
    const blank = new File([rmdoc({ id: 'c', metadata: { visibleName: 'Blank' } })], 'c.rmdoc');
    await act(() =>
      hook.result.current.open([notebook('Ideas', 'a'), notebook('Plans', 'b'), blank]),
    );
    expect(spy).not.toHaveBeenCalled();
    const state = hook.result.current.state;
    if (state.step !== 'list') throw new Error(state.step);
    expect(state.rows).toEqual([
      { key: '0', name: 'Ideas', detail: 'Edited 29 Nov 2025 · 2 pages' },
      { key: '1', name: 'Plans', detail: 'Edited 29 Nov 2025 · 2 pages' },
      { key: '2', name: 'Blank', detail: '1 page' },
    ]);
    expect([...state.checked]).toEqual(['0', '1', '2']);
  });

  it('imports only the ticked notebooks, and lists the refused files in the report first', async () => {
    const { hook, onDone, spy } = setup();
    await act(() =>
      hook.result.current.open([notebook('Ideas', 'a'), junk('notes.txt'), notebook('Plans', 'b')]),
    );
    const listed = hook.result.current.state;
    if (listed.step !== 'list') throw new Error(listed.step);
    expect(listed.failures).toEqual([
      { title: 'notes.txt', message: RM_REJECTION_COPY['zip-damaged'] },
    ]);
    act(() => hook.result.current.toggle('0'));
    await act(() => hook.result.current.importChecked());
    expect(spy.mock.calls[0]![0].map((n) => n.name)).toEqual(['Plans']);
    expect(onDone).toHaveBeenCalledWith({
      status: 'done',
      documents: [{ id: 'd0', name: 'Plans' }],
      failures: [{ title: 'notes.txt', message: RM_REJECTION_COPY['zip-damaged'] }],
    });
    expect(track).toHaveBeenCalledTimes(1);
  });

  it('ticks all, or none, from Select all', async () => {
    const { hook } = setup();
    await act(() => hook.result.current.open([notebook('Ideas', 'a'), notebook('Plans', 'b')]));
    act(() => hook.result.current.toggleAll());
    const none = hook.result.current.state;
    expect(none.step === 'list' && none.checked.size).toBe(0);
    act(() => hook.result.current.toggleAll());
    const all = hook.result.current.state;
    expect(all.step === 'list' && all.checked.size).toBe(2);
  });

  it('goes back to the pick from the list', async () => {
    const { hook } = setup();
    await act(() => hook.result.current.open([notebook('Ideas', 'a'), notebook('Plans', 'b')]));
    act(() => hook.result.current.reset());
    expect(hook.result.current.state).toEqual({ step: 'pick' });
  });

  it("says the first file's rejection when nothing picked is a notebook", async () => {
    const { hook, spy } = setup();
    await act(() => hook.result.current.open([junk('a.txt'), junk('b.txt')]));
    expect(spy).not.toHaveBeenCalled();
    expect(hook.result.current.state).toEqual({
      step: 'pick',
      error: RM_REJECTION_COPY['zip-damaged'],
    });
  });

  it('does nothing for an empty pick', async () => {
    const { hook } = setup();
    await act(() => hook.result.current.open([]));
    expect(hook.result.current.state).toEqual({ step: 'pick' });
  });

  it("returns to the pick with the commit's error when no document lands", async () => {
    const { hook, onDone } = setup(async () => ({ status: 'error', error: 'Too big.' }));
    await act(() => hook.result.current.open([notebook('Ideas', 'a')]));
    expect(onDone).not.toHaveBeenCalled();
    expect(track).not.toHaveBeenCalled();
    expect(hook.result.current.state).toEqual({ step: 'pick', error: 'Too big.' });
  });

  it('returns to the pick quietly when the commit is cancelled', async () => {
    const { hook } = setup(async () => ({ status: 'cancelled' }));
    await act(() => hook.result.current.open([notebook('Ideas', 'a')]));
    expect(hook.result.current.state).toEqual({ step: 'pick' });
  });

  it('shows progress while the commit runs, then hands the panel back on anything unexpected', async () => {
    const warn = vi.spyOn(console, 'warn').mockImplementation(() => {});
    let fail: (error: Error) => void = () => {};
    const { hook } = setup(
      (_notebooks, onProgress) =>
        new Promise((_, reject) => {
          onProgress?.({ done: 1, total: 3, board: 1, boards: 1 });
          fail = reject;
        }),
    );
    let opened: Promise<void> = Promise.resolve();
    await act(async () => {
      opened = hook.result.current.open([notebook('Ideas', 'a')]);
    });
    expect(hook.result.current.state).toEqual({
      step: 'importing',
      board: 1,
      boards: 1,
      images: { done: 1, total: 3 },
    });
    await act(async () => {
      fail(new Error('boom'));
      await opened;
    });
    expect(hook.result.current.state).toEqual({ step: 'pick', error: REMARKABLE_UNEXPECTED });
    expect(warn).toHaveBeenCalledWith('[remarkable-import] failed', { error: 'Error: boom' });
  });
});
