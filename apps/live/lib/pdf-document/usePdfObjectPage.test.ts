// @vitest-environment jsdom
import { act, renderHook, waitFor } from '@testing-library/react';
import { describe, expect, it, vi } from 'vitest';
import type { PageMatrix, PageObject, PageObjects } from '@livedoc/pdf-documents';
import { PdfObjectSelection } from './pdf-object-selection';
import { PdfTextBoxTool } from './pdf-text-box-tool';
import { usePdfObjectPage } from './usePdfObjectPage';

// objects.md "Arranging": the page selected on, read once for Order and Align: its own objects, how many objects its
// content holds, and its box as drawn. Only in Editing, with the tool in hand.

const SHAPE: PageObject = { name: 'o:2', kind: 'shape', bounds: [0, 0, 10, 10] };
const READ: PageObjects = { objects: [SHAPE], cut: false, count: 7 };
// A letter page drawn upright at one view unit a point.
const MATRIX: PageMatrix = [1, 0, 0, -1, 0, 792];
const PAGES = [
  { width: 612, height: 792 },
  { width: 612, height: 792 },
];

function setUp() {
  const edits = { tool: PdfTextBoxTool.create(), selection: PdfObjectSelection.create() };
  const engine = {
    pageObjects: vi.fn(async () => READ),
    pageMatrix: vi.fn(async () => MATRIX),
  };
  const view = renderHook((editing: boolean) => usePdfObjectPage(edits, engine, PAGES, editing), {
    initialProps: true,
  });
  return { edits, engine, view };
}

describe('usePdfObjectPage', () => {
  it('reads the page selected on once, with the tool in hand in Editing', async () => {
    const { edits, engine, view } = setUp();
    act(() => edits.selection.set({ page: 1, object: SHAPE }));
    expect(view.result.current).toBeNull();
    expect(engine.pageObjects).not.toHaveBeenCalled();
    act(() => edits.tool.set(true));
    await waitFor(() =>
      expect(view.result.current).toEqual({
        page: 1,
        names: ['o:2'],
        count: 7,
        box: [0, 0, 612, 792],
      }),
    );
    act(() => edits.selection.set(PdfObjectSelection.of(1, [SHAPE, { ...SHAPE, name: 'o:3' }])));
    expect(engine.pageObjects).toHaveBeenCalledTimes(1);
    view.rerender(false);
    expect(view.result.current).toBeNull();
  });

  it('logs a page that is not read, and offers none', async () => {
    const { edits, engine, view } = setUp();
    engine.pageObjects.mockRejectedValueOnce(new Error('gone'));
    act(() => edits.tool.set(true));
    act(() => edits.selection.set({ page: 0, object: SHAPE }));
    await waitFor(() => expect(engine.pageObjects).toHaveBeenCalledWith(0));
    expect(view.result.current).toBeNull();
  });
});
