// @vitest-environment jsdom
import { act, renderHook, waitFor } from '@testing-library/react';
import { describe, expect, it, vi } from 'vitest';
import {
  PageName,
  PdfCertifiedChanges,
  PdfChange,
  PdfChangeset,
  PdfLiveChanges,
  type PageBoxesRead,
} from '@livedoc/pdf-documents';
import { PAGES_CROP } from './pdf-menus';
import { PDF_POINTS_PER_MM } from './pdf-page-crop';
import { pdfUndo } from './pdf-undo';
import { usePdfPageCrops } from './usePdfPageCrops';

// docs/specs/035-pdf-documents/organising-pages.md "Rotating, cropping and resizing", "Errors"; signing.md "Changes
// after a signature".

const { debugLog } = vi.hoisted(() => ({ debugLog: vi.fn() }));
vi.mock('@/lib/debug-log', () => ({ debugLog }));
vi.mock('@/lib/telemetry', () => ({ track: vi.fn() }));

const NAMES = [3, 5, 8, 9].map(PageName.ofObject);
const MM = PDF_POINTS_PER_MM;
const SHEET = [0, 0, 600, 800] as const;
const READ: PageBoxesRead = {
  media: SHEET,
  crop: [10 * MM, 0, 600, 800 - 20 * MM],
  trim: null,
  bleed: null,
  art: null,
};
const NO_MARGINS = { top: 0, bottom: 0, left: 0, right: 0 };

function readyOf() {
  const doc = PdfLiveChanges.load();
  const pageBoxes = vi.fn(async (indexes: readonly number[]) =>
    indexes.map((index) => (index < NAMES.length ? READ : null)),
  );
  const whiteMargins = vi.fn(async (indexes: readonly number[]) =>
    indexes.map((index) => (index === 1 ? null : ([50, 60, 500, 700] as const))),
  );
  const ready = {
    binding: { doc },
    undo: pdfUndo(doc),
    storedFile: `blob-${Math.random()}`,
    pages: NAMES.map((name, at) => ({ name, rotation: at === 3 ? 90 : 0 })),
    engine: { pageBoxes, whiteMargins },
  } as never;
  const boxes = () => PdfLiveChanges.pageBoxes(doc);
  return { doc, ready, boxes, pageBoxes, whiteMargins };
}

const crops = (ready: never, { page = 0, editing = true, chosen = [] as PageName[] } = {}) =>
  renderHook(() => usePdfPageCrops({ ready, editing, page, chosen }));

