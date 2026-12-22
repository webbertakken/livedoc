// @vitest-environment jsdom
// docs/specs/035-pdf-documents/document-tools.md "Headers and footers", "The dialog": an Editor's in Editing; the sets
// standing are the file's with the live changes over them, drawn by the engine; Add opens empty fields, Update and
// Remove ask which where there are several, each one undo step, said politely and counted; the dialog's set drawn a
// pause after each change, Cancel leaving the document as it was. Another program's, looked for in Editing, are one
// more to update, replaced by the set made, or to remove ("Another program's headers and footers").
import { act, renderHook, waitFor } from '@testing-library/react';
import { afterEach, describe, expect, it, vi } from 'vitest';
import {
  HEADER_FOOTER_OTHERS,
  HeaderFooter,
  PDF_HEADER_SETS_MAX,
  PageName,
  PdfChange,
  PdfLiveChanges,
  type HeaderFooterSet,
} from '@livedoc/pdf-documents';
import {
  INSERT_HEADER_FOOTER_ADD,
  INSERT_HEADER_FOOTER_REMOVE,
  INSERT_HEADER_FOOTER_UPDATE,
  INSERT_PAGE_NUMBERS,
} from './pdf-menus';
import { PDF_HEADER_PREVIEW_MS, PdfHeaderFooterCopy } from './pdf-header-footer';
import { pdfUndo } from './pdf-undo';
import { addShrinking } from './pdf-scale-pages';
import { usePdfHeaderFooters, withEveryPage } from './usePdfHeaderFooters';

const { debugLog, track } = vi.hoisted(() => ({ debugLog: vi.fn(), track: vi.fn() }));
vi.mock('@/lib/debug-log', () => ({ debugLog }));
vi.mock('@/lib/telemetry', () => ({ track }));
vi.mock('./pdf-scale-pages', () => ({ addShrinking: vi.fn() }));

afterEach(() => {
  vi.clearAllMocks();
  vi.useRealTimers();
});

const set = (over: Partial<HeaderFooterSet> = {}): HeaderFooterSet => ({
  ...HeaderFooter.defaults('Arimo'),
  boxes: { footerCentre: 'Page <<page>>' },
  date: '2026-12-20',
  name: 'Report',
  title: '',
  added: 1,
  ...over,
});

function readyOf(file: ReadonlyMap<string, HeaderFooterSet> = new Map(), otherPages = 0) {
  const doc = PdfLiveChanges.load();
  const engine = {
    headerFooters: vi.fn(async () => ({ sets: file, unreadable: 0 })),
    artifactsFound: vi.fn(async () => ({ headers: otherPages, watermarks: 0, backgrounds: 0 })),
    showHeaderFooters: vi.fn(async () => {}),
  };
  const ready = {
    binding: { doc },
    undo: pdfUndo(doc),
    storedFile: 'blob-1',
    pages: [3, 5].map((n) => ({
      name: PageName.ofObject(n),
      rotation: 0,
      width: 595,
      height: 842,
      label: null,
    })),
    engine,
  } as never;
  return { doc, engine, ready };
}

const opened = (ready: never, editing = true) =>
  renderHook(() => usePdfHeaderFooters({ ready, editing, documentName: 'Report' }));

describe('the sets standing', () => {
  it('are the file’s, read once, with the live changes over them, drawn by the engine', async () => {
    const { doc, engine, ready } = readyOf(new Map([['f1', set()]]));
    const { result } = opened(ready);
    await waitFor(() => expect(result.current.sets.map(({ id }) => id)).toEqual(['f1']));
    act(() => {
      PdfChange.apply(doc, PdfChange.headerFooter('f1', set({ size: 12 })));
    });
    await waitFor(() =>
      expect(engine.showHeaderFooters).toHaveBeenLastCalledWith(
        [{ id: 'f1', set: set({ size: 12 }) }],
        ['f1'],
      ),
    );
    expect(engine.headerFooters).toHaveBeenCalledTimes(1);
    await waitFor(() => expect(result.current.drawn).toBeGreaterThan(0));
  });

  it('tells the engine nothing while nothing is added', async () => {
    const { engine, ready } = readyOf();
    opened(ready);
    await waitFor(() => expect(engine.headerFooters).toHaveBeenCalled());
    expect(engine.showHeaderFooters).not.toHaveBeenCalled();
  });
});

