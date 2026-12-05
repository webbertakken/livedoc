// @vitest-environment jsdom
import { act, renderHook } from '@testing-library/react';
import { describe, expect, it, vi } from 'vitest';
import type { PageTextBoxes, TextBox } from '@livedoc/pdf-documents';
import type { PdfPageDrawer } from './pdf-page-drawer';
import { usePdfPageTextBoxes } from './usePdfPageTextBoxes';

const logged = vi.hoisted(() => ({ debugLog: vi.fn() }));
vi.mock('@/lib/debug-log', () => logged);

// editing-text.md "Text boxes": a page's boxes are read while the person is in Editing, once a drawer, and gone on
// leaving it; a read that fails leaves no boxes and is logged.

const BOX: TextBox = {
  fragments: [0],
  lines: [[0]],
  corners: [
    { x: 0, y: 0 },
    { x: 1, y: 0 },
    { x: 1, y: 1 },
    { x: 0, y: 1 },
  ],
  angle: 0,
  text: 'Words',
  readable: true,
};

const settle = () => act(async () => new Promise((resolve) => setTimeout(resolve, 0)));

describe('a page’s text boxes', () => {
  it('reads them once a drawer while Editing, and shows none on leaving it', async () => {
    const pageTextBoxes = vi.fn(async (): Promise<PageTextBoxes> => ({
      source: 'geometry',
      boxes: [BOX],
      cut: false,
    }));
    const drawer = {} as PdfPageDrawer;
    const view = renderHook(
      ({ editing, by }: { editing: boolean; by: PdfPageDrawer | null }) =>
        usePdfPageTextBoxes({ pageTextBoxes }, 2, by, editing),
      { initialProps: { editing: false, by: drawer as PdfPageDrawer | null } },
    );
    await settle();
    expect([view.result.current, pageTextBoxes.mock.calls.length]).toEqual([null, 0]);
    view.rerender({ editing: true, by: drawer });
    await settle();
    expect(view.result.current).toEqual([BOX]);
    view.rerender({ editing: true, by: drawer });
    await settle();
    expect(pageTextBoxes).toHaveBeenCalledTimes(1);
    expect(pageTextBoxes).toHaveBeenCalledWith(2);
    view.rerender({ editing: false, by: drawer });
    expect(view.result.current).toBeNull();
    view.rerender({ editing: true, by: {} as PdfPageDrawer });
    await settle();
    expect(pageTextBoxes).toHaveBeenCalledTimes(2);
  });

  it('answers no boxes for a page the engine has none of, and logs a read that fails', async () => {
    const drawer = {} as PdfPageDrawer;
    const empty = { pageTextBoxes: async () => null };
    const none = renderHook(() => usePdfPageTextBoxes(empty, 0, drawer, true));
    await settle();
    expect(none.result.current).toEqual([]);
    const stopped = { pageTextBoxes: async () => Promise.reject(new Error('stopped')) };
    const failed = renderHook(() => usePdfPageTextBoxes(stopped, 4, drawer, true));
    await settle();
    expect(failed.result.current).toBeNull();
    expect(logged.debugLog).toHaveBeenCalledWith('[pdf] boxes-failed page=5', expect.any(Error));
  });
});
