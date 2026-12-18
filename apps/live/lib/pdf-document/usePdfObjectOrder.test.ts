// @vitest-environment jsdom
import { act, renderHook, waitFor } from '@testing-library/react';
import { describe, expect, it, vi } from 'vitest';
import type { PageObject, PageObjects } from '@livedoc/pdf-documents';
import { PdfObjectSelection } from './pdf-object-selection';
import { PdfTextBoxTool } from './pdf-text-box-tool';
import { objectKey } from './usePdfObjectEdits';
import { ARRANGE_ITEMS, orderedObjects, usePdfObjectOrder } from './usePdfObjectOrder';

// objects.md "Arranging": The steps. Format > Arrange gives the object selected the rank its step puts it at among the
// page's pictures and shapes, dimmed where it already stands there; outside Editing, or with nothing selected,
// nothing is offered.

const SHAPE: PageObject = { name: 'o:2', kind: 'shape', bounds: [0, 0, 10, 10] };
const PICTURE: PageObject = { name: 'o:5', kind: 'picture', bounds: [0, 0, 10, 10] };
const ADDED: PageObject = { name: 'n:a', kind: 'shape', bounds: [0, 0, 10, 10] };
/** A page of ten objects: a shape at 2 and a picture at 5 among them. */
const READ: PageObjects = { objects: [SHAPE, PICTURE], cut: false, count: 10 };

function setUp({
  orders = new Map<string, number>(),
  added = new Map<number, readonly PageObject[]>(),
}: {
  orders?: ReadonlyMap<string, number>;
  added?: ReadonlyMap<number, readonly PageObject[]>;
} = {}) {
  const edits = {
    tool: PdfTextBoxTool.create(),
    selection: PdfObjectSelection.create(),
    removed: new Set<string>(),
    added,
    orders,
    order: vi.fn(() => true),
  };
  const engine = { pageObjects: vi.fn(async () => READ) };
  const view = renderHook((editing: boolean) => usePdfObjectOrder(edits, engine, editing), {
    initialProps: true,
  });
  return { edits, engine, view };
}

describe('Format > Arrange on the object selected', () => {
  it('offers nothing until an object is selected with the tool in hand', () => {
    const { edits, engine, view } = setUp();
    expect(view.result.current).toEqual({});
    act(() => edits.selection.set({ page: 1, object: SHAPE }));
    expect(view.result.current).toEqual({});
    expect(engine.pageObjects).not.toHaveBeenCalled();
  });

  it('brings the object forward and to front, dimming what would change nothing', async () => {
    const { edits, engine, view } = setUp();
    act(() => edits.tool.set(true));
    act(() => edits.selection.set({ page: 1, object: SHAPE }));
    await waitFor(() => expect(view.result.current['arrange-bring-forward']).toBeDefined());
    expect(engine.pageObjects).toHaveBeenCalledWith(1);
    act(() => view.result.current['arrange-bring-forward']!.run());
    expect(edits.order).toHaveBeenLastCalledWith(1, SHAPE, 5.5);
    act(() => view.result.current['arrange-bring-to-front']!.run());
    expect(edits.order).toHaveBeenLastCalledWith(1, SHAPE, 10);
    // The lowest of the page's pictures and shapes: backward is dimmed, back still sends it below the content.
    expect(view.result.current['arrange-send-backward']).toMatchObject({ disabled: true });
    expect(view.result.current['arrange-send-to-back']).toMatchObject({ disabled: false });
    act(() => view.result.current['arrange-send-backward']!.run());
    expect(edits.order).toHaveBeenCalledTimes(2);
  });

  it('ranks an object added from the page’s count on, and reckons with every order', async () => {
    const { edits, view } = setUp({
      added: new Map([[1, [ADDED]]]),
      orders: new Map([[objectKey(1, 'o:5'), -1]]),
    });
    act(() => edits.tool.set(true));
    act(() => edits.selection.set({ page: 1, object: ADDED }));
    await waitFor(() => expect(view.result.current['arrange-send-backward']).toBeDefined());
    expect(view.result.current['arrange-bring-to-front']).toMatchObject({ disabled: true });
    act(() => view.result.current['arrange-send-backward']!.run());
    expect(edits.order).toHaveBeenLastCalledWith(1, ADDED, 1.5);
  });

  it('offers nothing outside Editing', async () => {
    const { edits, view } = setUp();
    act(() => edits.tool.set(true));
    act(() => edits.selection.set({ page: 1, object: SHAPE }));
    await waitFor(() =>
      expect(Object.keys(view.result.current)).toEqual(Object.keys(ARRANGE_ITEMS)),
    );
    view.rerender(false);
    expect(view.result.current).toEqual({});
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