describe('Add', () => {
  it('is an Editor’s in Editing, with Update and Remove only where a set stands', async () => {
    const { ready } = readyOf();
    expect(Object.keys(opened(ready, false).result.current.actions)).toEqual([]);
    const { result } = opened(ready);
    expect(Object.keys(result.current.actions)).toEqual([
      INSERT_HEADER_FOOTER_ADD,
      INSERT_PAGE_NUMBERS,
    ]);
  });

  it('opens on the footer\u2019s centre holding the page number, from Page numbers', () => {
    const { ready } = readyOf();
    const { result } = opened(ready);
    act(() => result.current.actions[INSERT_PAGE_NUMBERS]!.run());
    expect(result.current.view).toMatchObject({ phase: 'editing', id: null, numbered: true });
    const view = result.current.view;
    if (view.phase !== 'editing') throw new Error('not editing');
    expect(view.form.boxes.footerCentre).toBe('<<page>>');
  });

  it('opens empty fields, draws them a pause after each change, and writes the set as one step', async () => {
    const { doc, engine, ready } = readyOf();
    const { result } = opened(ready);
    act(() => result.current.actions[INSERT_HEADER_FOOTER_ADD]!.run());
    const view = result.current.view;
    if (view.phase !== 'editing') throw new Error('not editing');
    expect(view.id).toBeNull();
    act(() =>
      result.current.change({ ...view.form, boxes: { ...view.form.boxes, headerLeft: 'Draft' } }),
    );
    await waitFor(() => expect(result.current.draft?.boxes).toEqual({ headerLeft: 'Draft' }), {
      timeout: PDF_HEADER_PREVIEW_MS * 4,
    });
    await waitFor(() => expect(engine.showHeaderFooters).toHaveBeenCalled());
    act(() => result.current.write());
    const written = [...PdfLiveChanges.headerFooters(doc).values()];
    expect(written).toHaveLength(1);
    expect(written[0]).toMatchObject({ boxes: { headerLeft: 'Draft' }, name: 'Report' });
    expect(result.current.view.phase).toBe('closed');
    expect(result.current.said).toBe(PdfHeaderFooterCopy.added);
    expect(track).toHaveBeenCalledWith('Pdf', 'Added', 'HeaderFooter');
    expect(debugLog).toHaveBeenCalledWith('[pdf] header-footer op=added sets=1');
    act(() => {
      (ready as { undo: { undo: () => void } }).undo.undo();
    });
    expect(PdfLiveChanges.headerFooters(doc).size).toBe(0);
  });

  it('says a problem with the fields and writes nothing', () => {
    const { doc, ready } = readyOf();
    const { result } = opened(ready);
    act(() => result.current.actions[INSERT_HEADER_FOOTER_ADD]!.run());
    const view = result.current.view;
    if (view.phase !== 'editing') throw new Error('not editing');
    act(() =>
      result.current.change({
        ...view.form,
        boxes: { ...view.form.boxes, footerLeft: 'x' },
        size: '0',
      }),
    );
    act(() => result.current.write());
    expect(result.current.view).toMatchObject({ problem: PdfHeaderFooterCopy.notASize });
    expect(PdfLiveChanges.headerFooters(doc).size).toBe(0);
  });

  it('is refused past the most sets, said', async () => {
    const file = new Map(
      Array.from({ length: PDF_HEADER_SETS_MAX }, (_, at) => [`f${at}`, set({ added: at })]),
    );
    const { ready } = readyOf(file);
    const { result } = opened(ready);
    await waitFor(() => expect(result.current.sets).toHaveLength(PDF_HEADER_SETS_MAX));
    act(() => result.current.actions[INSERT_HEADER_FOOTER_ADD]!.run());
    expect(result.current.view.phase).toBe('closed');
    expect(result.current.said).toBe(PdfHeaderFooterCopy.tooMany);
  });

  it('closes on Cancel, drawing the pages as they were', async () => {
    const { engine, ready } = readyOf(new Map([['f1', set()]]));
    const { result } = opened(ready);
    await waitFor(() => expect(result.current.sets).toHaveLength(1));
    act(() => result.current.actions[INSERT_HEADER_FOOTER_UPDATE]!.run());
    await waitFor(() =>
      expect(engine.showHeaderFooters).toHaveBeenCalledWith([{ id: 'f1', set: set() }], ['f1']),
    );
    act(() => result.current.close());
    await waitFor(() => expect(engine.showHeaderFooters).toHaveBeenLastCalledWith([], []));
  });
});

