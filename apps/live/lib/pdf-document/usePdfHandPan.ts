'use client';

// The Hand (docs/specs/035-pdf-documents/reading-surface.md "The toolbar"; keyboard-shortcuts.md "Tools"): with the
// Hand in hand, or Space held on the pages, a mouse or a pen dragged on the pages moves them with the pointer, and
// nothing on them hears the press. A press that hardly moves is still a click, so a link follows. A finger scrolls as
// it always does. Space let go without a drag turns a screen, ⇧Space back; held, it repeats nothing.
import { useEffect, useRef, useState } from 'react';
import { PDF_HAND_DRAG_PX, PDF_SCREEN_STEP } from '@livedoc/pdf-documents';
import { debugLog } from '@/lib/debug-log';
import { atEnd, atStart, inField } from './usePdfPagesInput';
import type { PdfViewer } from './usePdfView';

type Pages = Pick<PdfViewer, 'element' | 'turn' | 'view'>;

/** What the Hand is doing: nothing, ready to drag (its cursor an open hand), or dragging (a closed one). */
export type PdfHandState = 'off' | 'ready' | 'dragging';

type Drag = { id: number; x: number; y: number; left: number; top: number; moved: boolean };

/** A control on the pages with its own Space: a button, a link, a mark's or a field's control. */
const ownsSpace = (target: EventTarget | null, pages: HTMLElement): boolean =>
  target !== pages &&
  target instanceof HTMLElement &&
  (inField(target) ||
    target instanceof HTMLButtonElement ||
    target instanceof HTMLAnchorElement ||
    target.hasAttribute('role'));

/** A screen forward or back: past a row's end in Single page and Two pages, the next row, as the other keys turn it. */
function turnScreen(pages: Pages, element: HTMLElement, forward: boolean) {
  const continuous = pages.view.display.continuous;
  if (!continuous && forward && atEnd(element)) pages.turn(1);
  else if (!continuous && !forward && atStart(element)) pages.turn(-1, true);
  else element.scrollBy({ top: (forward ? 1 : -1) * element.clientHeight * PDF_SCREEN_STEP });
}

export function usePdfHandPan(pages: Pages, chosen: boolean): PdfHandState {
  const latest = useRef(pages);
  useEffect(() => {
    latest.current = pages;
  });
  const { element } = pages;
  const [held, setHeld] = useState(false);
  const [dragging, setDragging] = useState(false);
  // Space held: which way its release turns, and whether a drag used it as the Hand.
  const space = useRef<{ forward: boolean; dragged: boolean } | null>(null);
  const active = chosen || held;

  // Space on the pages: the Hand while held, a screen when let go without a drag.
  useEffect(() => {
    if (!element) return undefined;
    const onKeyDown = (event: KeyboardEvent) => {
      if (event.key !== ' ' || event.ctrlKey || event.metaKey || event.altKey) return;
      if (ownsSpace(event.target, element)) return;
      event.preventDefault();
      if (event.repeat || space.current) return;
      space.current = { forward: !event.shiftKey, dragged: false };
      setHeld(true);
    };
    const onKeyUp = (event: KeyboardEvent) => {
      if (event.key !== ' ' || !space.current) return;
      const { forward, dragged } = space.current;
      space.current = null;
      setHeld(false);
      if (!dragged) turnScreen(latest.current, element, forward);
    };
    // Focus gone elsewhere takes the key's release with it: the Hand is let go, nothing turns.
    const onBlur = () => {
      space.current = null;
      setHeld(false);
    };
    element.addEventListener('keydown', onKeyDown);
    window.addEventListener('keyup', onKeyUp);
    window.addEventListener('blur', onBlur);
    return () => {
      element.removeEventListener('keydown', onKeyDown);
      window.removeEventListener('keyup', onKeyUp);
      window.removeEventListener('blur', onBlur);
    };
  }, [element]);

  // The drag: heard before anything on the pages, which never sees the press.
  useEffect(() => {
    if (!element || !active) return undefined;
    let drag: Drag | null = null;
    const onDown = (event: PointerEvent) => {
      if (event.button !== 0 || event.pointerType === 'touch') return;
      event.preventDefault();
      event.stopPropagation();
      const { scrollLeft: left, scrollTop: top } = element;
      drag = { id: event.pointerId, x: event.clientX, y: event.clientY, left, top, moved: false };
      element.focus({ preventScroll: true });
      element.setPointerCapture?.(event.pointerId);
      setDragging(true);
    };
    const onMove = (event: PointerEvent) => {
      if (!drag || event.pointerId !== drag.id) return;
      const dx = event.clientX - drag.x;
      const dy = event.clientY - drag.y;
      if (!drag.moved && Math.hypot(dx, dy) < PDF_HAND_DRAG_PX) return;
      if (!drag.moved) debugLog('[pdf] hand-drag');
      drag.moved = true;
      if (space.current) space.current.dragged = true;
      element.scrollLeft = drag.left - dx;
      element.scrollTop = drag.top - dy;
    };
    // A drag ends with no click: what lies under its release is never pressed.
    const swallowClick = (event: MouseEvent) => {
      event.preventDefault();
      event.stopPropagation();
    };
    const onUp = (event: PointerEvent) => {
      if (!drag || event.pointerId !== drag.id) return;
      if (drag.moved) {
        element.addEventListener('click', swallowClick, { capture: true, once: true });
        // A release off the pages makes no click to swallow: the listener goes with the next turn of the loop.
        setTimeout(() => element.removeEventListener('click', swallowClick, true), 0);
      }
      element.releasePointerCapture?.(event.pointerId);
      drag = null;
      setDragging(false);
    };
    element.addEventListener('pointerdown', onDown, true);
    element.addEventListener('pointermove', onMove);
    element.addEventListener('pointerup', onUp);
    element.addEventListener('pointercancel', onUp);
    return () => {
      element.removeEventListener('pointerdown', onDown, true);
      element.removeEventListener('pointermove', onMove);
      element.removeEventListener('pointerup', onUp);
      element.removeEventListener('pointercancel', onUp);
      setDragging(false);
    };
  }, [element, active]);

  return !active ? 'off' : dragging ? 'dragging' : 'ready';
}
