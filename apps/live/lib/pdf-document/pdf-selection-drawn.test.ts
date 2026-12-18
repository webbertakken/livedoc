// @vitest-environment jsdom
import { describe, expect, it } from 'vitest';
import { pdfSelectionBox, pdfSelectionRects } from './pdf-selection-drawn';

// reading-surface.md "Selecting text", editing-text.md "Typing": the selection as the pages draw it.

const SVG = 'http://www.w3.org/2000/svg';

function polygonAt(parent: Element, rect: { left: number; top: number; bottom: number }) {
  const polygon = document.createElementNS(SVG, 'polygon');
  polygon.getBoundingClientRect = () => ({ ...rect, right: rect.left + 10 }) as DOMRect;
  parent.append(polygon);
  return polygon;
}

describe('the selection drawn', () => {
  it('is read from the page’s selection group and from a text box’s marked polygons', () => {
    const pages = document.createElement('div');
    const group = document.createElementNS(SVG, 'g');
    group.setAttribute('data-pdf-text-selection', 'true');
    pages.append(group);
    polygonAt(group, { left: 40, top: 100, bottom: 112 });
    polygonAt(pages, { left: 30, top: 114, bottom: 126 }).setAttribute(
      'data-pdf-text-selection',
      '',
    );
    // A polygon of something else is not the selection.
    polygonAt(pages, { left: 0, top: 0, bottom: 500 });
    expect(pdfSelectionRects(pages)).toHaveLength(2);
    expect(pdfSelectionBox(pages)).toEqual({ left: 30, top: 100, bottom: 126 });
  });

  it('is none where nothing selected is drawn', () => {
    expect(pdfSelectionBox(document.createElement('div'))).toBeNull();
  });
});