describe('Update and Remove', () => {
  it('open the only set at once, and take it out as one step', async () => {
    const { doc, ready } = readyOf(new Map([['f1', set()]]));
    const { result } = opened(ready);
    await waitFor(() => expect(result.current.sets).toHaveLength(1));
    act(() => result.current.actions[INSERT_HEADER_FOOTER_UPDATE]!.run());
    expect(result.current.view).toMatchObject({ phase: 'editing', id: 'f1' });
    act(() => result.current.close());
    act(() => result.current.actions[INSERT_HEADER_FOOTER_REMOVE]!.run());
    expect([...PdfLiveChanges.headerFooters(doc)]).toEqual([['f1', { removed: true }]]);
    expect(result.current.said).toBe(PdfHeaderFooterCopy.removed(1));
    expect(track).toHaveBeenCalledWith('Pdf', 'Removed', 'HeaderFooter');
  });

  it('ask which where there are several, Remove offering all', async () => {
    const { doc, ready } = readyOf(new Map([['f1', set()]]));
    const { result } = opened(ready);
    await waitFor(() => expect(result.current.sets).toHaveLength(1));
    act(() => {
      PdfChange.apply(doc, PdfChange.headerFooter('n1', set({ added: 2 })));
    });
    await waitFor(() => expect(result.current.sets).toHaveLength(2));
    act(() => result.current.actions[INSERT_HEADER_FOOTER_UPDATE]!.run());
    expect(result.current.view).toEqual({ phase: 'choosing', op: 'update' });
    act(() => result.current.choose('n1'));
    expect(result.current.view).toMatchObject({ phase: 'editing', id: 'n1' });
    act(() => result.current.close());
    act(() => result.current.actions[INSERT_HEADER_FOOTER_REMOVE]!.run());
    act(() => result.current.choose(null));
    // The file's set held removed by its id; the one added here taken away whole.
    expect([...PdfLiveChanges.headerFooters(doc)]).toEqual([['f1', { removed: true }]]);
    expect(result.current.said).toBe(PdfHeaderFooterCopy.removed(2));
  });
});

describe("another program's headers and footers", () => {
  it('are looked for once a file, only in Editing', async () => {
    const { engine, ready } = readyOf(new Map(), 2);
    opened(ready, false);
    await waitFor(() => expect(engine.headerFooters).toHaveBeenCalled());
    expect(engine.artifactsFound).not.toHaveBeenCalled();
    const { result, rerender } = opened(ready);
    await waitFor(() => expect(result.current.others).toBe(true));
    rerender();
    expect(engine.artifactsFound).toHaveBeenCalledTimes(1);
    expect(Object.keys(result.current.actions)).toContain(INSERT_HEADER_FOOTER_REMOVE);
  });

  it('are taken out by Remove as one step, drawn without at once', async () => {
    const { doc, engine, ready } = readyOf(new Map(), 2);
    const { result } = opened(ready);
    await waitFor(() => expect(result.current.others).toBe(true));
    act(() => result.current.actions[INSERT_HEADER_FOOTER_REMOVE]!.run());
    expect([...PdfLiveChanges.headerFooters(doc)]).toEqual([
      [HEADER_FOOTER_OTHERS, { removed: true }],
    ]);
    expect(result.current.others).toBe(false);
    await waitFor(() =>
      expect(engine.showHeaderFooters).toHaveBeenLastCalledWith([], [HEADER_FOOTER_OTHERS]),
    );
    expect(Object.keys(result.current.actions)).not.toContain(INSERT_HEADER_FOOTER_REMOVE);
  });

  it('are replaced by the set Update makes, one step, drawn without while the dialog is open', async () => {
    const { doc, engine, ready } = readyOf(new Map([['f1', set()]]), 1);
    const { result } = opened(ready);
    await waitFor(() => expect(result.current.others).toBe(true));
    await waitFor(() => expect(result.current.sets).toHaveLength(1));
    act(() => result.current.actions[INSERT_HEADER_FOOTER_UPDATE]!.run());
    expect(result.current.view).toEqual({ phase: 'choosing', op: 'update' });
    act(() => result.current.choose(HEADER_FOOTER_OTHERS));
    const view = result.current.view;
    if (view.phase !== 'editing') throw new Error('not editing');
    expect(view).toMatchObject({ id: null, replacing: true });
    await waitFor(() =>
      expect(engine.showHeaderFooters).toHaveBeenLastCalledWith([], [HEADER_FOOTER_OTHERS]),
    );
    act(() =>
      result.current.change({ ...view.form, boxes: { ...view.form.boxes, headerLeft: 'Draft' } }),
    );
    act(() => result.current.write());
    const entries = [...PdfLiveChanges.headerFooters(doc)];
    expect(entries).toHaveLength(2);
    expect(entries).toContainEqual([HEADER_FOOTER_OTHERS, { removed: true }]);
    expect(result.current.said).toBe(PdfHeaderFooterCopy.replaced);
    act(() => {
      (ready as { undo: { undo: () => void } }).undo.undo();
    });
    expect(PdfLiveChanges.headerFooters(doc).size).toBe(0);
  });

  it('are taken out with the sets by Remove all', async () => {
    const { doc, ready } = readyOf(new Map([['f1', set()]]), 1);
    const { result } = opened(ready);
    await waitFor(() => expect(result.current.others).toBe(true));
    await waitFor(() => expect(result.current.sets).toHaveLength(1));
    act(() => result.current.actions[INSERT_HEADER_FOOTER_REMOVE]!.run());
    act(() => result.current.choose(null));
    expect([...PdfLiveChanges.headerFooters(doc)]).toEqual([
      ['f1', { removed: true }],
      [HEADER_FOOTER_OTHERS, { removed: true }],
    ]);
    expect(result.current.said).toBe(PdfHeaderFooterCopy.removed(2));
  });

  it('open the fields at once where they are all there is', async () => {
    const { ready } = readyOf(new Map(), 1);
    const { result } = opened(ready);
    await waitFor(() => expect(result.current.others).toBe(true));
    act(() => result.current.actions[INSERT_HEADER_FOOTER_UPDATE]!.run());
    expect(result.current.view).toMatchObject({ phase: 'editing', replacing: true });
  });
});

