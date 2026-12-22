'use client';

// A box dragged over the pages by a tool that touches nothing on them (docs/specs/035-pdf-documents/reading-surface.md
// "The toolbar": the Zoom tool; "Edit": Take a snapshot): a mouse or a pen pressed on the pages draws a box in the
// window as it drags, and its release hands over the box, or the place pressed where it moved less than
// PDF_HAND_DRAG_PX. Nothing on the pages hears the press or a click after it; a finger scrolls as it always does.
import { useEffect, useRef, useState } from 'react';
import { PDF_HAND_DRAG_PX } from '@livedoc/pdf-documents';

/** A box in the window, as `getBoundingClientRect` gives one. */
export type PdfWindowBox = { left: number; top: number; width: number; height: number };

/** A place in the window. */
export type PdfWindowPoint = { x: number; y: number };

/** A box between two places of the window. */
export const boxBetween = (a: PdfWindowPoint, b: PdfWindowPoint): PdfWindowBox => ({
  left: Math.min(a.x, b.x),
  top: Math.min(a.y, b.y),
  width: Math.abs(a.x - b.x),
  height: Math.abs(a.y - b.y),
});

/** The box being dragged, null between drags; `onBox` and `onPress` are read when the drag ends. */
export function usePdfAreaDrag(
  element: HTMLElement | null,
  active: boolean,
  ends: { onBox: (box: PdfWindowBox) => void; onPress: (at: PdfWindowPoint) => void },
): PdfWindowBox | null {
  const [box, setBox] = useState<PdfWindowBox | null>(null);
  const latest = useRef(ends);
  useEffect(() => {
    latest.current = ends;
  });

  useEffect(() => {
    if (!element || !active) return undefined;
    let start: ({ id: number } & PdfWindowPoint) | null = null;
    let moved = false;
    const onDown = (event: PointerEvent) => {
      if (event.button !== 0 || event.pointerType === 'touch') return;
      event.preventDefault();
      event.stopPropagation();
      element.focus({ preventScroll: true });
      element.setPointerCapture?.(event.pointerId);
      start = { id: event.pointerId, x: event.clientX, y: event.clientY };
      moved = false;
    };
    const onMove = (event: PointerEvent) => {
      if (!start || event.pointerId !== start.id) return;
      const at = { x: event.clientX, y: event.clientY };
      if (!moved && Math.hypot(at.x - start.x, at.y - start.y) < PDF_HAND_DRAG_PX) return;
      moved = true;
      setBox(boxBetween(start, at));
    };
    const onUp = (event: PointerEvent) => {
      if (!start || event.pointerId !== start.id) return;
      element.releasePointerCapture?.(event.pointerId);
      const at = { x: event.clientX, y: event.clientY };
      const from = start;
      start = null;
      setBox(null);
      if (event.type === 'pointercancel') return;
      if (moved) latest.current.onBox(boxBetween(from, at));
      else latest.current.onPress(at);
    };
    // No click reaches the pages while the tool is in hand: what lies under a release is never pressed.
    const onClick = (event: MouseEvent) => {
      event.preventDefault();
      event.stopPropagation();
    };
    element.addEventListener('pointerdown', onDown, true);
    element.addEventListener('pointermove', onMove);
    element.addEventListener('pointerup', onUp);
    element.addEventListener('pointercancel', onUp);
    element.addEventListener('click', onClick, true);
    return () => {
      element.removeEventListener('pointerdown', onDown, true);
      element.removeEventListener('pointermove', onMove);
      element.removeEventListener('pointerup', onUp);
      element.removeEventListener('pointercancel', onUp);
      element.removeEventListener('click', onClick, true);
      setBox(null);
    };
  }, [element, active]);

  return box;
}
