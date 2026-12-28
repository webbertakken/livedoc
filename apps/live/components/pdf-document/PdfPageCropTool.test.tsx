// @vitest-environment jsdom
import { fireEvent, render } from '@testing-library/react';
import { describe, expect, it, vi } from 'vitest';
import { PDF_DRAG_SLOP_PX, type PageMatrix } from '@livedoc/pdf-documents';
import { PdfPageCropTool } from './PdfPageCropTool';

// docs/specs/035-pdf-documents/organising-pages.md "Rotating, cropping and resizing": The Crop tool.

// A US Letter page drawn upright: y runs down in view space, up in page space.
const MATRIX: PageMatrix = [1, 0, 0, -1, 0, 792];

function tool() {
  const onDraw = vi.fn();
  const { container } = render(
    <PdfPageCropTool matrix={MATRIX} width={612} height={792} onDraw={onDraw} />,
  );
  const layer = container.querySelector<HTMLElement>('[data-pdf-crop-tool]')!;
  // Shown at half its size, from the window's top left.
  layer.getBoundingClientRect = () =>
    ({ left: 0, top: 0, width: 306, height: 396, right: 306, bottom: 396 }) as DOMRect;
  return { container, layer, onDraw };
}

describe('the Crop tool over a page', () => {
  it('hands on a box dragged past the slop in page space, shown as it goes', () => {
    const { container, layer, onDraw } = tool();
    fireEvent.pointerDown(layer, { button: 0, clientX: 36, clientY: 36, pointerId: 1 });
    fireEvent.pointerMove(layer, { clientX: 136, clientY: 236, pointerId: 1 });
    expect(container.querySelector('[data-pdf-crop-drawing]')?.getAttribute('width')).toBe('200');
    fireEvent.pointerUp(layer, { clientX: 136, clientY: 236, pointerId: 1 });
    const [box] = onDraw.mock.calls[0] as [number[]];
    expect(box.map(Math.round)).toEqual([72, 720, 272, 320]);
    expect(container.querySelector('[data-pdf-crop-drawing]')).toBeNull();
  });

  it('draws nothing for a press alone, another button, or a drag let go of elsewhere', () => {
    const { layer, onDraw } = tool();
    fireEvent.pointerDown(layer, { button: 0, clientX: 36, clientY: 36, pointerId: 1 });
    fireEvent.pointerMove(layer, { clientX: 36 + PDF_DRAG_SLOP_PX - 1, clientY: 36, pointerId: 1 });
    fireEvent.pointerUp(layer, { clientX: 36, clientY: 36, pointerId: 1 });
    fireEvent.pointerDown(layer, { button: 2, clientX: 36, clientY: 36, pointerId: 1 });
    fireEvent.pointerMove(layer, { clientX: 136, clientY: 136, pointerId: 1 });
    fireEvent.pointerUp(layer, { clientX: 136, clientY: 136, pointerId: 1 });
    fireEvent.pointerDown(layer, { button: 0, clientX: 36, clientY: 36, pointerId: 1 });
    fireEvent.pointerMove(layer, { clientX: 136, clientY: 136, pointerId: 1 });
    fireEvent.pointerCancel(layer, { pointerId: 1 });
    fireEvent.pointerUp(layer, { clientX: 136, clientY: 136, pointerId: 1 });
    expect(onDraw).not.toHaveBeenCalled();
  });
});
