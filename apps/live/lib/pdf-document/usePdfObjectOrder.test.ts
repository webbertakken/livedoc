// @vitest-environment jsdom
import { act, renderHook } from '@testing-library/react';
import { describe, expect, it, vi } from 'vitest';
import type { PageObject } from '@livedoc/pdf-documents';
import { PdfObjectSelection } from './pdf-object-selection';
import { objectKey } from './usePdfObjectEdits';
import { orderedObjects, usePdfObjectOrder } from './usePdfObjectOrder';
import type { PdfObjectPage } from './usePdfObjectPage';

// objects.md "Arranging": The steps. Format > Arrange gives what is selected the ranks its step puts them at among the
// page's pictures and shapes, several moved as one, dimmed where they already stand there; before the page is read,
// or with nothing selected on it, nothing is offered.

const SHAPE: PageObject = { name: 'o:2', kind: 'shape', bounds: [0, 0, 10, 10] };
const ADDED: PageObject = { name: 'n:a', kind: 'shape', bounds: [0, 0, 10, 10] };
/** Page 2, of ten objects: a shape at 2 and a picture at 5 among them. */
const READ: PdfObjectPage = { page: 1, names: ['o:2', 'o:5'], count: 10, box: [0, 0, 612, 792] };

function setUp(
  read: PdfObjectPage | null = READ,
  {
    orders = new Map<string, number>(),
    added = new Map<number, readonly PageObject[]>(),
  }: {
    orders?: ReadonlyMap<string, number>;
    added?: ReadonlyMap<number, readonly PageObject[]>;
  } = {},
) {
  const edits = {
    selection: PdfObjectSelection.create(),
    removed: new Set<string>(),
    added,
    orders,
    orderEach: vi.fn(() => true),
  };
  const view = renderHook(() => usePdfObjectOrder(edits, read));
  return { edits, view };
}

describe('Format > Arrange on what is selected', () => {
  it('offers nothing with nothing selected on the page read, or before it is read', () => {
    const { edits, view } = setUp();
    expect(view.result.current).toEqual({});
    act(() => edits.selection.set({ page: 0, object: SHAPE }));
    expect(view.result.current).toEqual({});
    const unread = setUp(null);
    act(() => unread.edits.selection.set({ page: 1, object: SHAPE }));
    expect(unread.view.result.current).toEqual({});
  });

  it('brings the object forward and to front, dimming what would change nothing', () => {
    const { edits, view } = setUp();
    act(() => edits.selection.set({ page: 1, object: SHAPE }));
    act(() => view.result.current['arrange-bring-forward']!.run());
    expect(edits.orderEach).toHaveBeenLastCalledWith(1, [{ object: SHAPE, order: 5.5 }]);
    act(() => view.result.current['arrange-bring-to-front']!.run());
    expect(edits.orderEach).toHaveBeenLastCalledWith(1, [{ object: SHAPE, order: 10 }]);
    // The lowest of the page's pictures and shapes: backward is dimmed, back still sends it below the content.
    expect(view.result.current['arrange-send-backward']).toMatchObject({ disabled: true });
    expect(view.result.current['arrange-send-to-back']).toMatchObject({ disabled: false });
    act(() => view.result.current['arrange-send-backward']!.run());
    expect(edits.orderEach).toHaveBeenCalledTimes(2);
  });

  it('ranks an object added from the page’s count on, and reckons with every order', () => {
    const { edits, view } = setUp(READ, {
      added: new Map([[1, [ADDED]]]),
      orders: new Map([[objectKey(1, 'o:5'), -1]]),
    });
    act(() => edits.selection.set({ page: 1, object: ADDED }));
    expect(view.result.current['arrange-bring-to-front']).toMatchObject({ disabled: true });
    act(() => view.result.current['arrange-send-backward']!.run());
    expect(edits.orderEach).toHaveBeenLastCalledWith(1, [{ object: ADDED, order: 1.5 }]);
  });

  it('moves several as one, their own order kept', () => {
    const { edits, view } = setUp(READ, { added: new Map([[1, [ADDED]]]) });
    act(() => edits.selection.set(PdfObjectSelection.of(1, [ADDED, SHAPE])));
    act(() => view.result.current['arrange-send-to-back']!.run());
    expect(edits.orderEach).toHaveBeenLastCalledWith(1, [
      { object: ADDED, order: -1 },
      { object: SHAPE, order: -2 },
    ]);
  });
});

describe('orderedObjects', () => {
  it('leaves the deleted out and ranks the added after the page’s count', () => {
    const ranked = orderedObjects(
      {
        removed: new Set([objectKey(0, 'o:5')]),
        added: new Map([[0, [ADDED]]]),
        orders: new Map([[objectKey(0, 'n:a'), -3]]),
      },
      { page: 0, names: ['o:2', 'o:5'], count: 10 },
    );
    expect(ranked).toEqual([
      { name: 'o:2', own: 2 },
      { name: 'n:a', own: 10, order: -3 },
    ]);
  });
});