describe('every page drawn again', () => {
  it('adds the sets’ count to each page’s', () => {
    expect([...withEveryPage(new Map([[1, 2]]), 2, 3)]).toEqual([
      [1, 5],
      [0, 3],
    ]);
    const none = new Map([[0, 1]]);
    expect(withEveryPage(none, 2, 0)).toBe(none);
  });
});

// "Shrinking the page to make room": Add ticked so writes the set over the pages in the stored file, never as a live
// change; what stops it is said in the dialog, which stays open.
describe('Add, shrinking the pages', () => {
  const adding = (scaling: never) => {
    const { doc, ready } = readyOf();
    const hook = renderHook(() =>
      usePdfHeaderFooters({ ready, editing: true, documentName: 'Report', scaling }),
    );
    act(() => hook.result.current.add(true));
    const { view } = hook.result.current;
    if (view.phase !== 'editing') throw new Error('not opened');
    act(() => hook.result.current.change({ ...view.form, shrink: true }));
    return { ...hook, doc };
  };

  it('writes the set over the pages shrunk, and says it was added', async () => {
    vi.mocked(addShrinking).mockResolvedValueOnce('written');
    const { result, doc } = adding({ tabId: 't1' } as never);
    await act(async () => result.current.write());
    const [, pages, made] = vi.mocked(addShrinking).mock.lastCall!;
    expect(pages).toHaveLength(2);
    expect(made.set.boxes).toEqual({ footerCentre: '<<page>>' });
    expect(result.current.said).toBe('Header and footer added.');
    expect(result.current.view.phase).toBe('closed');
    expect(PdfLiveChanges.headerFooters(doc).size).toBe(0);
  });

  it('says what stopped it, the dialog kept, and is busy until it knows', async () => {
    let answer: (problem: { problem: string }) => void = () => {};
    vi.mocked(addShrinking).mockReturnValueOnce(new Promise((resolve) => (answer = resolve)));
    const { result } = adding({} as never);
    act(() => result.current.write());
    expect(result.current.busy).toBe(true);
    // Pressed again while it is written, it is asked once.
    vi.mocked(addShrinking).mockClear();
    act(() => result.current.write());
    expect(addShrinking).not.toHaveBeenCalled();
    await act(async () => answer({ problem: 'No room.' }));
    expect(result.current.busy).toBe(false);
    expect(result.current.view).toMatchObject({ phase: 'editing', problem: 'No room.' });
  });

  it('adds it as a live change where it shrinks no page, or the file may not be rewritten', async () => {
    vi.mocked(addShrinking).mockResolvedValueOnce('none');
    const none = adding({} as never);
    await act(async () => none.result.current.write());
    expect(PdfLiveChanges.headerFooters(none.doc).size).toBe(1);
    const never = adding(null as never);
    await act(async () => never.result.current.write());
    expect(PdfLiveChanges.headerFooters(never.doc).size).toBe(1);
  });
});
