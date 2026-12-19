// @vitest-environment jsdom
import { act, renderHook, waitFor } from '@testing-library/react';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import {
  PageName,
  PdfCertifiedChanges,
  PdfLiveChanges,
  type PagesPointedAt,
} from '@livedoc/pdf-documents';
import { PAGES_DELETE } from './pdf-menus';
import { pdfUndo } from './pdf-undo';
import { PdfPageDeletesCopy, usePdfPageDeletes } from './usePdfPageDeletes';

// docs/specs/035-pdf-documents/organising-pages.md "Deleting, extracting and replacing", "Errors"; signing.md
// "Changes after a signature".

const { toast, debugLog } = vi.hoisted(() => ({
  toast: { error: vi.fn(), info: vi.fn() },
  debugLog: vi.fn(),
}));
vi.mock('@/hooks/ui/useToast', () => ({ useToast: () => toast }));
vi.mock('@/lib/debug-log', () => ({ debugLog }));
vi.mock('@/lib/telemetry', () => ({ track: vi.fn() }));

const NAMES = Array.from({ length: 12 }, (_, at) => PageName.ofObject(at + 3));

function readyOf(count = 4, pointing: PagesPointedAt = { bookmarks: 0, links: [] }) {
  const doc = PdfLiveChanges.load();
  const stored = NAMES.slice(0, count);
  const pointingAt = vi.fn(async () => pointing);
  const ready = {
    binding: { doc },
    undo: pdfUndo(doc),
    storedFile: `blob-${count}-${Math.random()}`,
    pages: stored.map((name) => ({ name })),
    engine: { pointingAt },
  } as never;
  const order = () => PdfLiveChanges.pageOrder(doc, stored);
  return { doc, ready, order, stored, pointingAt };
}

const deletes = (ready: never, page = 1, editing = true, onLanded = vi.fn()) =>
  renderHook(() =>
    usePdfPageDeletes({ ready, editing, page, author: 'Ada', places: [], onLanded }),
  );

beforeEach(() => {
  toast.error.mockClear();
  debugLog.mockClear();
});

describe('usePdfPageDeletes', () => {
  it('deletes the page in view at once by Pages > Delete, said politely, the view on the next', async () => {
    const { ready, order, stored } = readyOf();
    const onLanded = vi.fn();
    const { result } = deletes(ready, 1, true, onLanded);
    act(() => result.current.actions[PAGES_DELETE]!.run());
    await waitFor(() => expect(order()).toEqual([stored[0], stored[2], stored[3]]));
    expect(result.current.said).toBe('Page 2 deleted.');
    expect(onLanded).toHaveBeenCalledWith(stored[2]);
    expect(result.current.asking).toBeNull();
    expect(debugLog).toHaveBeenCalledWith('[pdf] pages-pointing count=1 bookmarks=0 links=0');
  });

  it('asks first where bookmarks or links lead to the pages, and deletes on Delete', async () => {
    const { ready, order, stored } = readyOf(4, {
      bookmarks: 3,
      links: [
        { page: NAMES[0]!, id: 'o:9' },
        { page: NAMES[2]!, id: null },
      ],
    });
    const { result } = deletes(ready);
    act(() => result.current.remove([stored[1]!]));
    await waitFor(() =>
      expect(result.current.asking).toEqual({
        title: 'Delete page 2?',
        sentence: '3 bookmarks and 2 links point to this page. They will go nowhere.',
      }),
    );
    expect(order()).toEqual(stored);
    act(() => result.current.confirm());
    expect(order()).toEqual([stored[0], stored[2], stored[3]]);
    expect(result.current.asking).toBeNull();
  });

  it(`asks first past ${10} pages, and Cancel deletes nothing`, async () => {
    const { ready, order, stored } = readyOf(12);
    const { result } = deletes(ready);
    act(() => result.current.remove(stored.slice(0, 11)));
    await waitFor(() =>
      expect(result.current.asking).toEqual({
        title: 'Delete 11 pages?',
        sentence: PdfPageDeletesCopy.undoable,
      }),
    );
    act(() => result.current.cancel());
    expect(result.current.asking).toBeNull();
    expect(order()).toEqual(stored);
    // Ten pages are deleted at once.
    act(() => result.current.remove(stored.slice(0, 10)));
    await waitFor(() => expect(order()).toEqual(stored.slice(10)));
    expect(result.current.said).toBe('10 pages deleted.');
  });

  it('refuses to delete every page, said as an error, never asking', () => {
    const { ready, order, stored, pointingAt } = readyOf(1);
    const { result } = deletes(ready, 0);
    act(() => result.current.actions[PAGES_DELETE]!.run());
    expect(toast.error).toHaveBeenCalledWith('A PDF needs at least one page.');
    expect(order()).toEqual(stored);
    expect(pointingAt).not.toHaveBeenCalled();
  });

  it('offers nothing outside Editing', () => {
    const { ready } = readyOf();
    const { result } = deletes(ready, 1, false);
    expect(result.current.canDelete).toBe(false);
    expect(result.current.actions).toEqual({});
    act(() => result.current.remove([NAMES[0]!]));
    expect(result.current.said).toBe('');
  });

  it('asks Editing’s question first on a signed file; Edit anyway goes on, Cancel stops', async () => {
    const { ready, doc, order, stored } = readyOf();
    PdfCertifiedChanges.hold(doc, null, 1);
    const { result } = deletes(ready);
    act(() => result.current.remove([stored[0]!]));
    expect(result.current.invalidating).not.toBeNull();
    act(() => result.current.cancel());
    expect(result.current.invalidating).toBeNull();
    expect(order()).toEqual(stored);
    act(() => result.current.remove([stored[0]!]));
    act(() => result.current.editAnyway());
    await waitFor(() => expect(order()).toEqual(stored.slice(1)));
  });

  it('deletes the pages selected in the organise view, in place of the page in view', async () => {
    const { ready, order, stored } = readyOf();
    const { result } = renderHook(() =>
      usePdfPageDeletes({
        ready,
        editing: true,
        page: 0,
        author: 'Ada',
        places: [],
        onLanded: vi.fn(),
        chosen: [stored[1]!, stored[3]!],
      }),
    );
    act(() => result.current.actions[PAGES_DELETE]!.run());
    await waitFor(() => expect(order()).toEqual([stored[0], stored[2]]));
    expect(result.current.said).toBe('2 pages deleted.');
  });
});
