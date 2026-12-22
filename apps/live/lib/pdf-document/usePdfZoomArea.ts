'use client';

// The Zoom tool and Zoom to selection (docs/specs/035-pdf-documents/reading-surface.md "The toolbar", "View"): a box
// dragged on the pages, or the text selected, zoomed to fill the view with its middle in the view's middle; a press
// that hardly moves zooms a step in about the place pressed (usePdfAreaDrag.ts).
import { useCallback, useEffect, useMemo, useRef } from 'react';
import { debugLog } from '@/lib/debug-log';
import type { OfficeActions } from '@/lib/office/office-catalogue';
import { track } from '@/lib/telemetry';
import { ZOOM_TO_SELECTION } from './pdf-menus';
import { pdfSelectionRects } from './pdf-selection-drawn';
import { usePdfAreaDrag, type PdfWindowBox } from './usePdfAreaDrag';
import { PdfView } from './pdf-view';
import type { PdfViewer } from './usePdfView';

type Viewer = Pick<PdfViewer, 'element' | 'zoomBy' | 'zoomTo' | 'scale'>;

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
  const latest = useRef(viewer);
  useEffect(() => {
    latest.current = viewer;
  });
  const box = usePdfAreaDrag(element, active, {
    onBox: (dragged) => zoomToBox(latest.current, dragged, 'Area'),
    onPress: (at) => {
      const view = element!.getBoundingClientRect();
      latest.current.zoomTo(PdfView.stepIn(latest.current.scale), 'In', {
        x: at.x - view.left,
        y: at.y - view.top,
      });
    },
  });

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