describe('usePdfPageCrops', () => {
  it('opens Crop pages on the page in view, filled with its margins as it stands', async () => {
    const { ready } = readyOf();
    const { result } = crops(ready, { page: 2 });
    act(() => result.current.actions[PAGES_CROP]!.run());
    await waitFor(() => expect(result.current.asking).not.toBeNull());
    expect(result.current.asking).toMatchObject({ page: 2, chosen: [] });
    expect(result.current.asking?.fills.crop).toEqual({ top: 20, bottom: 0, left: 10, right: 0 });
    // A box the page lacks is filled with its crop box's margins.
    expect(result.current.asking?.fills.bleed).toEqual(result.current.asking?.fills.crop);
  });

  it('fills a box set here before the file’s own', async () => {
    const { doc, ready } = readyOf();
    PdfChangeset.apply(doc, [
      PdfChange.setPageBox(NAMES[0]!, null, 'crop', [0, 5 * MM, 600, 800])!,
    ]);
    const { result } = crops(ready);
    act(() => result.current.ask());
    await waitFor(() => expect(result.current.asking?.fills.crop.bottom).toBe(5));
  });

  it('crops the pages asked by the margins, from each one’s sheet as shown, as one step, said politely', async () => {
    const { ready, boxes } = readyOf();
    const { result } = crops(ready);
    act(() => result.current.ask());
    await waitFor(() => expect(result.current.asking).not.toBeNull());
    let answer: string | null = 'unset';
    await act(async () => {
      answer = await result.current.crop({
        margins: { ...NO_MARGINS, top: 10 },
        white: false,
        kind: 'crop',
        scope: 'even',
      });
    });
    expect(answer).toBeNull();
    expect(result.current.asking).toBeNull();
    expect(boxes().get(NAMES[1]!)?.crop?.[3]).toBeCloseTo(800 - 10 * MM);
    // Turned a quarter, its top shown is its sheet's left edge.
    expect(boxes().get(NAMES[3]!)?.crop?.[0]).toBeCloseTo(10 * MM);
    expect(boxes().has(NAMES[0]!)).toBe(false);
    expect(result.current.said).toBe('2 pages cropped.');
  });

  it('sets another box under Advanced, said by its name', async () => {
    const { ready, boxes } = readyOf();
    const { result } = crops(ready, { page: 1 });
    act(() => result.current.ask());
    await waitFor(() => expect(result.current.asking).not.toBeNull());
    await act(async () => {
      await result.current.crop({ margins: NO_MARGINS, white: false, kind: 'trim', scope: 'page' });
    });
    expect(boxes().get(NAMES[1]!)).toEqual({ trim: SHEET });
    expect(result.current.said).toBe('Trim box set on page 2.');
  });

  it('refuses margins that leave too little of a page, writing nothing', async () => {
    const { ready, boxes } = readyOf();
    const { result } = crops(ready);
    act(() => result.current.ask());
    await waitFor(() => expect(result.current.asking).not.toBeNull());
    let answer: string | null = null;
    await act(async () => {
      answer = await result.current.crop({
        margins: { ...NO_MARGINS, left: 150, right: 100 },
        white: false,
        kind: 'crop',
        scope: 'all',
      });
    });
    expect(answer).toBe('These margins leave too little of page 1.');
    expect(boxes().size).toBe(0);
    expect(result.current.asking).not.toBeNull();
    expect(debugLog).toHaveBeenCalledWith('[pdf] pages-refused reason=too-little');
  });

  it('crops each page to what is drawn on it by Remove white margins, a blank page kept', async () => {
    const { ready, boxes, whiteMargins } = readyOf();
    const { result } = crops(ready, { chosen: [NAMES[2]!, NAMES[1]!] });
    act(() => result.current.actions[PAGES_CROP]!.run());
    await waitFor(() => expect(result.current.asking).not.toBeNull());
    // Opened on the first page selected, with the selection.
    expect(result.current.asking).toMatchObject({ page: 2, chosen: [2, 1] });
    await act(async () => {
      await result.current.crop({
        margins: NO_MARGINS,
        white: true,
        kind: 'crop',
        scope: 'selected',
      });
    });
    expect(whiteMargins).toHaveBeenCalledWith([2, 1]);
    expect([...boxes()]).toEqual([[NAMES[2], { crop: [50, 60, 500, 700] }]]);
    expect(result.current.said).toBe('Page 3 cropped.');
  });

  it('gives the pages asked their own boxes back by Reset, said politely', async () => {
    const { doc, ready, boxes } = readyOf();
    PdfChangeset.apply(doc, [
      PdfChange.setPageBox(NAMES[0]!, null, 'crop', [0, 0, 300, 300])!,
      PdfChange.setPageBox(NAMES[1]!, null, 'art', [0, 0, 300, 300])!,
    ]);
    const { result } = crops(ready);
    act(() => result.current.ask());
    await waitFor(() => expect(result.current.asking).not.toBeNull());
    act(() => result.current.reset('all'));
    expect(boxes().size).toBe(0);
    expect(result.current.said).toBe('Crop reset on 2 pages.');
    expect(result.current.asking).toBeNull();
    act(() => result.current.ask());
    await waitFor(() => expect(result.current.asking).not.toBeNull());
    act(() => result.current.reset('page'));
    expect(result.current.said).toBe('Crop reset on 2 pages.');
  });

  it('offers nothing outside Editing, and opens nothing on a page that is not there', async () => {
    const { ready, pageBoxes } = readyOf();
    const { result } = crops(ready, { editing: false });
    expect(result.current.actions).toEqual({});
    act(() => result.current.ask());
    const away = crops(ready, { page: 9 });
    expect(away.result.current.actions).toEqual({});
    act(() => away.result.current.ask());
    expect(pageBoxes).not.toHaveBeenCalled();
    await act(async () => {
      expect(
        await away.result.current.crop({
          margins: NO_MARGINS,
          white: false,
          kind: 'crop',
          scope: 'page',
        }),
      ).toBeNull();
    });
    act(() => away.result.current.reset('page'));
  });

  it('asks Editing’s question first on a signed file; Edit anyway opens Crop pages, Cancel does not', async () => {
    const { doc, ready } = readyOf();
    PdfCertifiedChanges.hold(doc, null, 1);
    const { result } = crops(ready);
    act(() => result.current.ask());
    expect(result.current.invalidating).not.toBeNull();
    act(() => result.current.cancel());
    expect(result.current.invalidating).toBeNull();
    act(() => result.current.editAnyway());
    act(() => result.current.ask());
    act(() => result.current.editAnyway());
    await waitFor(() => expect(result.current.asking).not.toBeNull());
    act(() => result.current.cancel());
    expect(result.current.asking).toBeNull();
  });
});

