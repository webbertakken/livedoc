'use client';

// The Zoom tool and Zoom to selection (docs/specs/035-pdf-documents/reading-surface.md "The toolbar", "View"): a box
// dragged on the pages, or the text selected, zoomed to fill the view with its middle in the view's middle; a press
// that hardly moves zooms a step in about the place pressed. Nothing on the pages hears the Zoom tool's press, and a
// finger scrolls as it always does.
import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { PDF_HAND_DRAG_PX } from '@livedoc/pdf-documents';
import { debugLog } from '@/lib/debug-log';
import type { OfficeActions } from '@/lib/office/office-catalogue';
import { track } from '@/lib/telemetry';
import { ZOOM_TO_SELECTION } from './pdf-menus';
import { pdfSelectionRects } from './pdf-selection-drawn';
import { PdfView } from './pdf-view';
import type { PdfViewer } from './usePdfView';

type Viewer = Pick<PdfViewer, 'element' | 'zoomBy' | 'zoomTo' | 'scale'>;

/** A box in the window, as `getBoundingClientRect` gives one. */
export type PdfWindowBox = { left: number; top: number; width: number; height: number };

/** How Zoom asked for a box was asked: by the Zoom tool's drag, or Zoom to selection. */
type BoxWay = 'Area' | 'Selection';

/** The box around boxes in the window. */
const around = (boxes: readonly PdfWindowBox[]): PdfWindowBox => {
  const left = Math.min(...boxes.map((box) => box.left));
  const top = Math.min(...boxes.map((box) => box.top));
  const right = Math.max(...boxes.map((box) => box.left + box.width));
  const bottom = Math.max(...boxes.map((box) => box.top + box.height));
  return { left, top, width: right - left, height: bottom - top };
};

/** Zooms a box of the window to fill the pages' view, its middle put in the view's middle. */
export function zoomToBox(viewer: Viewer, box: PdfWindowBox, way: BoxWay): void {
  const element = viewer.element;
  if (!element || box.width <= 0 || box.height <= 0) return;
  const view = element.getBoundingClientRect();
  const factor = Math.min(view.width / box.width, view.height / box.height);
  const focus = { x: box.left + box.width / 2 - view.left, y: box.top + box.height / 2 - view.top };
  track('Pdf', 'Zoomed', way);
  debugLog(`[pdf] view-zoomed zoom=${(viewer.scale * factor).toFixed(3)} way=${way}`);
  viewer.zoomBy(factor, focus, { x: view.width / 2, y: view.height / 2 });
}

/** A box between two points of the window. */
const boxBetween = (a: { x: number; y: number }, b: { x: number; y: number }): PdfWindowBox => ({
  left: Math.min(a.x, b.x),
  top: Math.min(a.y, b.y),
  width: Math.abs(a.x - b.x),
  height: Math.abs(a.y - b.y),
});

export function usePdfZoomArea({
  viewer,
  active,
  textSelected,
}: {
  viewer: Viewer;
  // Whether the Zoom tool is in hand.
  active: boolean;
  // Whether any text is selected: Zoom to selection is dimmed without.
  textSelected: boolean;
}): { box: PdfWindowBox | null; actions: OfficeActions } {
  const { element } = viewer;
  const [box, setBox] = useState<PdfWindowBox | null>(null);
  const latest = useRef(viewer);
  useEffect(() => {
    latest.current = viewer;
  });

  useEffect(() => {
    if (!element || !active) return undefined;
    let start: { id: number; x: number; y: number } | null = null;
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
      if (moved) {
        zoomToBox(latest.current, boxBetween(from, at), 'Area');
        return;
      }
      const view = element.getBoundingClientRect();
      latest.current.zoomTo(PdfView.stepIn(latest.current.scale), 'In', {
        x: at.x - view.left,
        y: at.y - view.top,
      });
    };
    // A drag ends with no click: what lies under its release is never pressed.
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

  const zoomToSelection = useCallback(() => {
    if (!element) return;
    const drawn = pdfSelectionRects(element);
    if (drawn.length > 0) zoomToBox(latest.current, around(drawn), 'Selection');
  }, [element]);

  const actions = useMemo(
    (): OfficeActions =>
      element ? { [ZOOM_TO_SELECTION]: { run: zoomToSelection, disabled: !textSelected } } : {},
    [element, zoomToSelection, textSelected],
  );

  return { box, actions };
}
