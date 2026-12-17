// @vitest-environment jsdom
import { act, renderHook, waitFor } from '@testing-library/react';
import { describe, expect, it, vi } from 'vitest';
import {
  PdfChange,
  PdfLiveChanges,
  type ObjectEdit,
  type PageName,
  type PageObject,
} from '@livedoc/pdf-documents';
import { pdfUndo } from './pdf-undo';
import { objectKey, usePdfObjectEdits, type PdfObjectLive } from './usePdfObjectEdits';

vi.mock('@/lib/telemetry', () => ({ track: vi.fn() }));
const { track } = await import('@/lib/telemetry');

// objects.md "Placing", "Together": every object's edit the live changes hold is told to the engine and drawn again on
// its page; a place or a deletion is one live change and one step of undo, counted; a session that may not change
// page content writes nothing.

const PAGES: { name: PageName }[] = [{ name: 'p:3' }, { name: 'p:9' }];
const PICTURE: PageObject = { index: 4, kind: 'picture', bounds: [0, 0, 100, 50] };
const SHAPE: PageObject = { index: 2, kind: 'shape', bounds: [0, 0, 10, 10] };

function liveOf() {
  const doc = PdfLiveChanges.load();
  const told: (readonly ObjectEdit[])[] = [];
  const undo = pdfUndo(doc);
  const live: PdfObjectLive = {
    engine: {
      showObjectEdits: async (edits) => {
        told.push(edits);
      },
    },
    binding: { doc },
    pages: PAGES,
    undo,
  };
  return { doc, told, live, undo };
}

describe('the objects’ edits', () => {
  it('places an object as one step of undo, tells the engine and draws its page again', async () => {
    const { doc, told, live, undo } = liveOf();
    const view = renderHook(() => usePdfObjectEdits(live, true));
    act(() => {
      expect(view.result.current.place(1, PICTURE, { moveX: 5 }, 'moved')).toBe(true);
    });
    expect(PdfLiveChanges.objectEdits(doc)).toEqual([
      { page: 'p:9', object: 'o:4', place: { moveX: 5 } },
    ]);
    await waitFor(() => expect(view.result.current.drawings.get(1)).toBe(1));
    expect(told.at(-1)).toEqual([{ page: 1, object: 4, place: { moveX: 5 } }]);
    expect(view.result.current.places.get(objectKey(1, 4))).toEqual({ moveX: 5 });
    expect(view.result.current.drawings.has(0)).toBe(false);
    expect(track).toHaveBeenCalledWith('Pdf', 'Changed', 'Object.Moved');
    // A later change sets only what differs: a turn keeps the move another made.
    act(() => {
      view.result.current.place(1, PICTURE, { moveX: 5, turn: 90 }, 'rotated');
    });
    expect(doc.getMap('objects').toJSON()).toEqual({
      'p:9/o:4': { kind: 'object', moveX: 5, turn: 90 },
    });
    act(() => undo.undo());
    expect(PdfLiveChanges.objectEdits(doc)[0]!.place).toEqual({ moveX: 5 });
  });

  it('deletes an object, counted by what it is, letting it go where selected', async () => {
    const { doc, live } = liveOf();
    const view = renderHook(() => usePdfObjectEdits(live, true));
    act(() => view.result.current.selection.set({ page: 0, object: SHAPE }));
    act(() => view.result.current.remove(0, SHAPE));
    expect(PdfLiveChanges.objectEdits(doc)).toEqual([{ page: 'p:3', object: 'o:2', place: null }]);
    await waitFor(() => expect(view.result.current.removed.has(objectKey(0, 2))).toBe(true));
    expect(view.result.current.selection.get()).toBeNull();
    expect(track).toHaveBeenCalledWith('Pdf', 'Deleted', 'Shape');
  });

  it('draws what another person changed as it lands', async () => {
    const { doc, told, live } = liveOf();
    const view = renderHook(() => usePdfObjectEdits(live, true));
    act(() => {
      PdfChange.apply(doc, PdfChange.placeObject('p:3', 'o:1', null, { flipX: true })!);
    });
    await waitFor(() => expect(view.result.current.drawings.get(0)).toBe(1));
    expect(told.at(-1)).toEqual([{ page: 0, object: 1, place: { flipX: true } }]);
  });

  it('writes nothing where page content may not change, nor a place that changes nothing', () => {
    const { doc, live } = liveOf();
    const view = renderHook(() => usePdfObjectEdits(live, false));
    act(() => {
      expect(view.result.current.place(0, PICTURE, { moveX: 5 }, 'moved')).toBe(false);
      view.result.current.remove(0, PICTURE);
    });
    expect(PdfLiveChanges.isEmpty(doc)).toBe(true);
    const writable = renderHook(() => usePdfObjectEdits(live, true));
    act(() => {
      expect(writable.result.current.place(0, PICTURE, {}, 'moved')).toBe(false);
    });
  });
});