/** A key pressed on the pages, as React hands it. */
const key = (k: string, mods: Partial<Record<'shiftKey' | 'metaKey', boolean>> = {}) => {
  const preventDefault = vi.fn();
  return {
    event: {
      key: k,
      ctrlKey: false,
      altKey: false,
      metaKey: false,
      shiftKey: false,
      ...mods,
      preventDefault,
    } as never,
    preventDefault,
  };
};

// organising-pages.md "Rotating, cropping and resizing": The Crop tool.
describe('the Crop tool', () => {
  it('is taken in hand by C and put down by C again or Escape, said politely and logged', () => {
    const { ready } = readyOf();
    const { result } = crops(ready);
    const c = key('c');
    act(() => {
      expect(result.current.onKey(c.event)).toBe(true);
    });
    expect(c.preventDefault).toHaveBeenCalled();
    expect(result.current.cropping?.tool.inHand()).toBe(true);
    expect(result.current.toolSaid).toBe('Drag a box on a page to crop it.');
    expect(debugLog).toHaveBeenCalledWith('[pdf] crop-tool in-hand=true');
    act(() => {
      expect(result.current.onKey(key('C').event)).toBe(true);
    });
    expect(result.current.toolSaid).toBe('');
    act(() => {
      result.current.onKey(key('c').event);
    });
    act(() => {
      expect(result.current.onKey(key('Escape').event)).toBe(true);
    });
    expect(result.current.cropping?.tool.inHand()).toBe(false);
    // Escape with the tool down, another key, or C with a modifier, is left to others.
    expect(result.current.onKey(key('Escape').event)).toBe(false);
    expect(result.current.onKey(key('x').event)).toBe(false);
    expect(result.current.onKey(key('c', { metaKey: true }).event)).toBe(false);
  });

  it('is offered only in Editing, and put down on leaving it', () => {
    const { ready } = readyOf();
    const { result, rerender } = renderHook(
      ({ editing }) => usePdfPageCrops({ ready, editing, page: 0 }),
      { initialProps: { editing: true } },
    );
    act(() => {
      result.current.onKey(key('c').event);
    });
    const tool = result.current.cropping!.tool;
    rerender({ editing: false });
    expect(tool.inHand()).toBe(false);
    expect(result.current.cropping).toBeNull();
    expect(result.current.onKey(key('c').event)).toBe(false);
  });

  it('opens Crop pages on the page a box is drawn on, its margins the box’s, and puts the tool down', async () => {
    const { ready } = readyOf();
    const { result } = crops(ready, { chosen: [NAMES[2]!] });
    act(() => {
      result.current.onKey(key('c').event);
    });
    // Drawn from its top right to its bottom left: the box is the same.
    act(() => result.current.cropping!.onDraw(1, [600 - 5 * MM, 800 - 30 * MM, 20 * MM, 10 * MM]));
    expect(result.current.cropping?.tool.inHand()).toBe(false);
    await waitFor(() => expect(result.current.asking).not.toBeNull());
    expect(result.current.asking).toMatchObject({ page: 1, chosen: [] });
    const fill = result.current.asking!.fills.crop;
    expect([fill.top, fill.bottom, fill.left, fill.right]).toEqual([30, 10, 20, 5]);
  });

  it('opens nothing for a box too small, and asks Editing’s question first on a signed file', async () => {
    const { doc, ready, pageBoxes } = readyOf();
    const { result } = crops(ready);
    act(() => result.current.cropping!.onDraw(0, [10, 10, 11, 200]));
    expect(pageBoxes).not.toHaveBeenCalled();
    PdfCertifiedChanges.hold(doc, null, 1);
    act(() => result.current.cropping!.onDraw(0, [10, 10, 300, 200]));
    expect(result.current.invalidating).not.toBeNull();
    act(() => result.current.editAnyway());
    await waitFor(() => expect(result.current.asking?.fills.crop.left).toBeCloseTo(3.5, 1));
  });
});
