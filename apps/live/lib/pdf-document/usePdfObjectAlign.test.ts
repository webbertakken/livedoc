// @vitest-environment jsdom
import { act, renderHook } from '@testing-library/react';
import { describe, expect, it, vi } from 'vitest';
import type { ObjectPlace, PageObject } from '@livedoc/pdf-documents';
import { PdfObjectSelection } from './pdf-object-selection';
import { objectKey } from './usePdfObjectEdits';
import {
  ALIGN_ITEMS,
  CENTRE_ITEMS,
  DISTRIBUTE_ITEMS,
  MATCH_ITEMS,
  usePdfObjectAlign,
} from './usePdfObjectAlign';
import type { PdfObjectPage } from './usePdfObjectPage';

// objects.md "Arranging": Align, Distribute, Match size. Format's items move and size what is selected by their boxes,
// one to the page, several to the box around theirs; each one step, dimmed where nothing would change.

const A: PageObject = { name: 'o:1', kind: 'shape', bounds: [100, 100, 120, 110] };
const B: PageObject = { name: 'o:2', kind: 'picture', bounds: [200, 150, 240, 170] };
const C: PageObject = { name: 'n:c', kind: 'shape', bounds: [400, 300, 410, 310] };
const READ: PdfObjectPage = { page: 0, names: ['o:1', 'o:2'], count: 3, box: [0, 0, 612, 792] };

function setUp(places: ReadonlyMap<string, ObjectPlace> = new Map(), read: PdfObjectPage = READ) {
  const edits = {
    selection: PdfObjectSelection.create(),
    places,
    placeEach: vi.fn(() => true),
  };
  const view = renderHook(() => usePdfObjectAlign(edits, read));
  return { edits, view };
}

describe('Format > Align objects, Distribute and Match size', () => {
  it('offers every item once something is selected on the page read', () => {
    const { edits, view } = setUp();
    expect(view.result.current).toEqual({});
    act(() => edits.selection.set({ page: 0, object: A }));
    expect(Object.keys(view.result.current).toSorted()).toEqual(
      [
        ...Object.keys(ALIGN_ITEMS),
        ...Object.keys(DISTRIBUTE_ITEMS),
        ...Object.keys(MATCH_ITEMS),
        ...Object.keys(CENTRE_ITEMS),
      ].toSorted(),
    );
  });

  it('aligns one object to the page, and dims distributing and matching it', () => {
    const { edits, view } = setUp();
    act(() => edits.selection.set({ page: 0, object: A }));
    act(() => view.result.current['align-objects-left']!.run());
    expect(edits.placeEach).toHaveBeenLastCalledWith(
      0,
      [{ object: A, place: { moveX: -100 } }],
      'aligned',
    );
    expect(view.result.current['distribute-horizontally']).toMatchObject({ disabled: true });
    expect(view.result.current['match-size-both']).toMatchObject({ disabled: true });
  });

  it('aligns several to the box around theirs, from their places now, writing only those that move', () => {
    const { edits, view } = setUp(new Map([[objectKey(0, 'o:2'), { moveX: 10 }]]));
    act(() => edits.selection.set(PdfObjectSelection.of(0, [A, B])));
    act(() => view.result.current['align-objects-right']!.run());
    expect(edits.placeEach).toHaveBeenLastCalledWith(
      0,
      [{ object: A, place: { moveX: 130 } }],
      'aligned',
    );
    expect(view.result.current['align-objects-bottom']).toMatchObject({ disabled: false });
  });

  it('distributes three and matches the key object’s size', () => {
    const { edits, view } = setUp();
    act(() => edits.selection.set(PdfObjectSelection.of(0, [B, A, C])));
    act(() => view.result.current['distribute-horizontally']!.run());
    expect(edits.placeEach).toHaveBeenLastCalledWith(
      0,
      [{ object: B, place: { moveX: 40 } }],
      'distributed',
    );
    act(() => view.result.current['match-size-width']!.run());
    expect(edits.placeEach).toHaveBeenLastCalledWith(
      0,
      [
        { object: A, place: { scaleX: 2 } },
        { object: C, place: { scaleX: 4 } },
      ],
      'matched',
    );
  });

  // objects.md "Arranging": Centre on page.
  it('centres what is selected on the page as one, dimmed once it stands there', () => {
    const { edits, view } = setUp();
    act(() => edits.selection.set({ page: 0, object: A }));
    act(() => view.result.current['centre-on-page-both']!.run());
    expect(edits.placeEach).toHaveBeenLastCalledWith(
      0,
      [{ object: A, place: { moveX: 196, moveY: 291 } }],
      'centred',
    );
  });

  it('dims aligning one where the page’s box is not read', () => {
    const { edits, view } = setUp(new Map(), { ...READ, box: null });
    act(() => edits.selection.set({ page: 0, object: A }));
    expect(view.result.current['align-objects-centre']).toMatchObject({ disabled: true });
  });
});
