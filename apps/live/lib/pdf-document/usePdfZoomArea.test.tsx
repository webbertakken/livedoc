// @vitest-environment jsdom
// docs/specs/035-pdf-documents/reading-surface.md "The toolbar": the Zoom tool's drag zooms its box to fill the view,
// its middle in the view's middle; a press moving less than PDF_HAND_DRAG_PX zooms a step in about the place pressed;
// nothing on the pages hears it, a finger scrolls. "View": Zoom to selection fills the view with the text selected,
// dimmed while none is. "Telemetry": Pdf · Zoomed · Area|Selection.
import { act, renderHook } from '@testing-library/react';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { PDF_HAND_DRAG_PX } from '@livedoc/pdf-documents';
import { track } from '@/lib/telemetry';
import { ZOOM_TO_SELECTION } from './pdf-menus';
import { PdfView } from './pdf-view';
import { usePdfZoomArea } from './usePdfZoomArea';

vi.mock('@/lib/telemetry', () => ({ track: vi.fn() }));
vi.mock('@/lib/debug-log', () => ({ debugLog: vi.fn() }));

const box = (left: number, top: number, width: number, height: number) =>
  ({ left, top, width, height, right: left + width, bottom: top + height }) as DOMRect;

function pointer(target: EventTarget, kind: string, x: number, y: number, type = 'mouse') {
  const event = new Event(kind, { bubbles: true, cancelable: true });
  Object.assign(event, { pointerId: 1, pointerType: type, clientX: x, clientY: y, button: 0 });
  act(() => {
    target.dispatchEvent(event);
  });
  return event;
}

function zooming({ active = true, textSelected = false } = {}) {
  const element = document.createElement('div');
  const child = document.createElement('div');
  element.append(child);
  document.body.append(element);
  // The view is 800 by 600, at 100, 50 in the window.
  element.getBoundingClientRect = () => box(100, 50, 800, 600);
  const pressed = vi.fn();
  child.addEventListener('pointerdown', pressed);
  const viewer = { element, zoomBy: vi.fn(), zoomTo: vi.fn(), scale: 1 };
  const hook = renderHook(
    ({ on, text }) => usePdfZoomArea({ viewer, active: on, textSelected: text }),
    { initialProps: { on: active, text: textSelected } },
  );
  return { element, child, pressed, viewer, hook };
}

afterEach(() => {
  document.body.replaceChildren();
  vi.mocked(track).mockClear();
});

describe('the Zoom tool', () => {
  it('zooms a dragged box to fill the view, its middle in the view’s middle', () => {
    const { element, child, pressed, viewer, hook } = zooming();
    expect(pointer(child, 'pointerdown', 300, 150).defaultPrevented).toBe(true);
    expect(pressed).not.toHaveBeenCalled();
    pointer(element, 'pointermove', 400, 200);
    expect(hook.result.current.box).toEqual({ left: 300, top: 150, width: 100, height: 50 });
    pointer(element, 'pointermove', 500, 250);
    pointer(element, 'pointerup', 500, 250);
    expect(hook.result.current.box).toBeNull();
    // A box of 200 by 100 fills 800 by 600 at four times; its middle, 400, 200, is 300, 150 in the view.
    expect(viewer.zoomBy).toHaveBeenCalledWith(4, { x: 300, y: 150 }, { x: 400, y: 300 });
    expect(track).toHaveBeenCalledWith('Pdf', 'Zoomed', 'Area');
  });

  it('zooms a step in about a press that hardly moves', () => {
    const { element, child, viewer } = zooming();
    pointer(child, 'pointerdown', 300, 150);
    pointer(element, 'pointermove', 300 + PDF_HAND_DRAG_PX - 1, 150);
    pointer(element, 'pointerup', 300 + PDF_HAND_DRAG_PX - 1, 150);
    expect(viewer.zoomBy).not.toHaveBeenCalled();
    expect(viewer.zoomTo).toHaveBeenCalledWith(PdfView.stepIn(1), 'In', {
      x: 200 + PDF_HAND_DRAG_PX - 1,
      y: 100,
    });
  });

  it('leaves a finger to scroll, and the pages alone while not in hand', () => {
    const touch = zooming();
    pointer(touch.child, 'pointerdown', 300, 150, 'touch');
    expect(touch.pressed).toHaveBeenCalled();
    document.body.replaceChildren();
    const off = zooming({ active: false });
    pointer(off.child, 'pointerdown', 300, 150);
    pointer(off.element, 'pointerup', 500, 250);
    expect(off.pressed).toHaveBeenCalled();
    expect(off.viewer.zoomBy).not.toHaveBeenCalled();
  });
});

describe('Zoom to selection', () => {
  it('is dimmed while no text is selected', () => {
    const { hook } = zooming({ active: false });
    expect(hook.result.current.actions[ZOOM_TO_SELECTION]!.disabled).toBe(true);
  });

  it('zooms the text selected, as drawn, to fill the view', () => {
    const { element, viewer, hook } = zooming({ active: false, textSelected: true });
    const group = document.createElementNS('http://www.w3.org/2000/svg', 'g');
    group.setAttribute('data-pdf-text-selection', '');
    const lines = [box(200, 100, 300, 20), box(200, 130, 100, 20)].map((rect) => {
      const polygon = document.createElementNS('http://www.w3.org/2000/svg', 'polygon');
      polygon.getBoundingClientRect = () => rect;
      group.append(polygon);
      return polygon;
    });
    expect(lines).toHaveLength(2);
    element.append(group);
    expect(hook.result.current.actions[ZOOM_TO_SELECTION]!.disabled).toBe(false);
    act(() => hook.result.current.actions[ZOOM_TO_SELECTION]!.run());
    // 300 by 50 fills 800 by 600 at 8/3; its middle, 350, 125, is 250, 75 in the view.
    expect(viewer.zoomBy).toHaveBeenCalledWith(800 / 300, { x: 250, y: 75 }, { x: 400, y: 300 });
    expect(track).toHaveBeenCalledWith('Pdf', 'Zoomed', 'Selection');
  });
});
