// @vitest-environment jsdom
import { act, renderHook } from '@testing-library/react';
import { describe, expect, it, vi } from 'vitest';
import type { PageObject, ShapeRestyle } from '@livedoc/pdf-documents';
import { PdfObjectSelection } from './pdf-object-selection';
import { PdfTextBoxTool } from './pdf-text-box-tool';
import { FILL_COLOUR, TOOL_COLOUR } from './pdf-toolbar';
import { objectKey } from './usePdfObjectEdits';
import { usePdfShapeRestyle } from './usePdfShapeRestyle';

// objects.md "Shapes": What restyles it. With a path selected in Editing, Colour and Fill set its outline and inside,
// led by None; Format's Opacity, Line width and Line style set their steps, checked where it holds them.

const SHAPE: PageObject = {
  name: 'o:0',
  kind: 'shape',
  bounds: [72, 600, 172, 650],
  look: { fill: '#ff0000', lineWidth: 1, lineStyle: 'solid', opacity: 1 },
};

function setUp(restyles: ReadonlyMap<string, ShapeRestyle> = new Map(), editing = true) {
  const edits = {
    tool: PdfTextBoxTool.create(),
    selection: PdfObjectSelection.create(),
    restyles,
    restyle: vi.fn(() => true),
  };
  const view = renderHook(() => usePdfShapeRestyle(edits, editing));
  return { edits, view };
}

describe('the selected shape’s restyle', () => {
  it('offers nothing outside Editing, without the tool, or for an object with no look', () => {
    expect(setUp(new Map(), false).view.result.current).toBeNull();
    const { edits, view } = setUp();
    expect(view.result.current).toBeNull();
    act(() => edits.tool.set(true));
    act(() => edits.selection.set({ page: 0, object: { ...SHAPE, look: undefined } }));
    expect(view.result.current).toBeNull();
  });

  it('reads the look with its restyle over it, and sets each from what it holds', () => {
    const { edits, view } = setUp(new Map([[objectKey(1, 'o:0'), { opacity: 0.5 }]]));
    act(() => edits.tool.set(true));
    act(() => edits.selection.set({ page: 1, object: SHAPE }));
    const { colours, actions } = view.result.current!;
    expect(colours[TOOL_COLOUR]!.read()).toBeUndefined();
    expect(colours[FILL_COLOUR]!.read()).toBe('#ff0000');
    expect(actions['opacity-50']!.checked).toBe(true);
    // No outline: neither its width nor its style is checked.
    expect(actions['line-width-1-pt']!.checked).toBe(false);
    act(() => colours[TOOL_COLOUR]!.set('#0000ff'));
    expect(edits.restyle).toHaveBeenLastCalledWith(1, SHAPE, { opacity: 0.5, stroke: '#0000ff' });
    act(() => colours[FILL_COLOUR]!.set(null));
    expect(edits.restyle).toHaveBeenLastCalledWith(1, SHAPE, { opacity: 0.5, fill: 'none' });
    act(() => actions['line-style-dashed']!.run());
    expect(edits.restyle).toHaveBeenLastCalledWith(1, SHAPE, {
      opacity: 0.5,
      lineStyle: 'dashed',
    });
  });

  it('reads a pattern’s fill blank', () => {
    const { edits, view } = setUp();
    act(() => edits.tool.set(true));
    act(() =>
      edits.selection.set({
        page: 0,
        object: { ...SHAPE, look: { ...SHAPE.look!, fill: 'pattern' } },
      }),
    );
    expect(view.result.current!.colours[FILL_COLOUR]!.read()).toBeNull();
  });
});
