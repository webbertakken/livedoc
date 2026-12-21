// @vitest-environment jsdom
import { act, renderHook, waitFor } from '@testing-library/react';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { PageName, PdfCertifiedChanges, PdfLiveChanges } from '@livedoc/pdf-documents';
import { PAGES_DUPLICATE, PAGES_INSERT_BLANK, PAGES_REVERSE } from './pdf-menus';
import { pdfUndo } from './pdf-undo';
import { usePdfPageInserts } from './usePdfPageInserts';

// docs/specs/035-pdf-documents/organising-pages.md "Moving and duplicating", "Inserting", "Errors"; signing.md
// "Changes after a signature".

const { toast } = vi.hoisted(() => ({ toast: { error: vi.fn(), info: vi.fn() } }));
vi.mock('@/hooks/ui/useToast', () => ({ useToast: () => toast }));
vi.mock('@/lib/debug-log', () => ({ debugLog: vi.fn() }));
vi.mock('@/lib/telemetry', () => ({ track: vi.fn() }));

const NAMES = [3, 5, 8].map(PageName.ofObject);

function readyOf() {
  const doc = PdfLiveChanges.load();
  const fileMarks = vi.fn(async () => [{ id: 'o:30' }]);
  const links = vi.fn(async () => [{ id: 'o:31' }, { id: null }]);
  const ready = {
    binding: { doc },
    undo: pdfUndo(doc),
    storedFile: `blob-${Math.random()}`,
    storedPages: NAMES,
    pages: NAMES.map((name) => ({ name, width: 612, height: 792 })),
    engine: { fileMarks, links },
  } as never;
  const order = () => PdfLiveChanges.pageOrder(doc, NAMES);
  return { doc, ready, order, fileMarks };
}

const inserts = (ready: never, page = 1, editing = true, onLanded = vi.fn()) =>
  renderHook(() => usePdfPageInserts({ ready, editing, page, onLanded }));

beforeEach(() => toast.error.mockClear());

describe('usePdfPageInserts', () => {
  it('duplicates the page in view after it, said politely, the view on the copy', async () => {
    const { ready, order, fileMarks } = readyOf();
    const onLanded = vi.fn();
    const { result } = inserts(ready, 1, true, onLanded);
    act(() => result.current.actions[PAGES_DUPLICATE]!.run());
    await waitFor(() => expect(order()).toHaveLength(4));
    expect(order()[2]).toMatch(/^n:/);
    expect(fileMarks).toHaveBeenCalledWith(1);
    expect(result.current.said).toBe('Page 2 duplicated.');
    expect(onLanded).toHaveBeenCalledWith(order()[2]);
  });

  it('asks where a blank page goes, after the page in view first', () => {
    const { doc, ready, order } = readyOf();
    const { result } = inserts(ready, 0);
    act(() => result.current.actions[PAGES_INSERT_BLANK]!.run());
    expect(result.current.askingBlank).toEqual({ page: 0 });
    act(() => result.current.insertBlank('end'));
    expect(result.current.askingBlank).toBeNull();
    expect(order().at(-1)).toMatch(/^n:/);
    expect(PdfLiveChanges.pagePlaces(doc).get(order().at(-1)!)?.from).toEqual({
      size: [612, 792],
    });
    expect(result.current.said).toBe('Blank page inserted at the end.');
  });

  it('reverses every page by Reverse order', () => {
    const { ready, order } = readyOf();
    const { result } = inserts(ready);
    act(() => result.current.actions[PAGES_REVERSE]!.run());
    expect(order()).toEqual([...NAMES].reverse());
    expect(result.current.said).toBe('Page order reversed.');
  });

  it('offers nothing outside Editing', () => {
    const { ready } = readyOf();
    expect(inserts(ready, 0, false).result.current.actions).toEqual({});
  });

  it('asks Editing’s question first on a signed file; Edit anyway inserts, Cancel does not', () => {
    const { doc, ready, order } = readyOf();
    PdfCertifiedChanges.hold(doc, null, 1);
    const { result } = inserts(ready, 0);
    act(() => result.current.actions[PAGES_REVERSE]!.run());
    expect(result.current.invalidating).not.toBeNull();
    act(() => result.current.cancel());
    expect(order()).toEqual(NAMES);
    act(() => result.current.actions[PAGES_REVERSE]!.run());
    act(() => result.current.editAnyway());
    expect(order()).toEqual([...NAMES].reverse());
  });

  it('duplicates the pages selected after the last of them, and asks beside the last for a blank page', async () => {
    const { ready, order } = readyOf();
    const chosen = [NAMES[0]!, NAMES[1]!];
    const { result } = renderHook(() =>
      usePdfPageInserts({ ready, editing: true, page: 2, onLanded: vi.fn(), chosen }),
    );
    act(() => result.current.actions[PAGES_DUPLICATE]!.run());
    await waitFor(() => expect(order()).toHaveLength(5));
    expect(order().slice(0, 2)).toEqual(chosen);
    expect(order()[2]).toMatch(/^n:/);
    expect(order()[3]).toMatch(/^n:/);
    expect(order()[4]).toBe(NAMES[2]);
    expect(result.current.said).toBe('2 pages duplicated.');
    act(() => result.current.actions[PAGES_INSERT_BLANK]!.run());
    expect(result.current.askingBlank).toEqual({ page: 1 });
  });

  it('reverses only the pages selected where two or more are', () => {
    const { ready, order } = readyOf();
    const { result } = renderHook(() =>
      usePdfPageInserts({
        ready,
        editing: true,
        page: 0,
        onLanded: vi.fn(),
        chosen: [NAMES[1]!, NAMES[2]!],
      }),
    );
    act(() => result.current.actions[PAGES_REVERSE]!.run());
    expect(order()).toEqual([NAMES[0], NAMES[2], NAMES[1]]);
  });
});
