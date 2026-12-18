// @vitest-environment jsdom
import { act, renderHook, waitFor } from '@testing-library/react';
import { describe, expect, it, vi } from 'vitest';
import {
  AddedShape,
  PdfChange,
  PdfLiveChanges,
  type AddedObjectEdit,
  type ObjectEdit,
  type StampPicture,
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
const PICTURE: PageObject = { name: 'o:4', kind: 'picture', bounds: [0, 0, 100, 50] };
const SHAPE: PageObject = { name: 'o:2', kind: 'shape', bounds: [0, 0, 10, 10] };

function liveOf() {
  const doc = PdfLiveChanges.load();
  const told: (readonly ObjectEdit[])[] = [];
  const added: (readonly AddedObjectEdit[] | undefined)[] = [];
  const handed: (ReadonlyMap<string, Uint8Array> | undefined)[] = [];
  const undo = pdfUndo(doc);
  const live: PdfObjectLive = {
    engine: {
      showObjectEdits: async (edits, pictures, bytes) => {
        told.push(edits);
        added.push(pictures);
        handed.push(bytes);
      },
    },
    binding: { doc },
    pages: PAGES,
    undo,
  };
  return { doc, told, added, handed, live, undo };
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
    expect(view.result.current.places.get(objectKey(1, 'o:4'))).toEqual({ moveX: 5 });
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
    await waitFor(() => expect(view.result.current.removed.has(objectKey(0, 'o:2'))).toBe(true));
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

// objects.md "Pictures": a picture added, described and replaced, each one step of undo; its bytes read once a key and
// handed to the engine only when the pictures named change.
describe('the pictures’ edits', () => {
  const GREEN: StampPicture = {
    key: 'a'.repeat(64) as StampPicture['key'],
    type: 'png',
    width: 4,
    height: 2,
  };
  const BLUE: StampPicture = {
    key: 'b'.repeat(64) as StampPicture['key'],
    type: 'jpeg',
    width: 4,
    height: 2,
  };
  const BYTES = new Uint8Array([1, 2, 3]);

  it('adds a picture selected with the tool in hand, drawn from its bytes, and takes it back', async () => {
    const { doc, added, handed, live, undo } = liveOf();
    const read = vi.fn(async () => new Uint8Array(BYTES));
    const view = renderHook(() => usePdfObjectEdits(live, true, read));
    let object: PageObject | null = null;
    act(() => {
      object = view.result.current.add(1, GREEN, [10, 20, 110, 70], 'Drop');
    });
    expect(object).toMatchObject({ kind: 'picture', bounds: [10, 20, 110, 70] });
    expect(PdfLiveChanges.addedPictures(doc)).toEqual([
      { page: 'p:9', name: object!.name, picture: GREEN, box: [10, 20, 110, 70], place: {} },
    ]);
    expect(view.result.current.tool.inHand()).toBe(true);
    expect(view.result.current.selection.get()).toEqual({ page: 1, object });
    expect(track).toHaveBeenCalledWith('Pdf', 'Added', 'PictureDropped');
    await waitFor(() => expect(view.result.current.drawings.get(1)).toBe(1));
    expect(view.result.current.added.get(1)).toEqual([object]);
    expect(added.at(-1)).toEqual([
      { page: 1, name: object!.name, picture: GREEN, box: [10, 20, 110, 70], place: {} },
    ]);
    expect(handed.at(-1)).toEqual(new Map([[GREEN.key, BYTES]]));
    // Moved, the same picture: its bytes are not handed again.
    act(() => {
      view.result.current.place(1, object!, { moveX: 3 }, 'moved');
    });
    await waitFor(() => expect(view.result.current.drawings.get(1)).toBe(2));
    expect(handed.at(-1)).toBeUndefined();
    expect(read).toHaveBeenCalledTimes(1);
    act(() => view.result.current.remove(1, object!));
    expect(PdfLiveChanges.addedPictures(doc)).toEqual([]);
    expect(track).toHaveBeenCalledWith('Pdf', 'Deleted', 'Picture');
    act(() => undo.undo());
    expect(PdfLiveChanges.addedPictures(doc)).toHaveLength(1);
  });

  it('describes and replaces a picture of the file, each one step of undo', async () => {
    const { doc, live, undo } = liveOf();
    const view = renderHook(() => usePdfObjectEdits(live, true, async () => BYTES));
    act(() => {
      expect(view.result.current.describe(1, PICTURE, 'A chart')).toBe(true);
      expect(view.result.current.describe(1, PICTURE, 'A chart')).toBe(false);
      expect(view.result.current.replace(1, PICTURE, BLUE)).toBe(true);
    });
    expect(PdfLiveChanges.objectEdits(doc)).toEqual([
      { page: 'p:9', object: 'o:4', place: {}, alt: 'A chart', picture: BLUE },
    ]);
    await waitFor(() => expect(view.result.current.alts.get(objectKey(1, 'o:4'))).toBe('A chart'));
    expect(view.result.current.pictures.get(objectKey(1, 'o:4'))).toEqual(BLUE);
    expect(track).toHaveBeenCalledWith('Pdf', 'Changed', 'AltText');
    expect(track).toHaveBeenCalledWith('Pdf', 'Changed', 'Object.Replaced');
    act(() => undo.undo());
    expect(PdfLiveChanges.objectEdits(doc)[0]).not.toHaveProperty('picture');
    act(() => {
      view.result.current.describe(1, PICTURE, '');
    });
    expect(PdfLiveChanges.objectEdits(doc)[0]).not.toHaveProperty('alt');
  });

  // objects.md "Shapes": Restyle, A restyle.
  it('restyles a shape as one step of undo, held for the page', async () => {
    const { doc, live, undo } = liveOf();
    const view = renderHook(() => usePdfObjectEdits(live, true));
    const shape = { ...PICTURE, kind: 'shape' as const };
    act(() => {
      expect(view.result.current.restyle(1, shape, { fill: 'none' })).toBe(true);
      expect(view.result.current.restyle(1, shape, { fill: 'none' })).toBe(false);
    });
    expect(PdfLiveChanges.objectEdits(doc)).toEqual([
      { page: 'p:9', object: 'o:4', place: {}, restyle: { fill: 'none' } },
    ]);
    await waitFor(() =>
      expect(view.result.current.restyles.get(objectKey(1, 'o:4'))).toEqual({ fill: 'none' }),
    );
    expect(track).toHaveBeenCalledWith('Pdf', 'Changed', 'Object.Restyled');
    act(() => undo.undo());
    expect(PdfLiveChanges.objectEdits(doc)).toEqual([]);
  });

  // objects.md "Selecting": With several selected; "Arranging": Align.
  it('places and deletes several as one step of undo each, letting the deleted go', async () => {
    const { doc, live, undo } = liveOf();
    const view = renderHook(() => usePdfObjectEdits(live, true));
    act(() => {
      const placed = [
        { object: PICTURE, place: { moveX: 5 } },
        { object: SHAPE, place: { moveX: 5 } },
      ];
      expect(view.result.current.placeEach(1, placed, 'aligned')).toBe(true);
    });
    expect(PdfLiveChanges.objectEdits(doc)).toHaveLength(2);
    expect(track).toHaveBeenCalledWith('Pdf', 'Changed', 'Object.Aligned');
    act(() => undo.undo());
    expect(PdfLiveChanges.objectEdits(doc)).toEqual([]);
    act(() =>
      view.result.current.selection.set({ page: 1, object: PICTURE, objects: [PICTURE, SHAPE] }),
    );
    act(() => view.result.current.removeEach(1, [SHAPE]));
    expect(PdfLiveChanges.objectEdits(doc)).toEqual([{ page: 'p:9', object: 'o:2', place: null }]);
    expect(view.result.current.selection.get()).toEqual({ page: 1, object: PICTURE });
    act(() => view.result.current.removeEach(1, [PICTURE]));
    expect(view.result.current.selection.get()).toBeNull();
    act(() => undo.undo());
    act(() => undo.undo());
    expect(PdfLiveChanges.objectEdits(doc)).toEqual([]);
    expect(view.result.current.placeEach(1, [], 'matched')).toBe(false);
  });

  // objects.md "Arranging": A rank, The steps.
  it('orders an object of the file and one added as one step of undo each, held for the page', async () => {
    const { doc, live, undo } = liveOf();
    const view = renderHook(() => usePdfObjectEdits(live, true));
    act(() => {
      expect(view.result.current.orderEach(1, [{ object: PICTURE, order: -1 }])).toBe(true);
      expect(view.result.current.orderEach(1, [{ object: PICTURE, order: -1 }])).toBe(false);
    });
    expect(PdfLiveChanges.objectEdits(doc)).toEqual([
      { page: 'p:9', object: 'o:4', place: {}, order: -1 },
    ]);
    await waitFor(() => expect(view.result.current.orders.get(objectKey(1, 'o:4'))).toBe(-1));
    expect(track).toHaveBeenCalledWith('Pdf', 'Changed', 'Object.Arranged');
    const entry = AddedShape.of('line', { kind: 'line', line: [0, 0, 10, 10], width: 1 }, {})!;
    let shape: PageObject | null = null;
    act(() => {
      shape = view.result.current.addShape(1, entry);
    });
    act(() => {
      expect(view.result.current.orderEach(1, [{ object: shape!, order: 2.5 }])).toBe(true);
    });
    await waitFor(() =>
      expect(view.result.current.orders.get(objectKey(1, shape!.name))).toBe(2.5),
    );
    act(() => undo.undo());
    expect(PdfLiveChanges.addedShapes(doc)[0]).not.toHaveProperty('order');
    act(() => undo.undo());
    act(() => undo.undo());
    expect(PdfLiveChanges.objectEdits(doc)).toEqual([]);
  });

  // objects.md "Shapes": Add, An added shape.
  it('adds a shape selected with the tool in hand, restyles it over its own look, and takes it back', async () => {
    const { doc, live, undo } = liveOf();
    const view = renderHook(() => usePdfObjectEdits(live, true));
    const entry = AddedShape.of(
      'rectangle',
      { kind: 'rectangle', rect: [100, 200, 200, 250], width: 2 },
      { stroke: '#ff0000', lineWidth: 2, opacity: 1 },
    )!;
    let shape: PageObject | null = null;
    act(() => {
      shape = view.result.current.addShape(1, entry);
    });
    expect(shape).toMatchObject({ kind: 'shape', bounds: [100, 200, 200, 250] });
    expect(view.result.current.selection.get()?.object).toEqual(shape);
    expect(view.result.current.tool.inHand()).toBe(true);
    expect(track).toHaveBeenCalledWith('Pdf', 'Added', 'Shape');
    await waitFor(() => expect(view.result.current.added.get(1)).toHaveLength(1));
    const key = objectKey(1, shape!.name);
    expect(view.result.current.restyles.get(key)).toEqual({
      stroke: '#ff0000',
      lineWidth: 2,
      opacity: 1,
    });
    act(() => {
      view.result.current.restyle(1, shape!, {
        ...view.result.current.restyles.get(key),
        fill: '#00ff00',
      });
    });
    expect(PdfLiveChanges.addedShapes(doc)[0]!.look).toEqual({
      stroke: '#ff0000',
      fill: '#00ff00',
      lineWidth: 2,
      opacity: 1,
    });
    act(() => undo.undo());
    act(() => undo.undo());
    expect(PdfLiveChanges.addedShapes(doc)).toEqual([]);
  });

  it('reads a picture again that failed to be read, the next time it is named', async () => {
    const { live, handed } = liveOf();
    const read = vi.fn().mockRejectedValueOnce(new Error('offline')).mockResolvedValue(BYTES);
    const view = renderHook(() => usePdfObjectEdits(live, true, read));
    act(() => {
      view.result.current.replace(0, PICTURE, GREEN);
    });
    await waitFor(() => expect(view.result.current.drawings.get(0)).toBe(1));
    expect(handed.at(-1)).toEqual(new Map());
    act(() => {
      view.result.current.describe(0, PICTURE, 'Now');
    });
    await waitFor(() => expect(view.result.current.drawings.get(0)).toBe(2));
    expect(handed.at(-1)).toEqual(new Map([[GREEN.key, BYTES]]));
  });
});
