// @vitest-environment jsdom
import { act, renderHook } from '@testing-library/react';
import { afterEach, describe, expect, it, vi } from 'vitest';
import type { PageBitmap, PageInfo, PdfEngine } from '@livedoc/pdf-documents';
import type { PdfPageDrawer } from './pdf-page-drawer';
import { usePdfPagePicture } from './usePdfPagePicture';

vi.mock('./pdf-paint', () => ({ paintPicture: vi.fn(), REDRAW_SETTLE_MS: 150 }));

// reading-surface.md "The pages": a page's picture is drawn near view and again once a new scale settles;
// editing-text.md "Typing": the page under the caret is drawn again at once for its text typed in.

const PAGE: PageInfo = { name: 'p:1', width: 612, height: 792, rotation: 0, label: '1' };
const BITMAP = {
  width: 1,
  height: 1,
  rgba: new Uint8ClampedArray(4),
  toView: [1, 0, 0, 1, 0, 0],
} as PageBitmap;
const draw = vi.fn(async () => BITMAP);
const givePixels = vi.fn();
const DRAWER = { draw, forget: vi.fn(), givePixels } as unknown as PdfPageDrawer;
const ENGINE: Pick<PdfEngine, 'fileMarks'> = { fileMarks: async () => [] };
const onFileMarks = vi.fn();

afterEach(() => {
  vi.useRealTimers();
  draw.mockClear();
  givePixels.mockClear();
});

describe('a page’s picture', () => {
  it('is drawn again at once for its text typed in, without waiting for a scale to settle', async () => {
    vi.useFakeTimers();
    const view = renderHook(
      ({ drawing }) => {
        const picture = usePdfPagePicture({
          index: 0,
          page: PAGE,
          cssPerPoint: 1,
          turns: 0,
          wanted: true,
          held: true,
          drawer: DRAWER,
          engine: ENGINE,
          onFileMarks,
          drawing,
        });
        if (!picture.canvas.current) picture.canvas.current = document.createElement('canvas');
        return picture;
      },
      { initialProps: { drawing: 0 } },
    );
    await act(async () => vi.advanceTimersByTimeAsync(0));
    expect(draw).toHaveBeenCalledTimes(1);
    expect(view.result.current.drawn?.drawing).toBe(0);
    view.rerender({ drawing: 1 });
    await act(async () => vi.advanceTimersByTimeAsync(0));
    expect(draw).toHaveBeenCalledTimes(2);
    expect(view.result.current.drawn?.drawing).toBe(1);
    // reading-surface.md "The pages": each picture's pixels, once on the canvas, go back to be drawn into again.
    expect(givePixels).toHaveBeenCalledTimes(2);
    expect(givePixels).toHaveBeenCalledWith(BITMAP);
  });
});
