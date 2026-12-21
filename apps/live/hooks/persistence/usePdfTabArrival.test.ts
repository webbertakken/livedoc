// @vitest-environment jsdom
// docs/specs/035-pdf-documents/files-print-and-sync.md "On an open canvas document": the tab joins after the others,
// unselected, once; Open selects it only while it is still in the document.
import { renderHook } from '@testing-library/react';
import { describe, expect, it, vi } from 'vitest';
import type { Tab } from '@livedoc/document';
import type { PdfTabArrival, PdfTabWay } from '@/lib/pdf-document/pdf-tab-from-file';

const flow = vi.hoisted(() => ({
  addArrivedPdfTab: vi.fn<(deps: PdfTabArrival, file: File, way: PdfTabWay) => Promise<void>>(),
}));
vi.mock('@/lib/pdf-document/pdf-tab-from-file', () => flow);

import { usePdfTabArrival } from './usePdfTabArrival';

const tab = (id: string): Tab => ({ id, name: id, elements: [] });
const FILE = new File(['%PDF-1.7'], 'Lease.pdf', { type: 'application/pdf' });

function harness(documentId: string | null = 'doc-1') {
  let tabs: Tab[] = [tab('a')];
  const land = vi.fn<(tab: Tab) => void>();
  const markTabLoaded = vi.fn();
  const props = () => ({
    tabs,
    ownerId: 'ada',
    documentId,
    shareCode: 'share',
    mayAddTabs: true,
    createTab: (name: string) => ({ ...tab('new'), name }),
    commitTabs: (map: (ts: Tab[]) => Tab[]) => {
      tabs = map(tabs);
    },
    markTabLoaded,
    land,
    toast: {} as never,
  });
  const { result, rerender } = renderHook(() => usePdfTabArrival(props()));
  return {
    arrive: (way: 'drop' | 'paste') => result.current(FILE, way),
    tabs: () => tabs,
    setTabs: (next: Tab[]) => {
      tabs = next;
      rerender();
    },
    land,
    markTabLoaded,
    arrival: () => flow.addArrivedPdfTab.mock.lastCall![0],
  };
}

describe('usePdfTabArrival', () => {
  it('asks for the tab as the document and this session are', () => {
    flow.addArrivedPdfTab.mockReset();
    const h = harness();
    h.arrive('paste');
    expect(flow.addArrivedPdfTab).toHaveBeenCalledWith(expect.anything(), FILE, 'paste');
    expect(h.arrival()).toMatchObject({
      ownerId: 'ada',
      documentId: 'doc-1',
      shareCode: 'share',
      tabId: 'new',
      mayAddTabs: true,
    });
  });

  it('joins the tab after the others, once, without landing on it', () => {
    const h = harness();
    h.arrive('drop');
    const pdf = tab('pdf-1');
    h.arrival().join(pdf);
    h.arrival().join(pdf);
    expect(h.tabs().map((t) => t.id)).toEqual(['a', 'pdf-1']);
    expect(h.markTabLoaded).toHaveBeenCalledWith('pdf-1');
    expect(h.land).not.toHaveBeenCalled();
  });

  it('opens the tab while it is in the document, and not once it was deleted', () => {
    const h = harness();
    h.arrive('drop');
    const { join, open } = h.arrival();
    join(tab('pdf-1'));
    h.setTabs(h.tabs());
    open('pdf-1');
    expect(h.land).toHaveBeenCalledWith(expect.objectContaining({ id: 'pdf-1' }));
    h.land.mockClear();
    h.setTabs([tab('a')]);
    open('pdf-1');
    expect(h.land).not.toHaveBeenCalled();
  });

  it('asks nothing before the document is known', () => {
    flow.addArrivedPdfTab.mockReset();
    harness(null).arrive('drop');
    expect(flow.addArrivedPdfTab).not.toHaveBeenCalled();
  });
});
