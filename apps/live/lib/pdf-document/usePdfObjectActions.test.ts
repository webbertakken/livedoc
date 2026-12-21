// @vitest-environment jsdom
import { act, renderHook } from '@testing-library/react';
import { describe, expect, it, vi } from 'vitest';
import type { ObjectPlace, PageObject } from '@livedoc/pdf-documents';
import { CROP_PICTURE, EDIT_OBJECTS } from './pdf-menus';
import { PdfObjectSelection } from './pdf-object-selection';
import { PdfTextBoxTool } from './pdf-text-box-tool';
import { usePdfObjectActions } from './usePdfObjectActions';
import { objectKey } from './usePdfObjectEdits';

// objects.md "Selecting", "Placing": the Object tool taken in hand and put down, the Text box tool put down as it is
// taken; with an object selected, Format > Flip and Rotate change it, and Format > Crop puts a picture into cropping;
// outside Editing nothing is offered.

const PICTURE: PageObject = { name: 'o:4', kind: 'picture', bounds: [0, 0, 100, 50] };

function setUp(places: ReadonlyMap<string, ObjectPlace> = new Map()) {
  const edits = {
    tool: PdfTextBoxTool.create(),
    selection: PdfObjectSelection.create(),
    cropping: PdfTextBoxTool.create(),
    places,
    place: vi.fn(() => true),
  };
  const text = { tool: PdfTextBoxTool.create(), settle: vi.fn() };
  const view = renderHook((editing: boolean) => usePdfObjectActions(edits, text, editing), {
    initialProps: true,
  });
  return { edits, text, view };
}

describe('the Object tool’s actions', () => {
  it('takes the tool in hand, putting the Text box tool down, and puts it down again', () => {
    const { edits, text, view } = setUp();
    act(() => text.tool.set(true));
    act(() => view.result.current[EDIT_OBJECTS]!.run());
    expect(edits.tool.inHand()).toBe(true);
    expect(text.tool.inHand()).toBe(false);
    expect(text.settle).toHaveBeenCalled();
    expect(view.result.current[EDIT_OBJECTS]?.checked).toBe(true);
    act(() => view.result.current[EDIT_OBJECTS]!.run());
    expect(edits.tool.inHand()).toBe(false);
  });

  it('puts the tool down on Escape and as Editing is left, letting the object go', () => {
    const { edits, view } = setUp();
    act(() => edits.tool.set(true));
    act(() => edits.selection.set({ page: 0, object: PICTURE }));
    act(() => {
      window.dispatchEvent(new KeyboardEvent('keydown', { key: 'Escape' }));
    });
    expect(edits.tool.inHand()).toBe(false);
    expect(edits.selection.get()).toBeNull();
    act(() => edits.tool.set(true));
    view.rerender(false);
    expect(edits.tool.inHand()).toBe(false);
    expect(view.result.current).toEqual({});
  });

  it('flips and turns the selected object, from its place now', () => {
    const { edits, view } = setUp(new Map([[objectKey(2, 'o:4'), { turn: 90 }]]));
    expect(view.result.current['flip-horizontally']).toBeUndefined();
    act(() => edits.tool.set(true));
    act(() => edits.selection.set({ page: 2, object: PICTURE }));
    act(() => view.result.current['flip-vertically']!.run());
    expect(edits.place).toHaveBeenLastCalledWith(2, PICTURE, { turn: 90, flipY: true }, 'flipped');
    act(() => view.result.current['rotate-clockwise']!.run());
    expect(edits.place).toHaveBeenLastCalledWith(2, PICTURE, {}, 'rotated');
    act(() => view.result.current['rotate-counterclockwise']!.run());
    expect(edits.place).toHaveBeenLastCalledWith(2, PICTURE, { turn: 180 }, 'rotated');
  });

  it('puts a picture into cropping and out, ended by Escape and by another selection', () => {
    const { edits, view } = setUp();
    act(() => edits.tool.set(true));
    act(() => edits.selection.set({ page: 0, object: { ...PICTURE, kind: 'shape' } }));
    expect(view.result.current[CROP_PICTURE]).toBeUndefined();
    act(() => edits.selection.set({ page: 1, object: PICTURE }));
    act(() => view.result.current[CROP_PICTURE]!.run());
    expect(edits.cropping.inHand()).toBe(true);
    expect(view.result.current[CROP_PICTURE]?.checked).toBe(true);
    act(() => view.result.current[CROP_PICTURE]!.run());
    expect(edits.cropping.inHand()).toBe(false);
    act(() => view.result.current[CROP_PICTURE]!.run());
    expect(edits.cropping.inHand()).toBe(true);
    act(() => {
      document.body.dispatchEvent(
        new KeyboardEvent('keydown', { key: 'Escape', bubbles: true, cancelable: true }),
      );
    });
    // Escape ends cropping; the tool stays in hand.
    expect(edits.cropping.inHand()).toBe(false);
    expect(edits.tool.inHand()).toBe(true);
    act(() => view.result.current[CROP_PICTURE]!.run());
    act(() => edits.selection.set({ page: 2, object: PICTURE }));
    expect(edits.cropping.inHand()).toBe(false);
  });
});
