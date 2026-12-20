// @vitest-environment jsdom
// docs/specs/035-pdf-documents/document-tools.md "Initial view" (LiveDoc honours): where a PDF opens afresh, its
// initial page and zoom, the live changes over the file's, asked once; Default as Fit width, so page 1 at Default
// asks nothing; never a tab shown again, nor once the person has moved.
import { renderHook, waitFor } from '@testing-library/react';
import * as Y from 'yjs';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { InitialView, PageName, PdfChangeset } from '@livedoc/pdf-documents';
import { usePdfInitialView } from './usePdfInitialView';

const { debugLog } = vi.hoisted(() => ({ debugLog: vi.fn() }));
vi.mock('@/lib/debug-log', () => ({ debugLog }));
afterEach(() => vi.clearAllMocks());

const PAGES = [3, 4, 5].map((n) => ({ name: PageName.ofObject(n) }));

function readyWith(read: InitialView | null, doc = new Y.Doc()) {
  const documentInitialView = vi.fn(async () => read);
  const ready = { engine: { documentInitialView }, binding: { doc }, pages: PAGES };
  return {
    ready: ready as unknown as Parameters<typeof usePdfInitialView>[0],
    documentInitialView,
  };
}

const viewerOf = (opensAfresh = true, page = 0) => ({ opensAfresh, page, openAt: vi.fn() });

describe('the initial view honoured', () => {
  it('opens at the file’s page and zoom, logged', async () => {
    const { ready } = readyWith({ ...InitialView.none(), page: 'p:5', zoom: 'fit-page' });
    const viewer = viewerOf();
    renderHook(() => usePdfInitialView(ready, viewer));
    await waitFor(() => expect(viewer.openAt).toHaveBeenCalledWith(2, 'fit-page'));
    expect(debugLog).toHaveBeenCalledWith('[pdf] initial-view page=3 zoom=fit-page');
  });

  it('takes the live changes over the file’s, Default as Fit width', async () => {
    const doc = new Y.Doc();
    PdfChangeset.apply(doc, [
      { root: 'document', id: 'initialView', put: { page: 'p:4', zoom: 'default' } },
    ]);
    const { ready } = readyWith({ ...InitialView.none(), zoom: 2 }, doc);
    const viewer = viewerOf();
    renderHook(() => usePdfInitialView(ready, viewer));
    await waitFor(() => expect(viewer.openAt).toHaveBeenCalledWith(1, 'fit-width'));
  });

  it('asks nothing of page 1 at Default, a tab shown again, or a person who moved', async () => {
    const none = readyWith(InitialView.none());
    const first = viewerOf();
    renderHook(() => usePdfInitialView(none.ready, first));
    await waitFor(() => expect(none.documentInitialView).toHaveBeenCalledOnce());
    expect(first.openAt).not.toHaveBeenCalled();

    const kept = readyWith({ ...InitialView.none(), zoom: 2 });
    renderHook(() => usePdfInitialView(kept.ready, viewerOf(false)));
    expect(kept.documentInitialView).not.toHaveBeenCalled();

    const moved = readyWith({ ...InitialView.none(), zoom: 2 });
    const scrolled = viewerOf(true, 4);
    renderHook(() => usePdfInitialView(moved.ready, scrolled));
    await waitFor(() => expect(moved.documentInitialView).toHaveBeenCalledOnce());
    expect(scrolled.openAt).not.toHaveBeenCalled();
  });

  it('asks once across a later ready, and a page gone opens the first', async () => {
    const { ready, documentInitialView } = readyWith({
      ...InitialView.none(),
      page: 'p:9',
      zoom: 0.5,
    });
    const viewer = viewerOf();
    const hook = renderHook(({ at }) => usePdfInitialView(at, viewer), {
      initialProps: { at: ready },
    });
    hook.rerender({ at: { ...ready! } });
    await waitFor(() => expect(viewer.openAt).toHaveBeenCalledWith(0, 0.5));
    expect(documentInitialView).toHaveBeenCalledOnce();
  });

  it('logs a read that fails, and opens nothing', async () => {
    const documentInitialView = vi.fn(async () => {
      throw new Error('gone');
    });
    const ready = {
      engine: { documentInitialView },
      binding: { doc: new Y.Doc() },
      pages: PAGES,
    } as unknown as Parameters<typeof usePdfInitialView>[0];
    const viewer = viewerOf();
    renderHook(() => usePdfInitialView(ready, viewer));
    await waitFor(() =>
      expect(debugLog).toHaveBeenCalledWith('[pdf] initial-view-failed', 'Error: gone'),
    );
    expect(viewer.openAt).not.toHaveBeenCalled();
  });
});
