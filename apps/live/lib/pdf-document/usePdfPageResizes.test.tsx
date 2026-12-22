// @vitest-environment jsdom
import { act, renderHook } from '@testing-library/react';
import { describe, expect, it, vi } from 'vitest';
import {
  PageName,
  PdfCertifiedChanges,
  PdfLiveChanges,
  type PageBoxesRead,
} from '@livedoc/pdf-documents';
import { PAGES_RESIZE } from './pdf-menus';
import { PDF_POINTS_PER_MM } from './pdf-page-crop';
import { pdfUndo } from './pdf-undo';
import { scaleStoredPages } from './pdf-scale-pages';
import { usePdfPageResizes } from './usePdfPageResizes';
import { track } from '@/lib/telemetry';

// docs/specs/035-pdf-documents/organising-pages.md "Rotating, cropping and resizing": Resize; "Errors"; signing.md
// "Changes after a signature".

vi.mock('@/lib/debug-log', () => ({ debugLog: vi.fn() }));
vi.mock('@/lib/telemetry', () => ({ track: vi.fn() }));
vi.mock('./pdf-scale-pages', async (original) => ({
  ...(await original<typeof import('./pdf-scale-pages')>()),
  scaleStoredPages: vi.fn(async () => 'scaled'),
}));

const NAMES = [3, 5, 8].map(PageName.ofObject);
const MM = PDF_POINTS_PER_MM;
const READ: PageBoxesRead = {
  media: [0, 0, 612, 792],
  crop: [0, 0, 612, 792],
  trim: null,
  bleed: null,
  art: null,
};

function readyOf() {
  const doc = PdfLiveChanges.load();
  const pageBoxes = vi.fn(async (indexes: readonly number[]) => indexes.map(() => READ));
  const ready = {
    binding: { doc },
    undo: pdfUndo(doc),
    storedFile: `blob-${Math.random()}`,
    pages: NAMES.map((name, at) => ({ name, rotation: 0, width: 612, height: 792 + at })),
    engine: { pageBoxes },
  } as never;
  return { doc, ready, pageBoxes, boxes: () => PdfLiveChanges.pageBoxes(doc) };
}

const resizes = (
  ready: never,
  { page = 0, editing = true, chosen = [] as PageName[], scaling = null as never } = {},
) => renderHook(() => usePdfPageResizes({ ready, editing, page, chosen, scaling }));

describe('usePdfPageResizes', () => {
  it('opens Resize pages on the page in view, its size as shown', () => {
    const { ready } = readyOf();
    const { result } = resizes(ready, { page: 1 });
    act(() => result.current.actions[PAGES_RESIZE]!.run());
    expect(result.current.asking).toEqual({ page: 1, chosen: [], size: [612, 793] });
  });

  it('opens on the first page selected, and resizes the pages asked, said politely', async () => {
    const { ready, boxes, pageBoxes } = readyOf();
    const { result } = resizes(ready, { chosen: [NAMES[2]!, NAMES[0]!] });
    act(() => result.current.ask());
    expect(result.current.asking).toMatchObject({ page: 2, chosen: [2, 0] });
    let answer: string | null = 'unset';
    await act(async () => {
      answer = await result.current.resize([210, 297], 'selected');
    });
    expect(answer).toBeNull();
    expect(pageBoxes).toHaveBeenCalledWith([2, 0]);
    const [left = 0, , right = 0] = boxes().get(NAMES[2]!)?.media ?? [];
    expect(right - left).toBeCloseTo(210 * MM);
    expect(boxes().has(NAMES[1]!)).toBe(false);
    expect(result.current.said).toBe('2 pages resized.');
    expect(result.current.asking).toBeNull();
  });

  it('refuses a side out of a page’s bounds, writing nothing', async () => {
    const { ready, boxes } = readyOf();
    const { result } = resizes(ready);
    act(() => result.current.ask());
    for (const size of [
      [1, 297],
      [210, 5_081],
      [Number.NaN, 297],
    ] as const) {
      let answer: string | null = null;
      await act(async () => {
        answer = await result.current.resize(size, 'page');
      });
      expect(answer).toBe("A page's sides are 1.1 to 5,080 mm.");
    }
    expect(boxes().size).toBe(0);
    expect(result.current.asking).not.toBeNull();
  });

  it('offers nothing outside Editing, or on a page that is not there', async () => {
    const { ready } = readyOf();
    const { result } = resizes(ready, { editing: false });
    expect(result.current.actions).toEqual({});
    act(() => result.current.ask());
    expect(result.current.asking).toBeNull();
    const away = resizes(ready, { page: 9 });
    act(() => away.result.current.ask());
    expect(away.result.current.asking).toBeNull();
    await act(async () => {
      expect(await away.result.current.resize([210, 297], 'page')).toBeNull();
    });
  });

  it('asks Editing’s question first on a signed file; Edit anyway opens Resize pages, Cancel does not', () => {
    const { doc, ready } = readyOf();
    PdfCertifiedChanges.hold(doc, null, 1);
    const { result } = resizes(ready);
    act(() => result.current.ask());
    expect(result.current.invalidating).not.toBeNull();
    act(() => result.current.cancel());
    expect(result.current.asking).toBeNull();
    act(() => result.current.editAnyway());
    act(() => result.current.ask());
    act(() => result.current.editAnyway());
    expect(result.current.asking).toMatchObject({ page: 0 });
  });

  // "Scaling a page's content": in the stored file, never as a live change.
  it('scales the pages to fit where asked, said and counted once written, and says what stopped it', async () => {
    const { ready, boxes } = readyOf();
    const scaling = { tabId: 't1' } as never;
    const { result } = resizes(ready, { page: 1, scaling });
    expect(result.current.fits).toBe(true);
    act(() => result.current.ask());
    vi.mocked(scaleStoredPages).mockResolvedValueOnce('changed');
    const resized = async (size: readonly [number, number]) => {
      let answer: string | null = 'unset';
      await act(async () => {
        answer = await result.current.resize(size, 'page', 'fit');
      });
      return answer;
    };
    expect(await resized([148, 210])).toMatch(/while its pages were being scaled\. Try again\.$/);
    expect(result.current.asking).not.toBeNull();
    expect(track).not.toHaveBeenCalledWith('Pdf', 'Changed', 'Pages.Scaled');
    expect(await resized([148, 210])).toBeNull();
    const [, scaled] = vi.mocked(scaleStoredPages).mock.lastCall!;
    expect(scaled).toHaveLength(1);
    expect(scaled[0]).toMatchObject({ page: 1 });
    expect(scaled[0]!.to.scale).toBeCloseTo((148 * MM) / 612, 4);
    expect(result.current.said).toBe('Page 2 resized.');
    expect(result.current.asking).toBeNull();
    expect(track).toHaveBeenCalledWith('Pdf', 'Changed', 'Pages.Scaled');
    expect(boxes().size).toBe(0);
  });

  it('replaces nothing where every page would come out as it is', async () => {
    const { ready } = readyOf();
    const { result } = resizes(ready, { scaling: {} as never });
    act(() => result.current.ask());
    vi.mocked(scaleStoredPages).mockClear();
    await act(async () => {
      expect(await result.current.resize([612 / MM, 792 / MM], 'all', 'fit')).toBeNull();
    });
    expect(scaleStoredPages).not.toHaveBeenCalled();
    expect(result.current.asking).toBeNull();
  });
});
