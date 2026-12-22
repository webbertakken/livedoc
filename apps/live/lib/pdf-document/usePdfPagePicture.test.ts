// @vitest-environment jsdom
import { act, renderHook } from '@testing-library/react';
import { afterEach, describe, expect, it, vi } from 'vitest';
import type { PageBitmap, PageInfo, PdfEngine } from '@livedoc/pdf-documents';
import { debugLog } from '@/lib/debug-log';
import type { PdfPageDrawer } from './pdf-page-drawer';
import { usePdfPagePicture } from './usePdfPagePicture';

vi.mock('./pdf-paint', () => ({ paintPicture: vi.fn(), REDRAW_SETTLE_MS: 150 }));
vi.mock('@/lib/debug-log', () => ({ debugLog: vi.fn() }));

// reading-surface.md "The pages": a page's picture is drawn near view and again once a new scale settles;
// editing-text.md "Typing": the page under the caret is drawn again at once for its text typed in.

const PAGE: PageInfo = { name: 'p:1', width: 612, height: 792, rotation: 0, label: '1' };
const BITMAP = {
  width: 1,
  height: 1,
  rgba: new Uint8ClampedArray(4),
  toView: [1, 0, 0, 1, 0, 0],
} as PageBitmap;
const draw = vi.fn(async (): Promise<PageBitmap | null> => BITMAP);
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

  // reading-surface.md "The pages": a tile is redrawn alone when a change touches it.
  it('counts where a picture softer than the screen changed, drawn again at the same size', async () => {
    vi.useFakeTimers();
    // Ten times US Letter: its picture is cut to PDF_PAGE_PICTURE_MAX_PIXELS, softer than the screen.
    const large: PageInfo = { ...PAGE, width: 6120, height: 7920 };
    const white = () => ({
      ...BITMAP,
      width: 64,
      height: 64,
      rgba: new Uint8ClampedArray(64 * 64 * 4),
    });
    const dotted = white();
    dotted.rgba.fill(255, 0, 4);
    draw.mockResolvedValueOnce(white()).mockResolvedValueOnce(dotted);
    const view = renderHook(
      ({ drawing }) => {
        const picture = usePdfPagePicture({
          ...{ index: 0, page: large, cssPerPoint: 1, turns: 0, wanted: true, held: true },
          ...{ drawer: DRAWER, engine: ENGINE, onFileMarks, drawing },
        });
        if (!picture.canvas.current) picture.canvas.current = document.createElement('canvas');
        return picture;
      },
      { initialProps: { drawing: 0 } },
    );
    await act(async () => vi.advanceTimersByTimeAsync(0));
    expect(view.result.current.drawn?.changes.counts.every((count) => count === 0)).toBe(true);
    view.rerender({ drawing: 1 });
    await act(async () => vi.advanceTimersByTimeAsync(0));
    const { counts } = view.result.current.drawn!.changes;
    expect(counts[0]).toBe(1);
    expect(counts.reduce((sum, count) => sum + count, 0)).toBe(1);
    expect(debugLog).toHaveBeenCalledWith('[pdf] picture-changed page=1 cells=1');
  });

  // opening.md "Refusals": one page that cannot be drawn is refused in its own frame, logged, and drawn once more on
  // Try again, whatever it showed before.
  it('is refused alone where it cannot be drawn, and drawn once more on Try again', async () => {
    vi.useFakeTimers();
    draw.mockResolvedValueOnce(null);
    const view = renderHook(() => {
      const picture = usePdfPagePicture({
        index: 2,
        page: PAGE,
        cssPerPoint: 1,
        turns: 0,
        wanted: true,
        held: true,
        drawer: DRAWER,
        engine: ENGINE,
        onFileMarks,
        drawing: 0,
      });
      if (!picture.canvas.current) picture.canvas.current = document.createElement('canvas');
      return picture;
    });
    await act(async () => vi.advanceTimersByTimeAsync(0));
    expect(view.result.current.failed).toBe(true);
    expect(view.result.current.drawn).toBeNull();
    expect(debugLog).toHaveBeenCalledWith('[pdf] page-refused page=3 reason=draw_failed');

    act(() => view.result.current.tryAgain());
    expect(debugLog).toHaveBeenCalledWith('[pdf] page-try-again page=3');
    expect(view.result.current.failed).toBe(false);
    await act(async () => vi.advanceTimersByTimeAsync(0));
    expect(draw).toHaveBeenCalledTimes(2);
    expect(view.result.current.drawn?.tries).toBe(1);

    // A page drawn already is drawn once more too, at once.
    act(() => view.result.current.tryAgain());
    await act(async () => vi.advanceTimersByTimeAsync(0));
    expect(draw).toHaveBeenCalledTimes(3);
    expect(view.result.current.drawn?.tries).toBe(2);
  });
});
