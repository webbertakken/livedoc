// @vitest-environment jsdom
// docs/specs/035-pdf-documents/reading-surface.md "The toolbar": with the Hand in hand or Space held, a mouse or a pen
// dragged on the pages moves them and nothing on them hears it; a press moving less than PDF_HAND_DRAG_PX is a click;
// a finger scrolls as always; Space let go without a drag turns a screen of PDF_SCREEN_STEP, ⇧Space back, and in
// Single page past the row's end the row; held, it repeats nothing. keyboard-shortcuts.md "Tools": H; Space.
import { act, renderHook } from '@testing-library/react';
import { describe, expect, it, vi } from 'vitest';
import { PDF_HAND_DRAG_PX, PDF_SCREEN_STEP } from '@livedoc/pdf-documents';
import { PdfView } from './pdf-view';
import { usePdfHandPan } from './usePdfHandPan';

vi.mock('@/lib/debug-log', () => ({ debugLog: vi.fn() }));

type Pointer = { id?: number; x?: number; y?: number; type?: string; button?: number };

function pointer(
  target: HTMLElement,
  kind: string,
  { id = 1, x = 100, y = 100, type = 'mouse', button = 0 }: Pointer = {},
): Event {
  const event = new Event(kind, { bubbles: true, cancelable: true });
  Object.assign(event, { pointerId: id, pointerType: type, clientX: x, clientY: y, button });
  act(() => {
    target.dispatchEvent(event);
  });
  return event;
}

function space(target: HTMLElement, kind: 'keydown' | 'keyup', more: KeyboardEventInit = {}) {
  const event = new KeyboardEvent(kind, { key: ' ', bubbles: true, cancelable: true, ...more });
  act(() => {
    target.dispatchEvent(event);
  });
  return event;
}

function pages({ chosen = false, continuous = true, top = 300 } = {}) {
  const element = document.createElement('div');
  const child = document.createElement('div');
  element.append(child);
  document.body.append(element);
  Object.assign(element, { scrollLeft: 200, scrollTop: top });
  Object.defineProperty(element, 'clientHeight', { value: 800 });
  Object.defineProperty(element, 'scrollHeight', { value: 1100 });
  element.scrollBy = vi.fn();
  const pressed = vi.fn();
  child.addEventListener('pointerdown', pressed);
  const clicked = vi.fn();
  child.addEventListener('click', clicked);
  const at = {
    element,
    view: PdfView.withDisplay(PdfView.initial(), continuous ? 'continuous' : 'single'),
    turn: vi.fn(),
  };
  const hook = renderHook(({ on }) => usePdfHandPan(at, on), { initialProps: { on: chosen } });
  return { element, child, pressed, clicked, at, hook };
}

describe('the Hand in hand', () => {
  it('is off until taken, and ready once taken', () => {
    const off = pages();
    expect(off.hook.result.current).toBe('off');
    pointer(off.child, 'pointerdown');
    expect(off.pressed).toHaveBeenCalled();
    off.hook.rerender({ on: true });
    expect(off.hook.result.current).toBe('ready');
  });

  it('drags the pages with the pointer, and nothing on them hears the press', () => {
    const { element, child, pressed, hook } = pages({ chosen: true });
    const down = pointer(child, 'pointerdown', { x: 100, y: 100 });
    expect(down.defaultPrevented).toBe(true);
    expect(pressed).not.toHaveBeenCalled();
    expect(hook.result.current).toBe('dragging');
    pointer(element, 'pointermove', { x: 60, y: 30 });
    expect([element.scrollLeft, element.scrollTop]).toEqual([240, 370]);
    pointer(element, 'pointerup', { x: 60, y: 30 });
    expect(hook.result.current).toBe('ready');
  });

  it('swallows the click a drag ends in, and leaves a press that hardly moves a click', () => {
    const { element, child, clicked } = pages({ chosen: true });
    pointer(child, 'pointerdown', { x: 100, y: 100 });
    pointer(element, 'pointermove', { x: 100, y: 100 + PDF_HAND_DRAG_PX - 1 });
    expect(element.scrollTop).toBe(300);
    pointer(element, 'pointerup');
    act(() => child.click());
    expect(clicked).toHaveBeenCalledTimes(1);
    pointer(child, 'pointerdown', { x: 100, y: 100 });
    pointer(element, 'pointermove', { x: 100, y: 100 - PDF_HAND_DRAG_PX });
    pointer(element, 'pointerup');
    act(() => child.click());
    expect(clicked).toHaveBeenCalledTimes(1);
  });

  it('leaves a finger, and another button, to the page', () => {
    const { child, pressed, hook } = pages({ chosen: true });
    pointer(child, 'pointerdown', { type: 'touch' });
    pointer(child, 'pointerdown', { button: 2 });
    expect(pressed).toHaveBeenCalledTimes(2);
    expect(hook.result.current).toBe('ready');
  });
});

describe('Space on the pages', () => {
  it('is the Hand while held: a drag moves the pages and turns no screen', () => {
    const { element, child, hook } = pages();
    expect(space(element, 'keydown').defaultPrevented).toBe(true);
    expect(hook.result.current).toBe('ready');
    // Held, it repeats nothing.
    expect(space(element, 'keydown', { repeat: true }).defaultPrevented).toBe(true);
    pointer(child, 'pointerdown', { x: 100, y: 100 });
    pointer(element, 'pointermove', { x: 100, y: 50 });
    pointer(element, 'pointerup');
    space(element, 'keyup');
    expect(element.scrollTop).toBe(350);
    expect(element.scrollBy).not.toHaveBeenCalled();
    expect(hook.result.current).toBe('off');
  });

  it('let go without a drag turns a screen, ⇧Space back', () => {
    const { element } = pages();
    space(element, 'keydown');
    space(element, 'keyup');
    space(element, 'keydown', { shiftKey: true });
    space(element, 'keyup');
    expect(vi.mocked(element.scrollBy).mock.calls).toEqual([
      [{ top: 800 * PDF_SCREEN_STEP }],
      [{ top: -800 * PDF_SCREEN_STEP }],
    ]);
  });

  it('turns the row in Single page past the row’s end or start', () => {
    const atEnd = pages({ continuous: false, top: 300 });
    space(atEnd.element, 'keydown');
    space(atEnd.element, 'keyup');
    expect(atEnd.at.turn).toHaveBeenCalledWith(1);
    const atStart = pages({ continuous: false, top: 0 });
    space(atStart.element, 'keydown', { shiftKey: true });
    space(atStart.element, 'keyup');
    expect(atStart.at.turn).toHaveBeenCalledWith(-1, true);
  });

  it('is a control’s own on a button or a field, and lets go when the window loses focus', () => {
    const { element, hook } = pages();
    const button = document.createElement('button');
    element.append(button);
    expect(space(button, 'keydown').defaultPrevented).toBe(false);
    expect(hook.result.current).toBe('off');
    space(element, 'keydown');
    act(() => {
      window.dispatchEvent(new Event('blur'));
    });
    expect(hook.result.current).toBe('off');
    space(element, 'keyup');
    expect(element.scrollBy).not.toHaveBeenCalled();
  });
});
