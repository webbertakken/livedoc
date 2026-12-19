import { describe, expect, it, vi } from 'vitest';
import type { Element, Tab } from '@livedoc/document';
import { combineCanvasPdf } from './pdf-combine-canvas';

// docs/specs/035-pdf-documents/organising-pages.md "Combining files": a canvas tab joins as File > Download > PDF
// writes it, its pictures and the tabs its windows show fetched first.

const loadTab = vi.hoisted(() => vi.fn());
const exportPdf = vi.hoisted(() =>
  vi.fn<(tab: Tab, opts: import('@/lib/export-tab').ImageExportOpts) => Promise<Blob>>(),
);
const loadImages = vi.hoisted(() => vi.fn());
vi.mock('@/lib/api/tabs', () => ({ apiLoadTab: loadTab }));
vi.mock('@/lib/export-tab-pdf', () => ({ exportTabAsPdf: exportPdf }));
vi.mock('@/lib/icon-registry', async (actual) => ({
  ...(await actual<typeof import('@/lib/icon-registry')>()),
  ensureIconCatalogs: async () => {},
}));
vi.mock('@/lib/export-tab', async (actual) => ({
  ...(await actual<typeof import('@/lib/export-tab')>()),
  loadTabImages: loadImages,
}));

const box: Element = {
  id: 'box',
  type: 'shape',
  shape: 'square',
  x: 0,
  y: 0,
  width: 10,
  height: 10,
};
const window: Element = {
  id: 'w',
  type: 'shape',
  shape: 'tab-window',
  x: 0,
  y: 0,
  width: 300,
  height: 200,
  windowTabId: 'shown',
};

describe('combineCanvasPdf', () => {
  it('writes the tab with its pictures, the export panel\u2019s first choices and its windows\u2019 tabs drawn', async () => {
    const tab = { id: 'flow', name: 'Flow', elements: [window] } as unknown as Tab;
    const shown = { id: 'shown', name: 'Shown', elements: [box] } as unknown as Tab;
    loadTab.mockResolvedValue(shown);
    loadImages.mockResolvedValue(new Map());
    exportPdf.mockResolvedValue(new Blob([Uint8Array.of(37, 80)]));

    const bytes = await combineCanvasPdf(tab, {
      ownerId: 'ada',
      documentId: 'doc',
      tab: { id: 'flow', name: 'Flow' } as never,
    });

    expect([...bytes]).toEqual([37, 80]);
    expect(loadTab).toHaveBeenCalledWith('ada', 'doc', 'shown', null);
    expect(loadImages).toHaveBeenCalledWith(tab, {
      ownerId: 'ada',
      documentId: 'doc',
      shareCode: null,
    });
    const [written, opts] = exportPdf.mock.calls[0]!;
    expect(written).toBe(tab);
    expect(opts).toMatchObject({ isometric: false, pattern: true, hiddenLayers: false });
    expect(opts.resolveTabWindow?.(window as never)).toMatchObject({ name: 'Shown' });
    expect(opts.resolveTabWindow?.(box as never)).toBeUndefined();
  });
});
