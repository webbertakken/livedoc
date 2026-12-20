'use client';

// An upright box on a page moved or resized by the pointer (docs/specs/035-pdf-documents/objects.md "Links": Moving
// and resizing; building-fields.md "Arranging fields": Moving and resizing): a drag past PDF_DRAG_SLOP_PX moves it,
// a handle's drag takes its side or corner to the pointer, shown as it goes and handed on once let go; Escape during a
// drag puts it back. A link and a field built here share it.
import { useEffect, useRef, useState, type PointerEvent } from 'react';
import { PDF_DRAG_SLOP_PX, type PagePoint } from '@livedoc/pdf-documents';
import { movedBox, resizedBox, type LinkHandle, type ViewBox } from './pdf-link-place';

/** How a box was placed: moved whole, or resized by a handle. */
export type PdfBoxPlaced = 'moved' | 'resized';

/** A drag under way: where it started on screen, the box it started from, and the box shown now. */
type Moving = {
  readonly start: { x: number; y: number };
  readonly from: ViewBox;
  readonly handle: LinkHandle | null;
  readonly now: ViewBox;
  readonly dragged: boolean;
};

export type PdfBoxDrag = {
  /** The box as it shows now: where the drag has it, or where it stands. */
  readonly showing: ViewBox;
  readonly start: (event: PointerEvent<HTMLElement>, handle: LinkHandle | null) => void;
  readonly move: (event: PointerEvent<HTMLElement>) => void;
  readonly end: () => void;
  readonly cancel: () => void;
  /** Whether a drag was just let go, the click after it then being none; asking forgets it. */
  readonly justDragged: () => boolean;
};

export function usePdfBoxDrag({
  box,
  shown,
  movable,
  pointAt,
  pointsPerPixel,
  onPlace,
}: {
  // Its box as the page shows it.
  box: ViewBox;
  // The page as it shows, in points.
  shown: { width: number; height: number };
  // Whether it may be moved and resized; a press still reaches the box where it may not.
  movable: boolean;
  // A point of the window as the page shows it, in points.
  pointAt: (client: { clientX: number; clientY: number }) => PagePoint;
  // Points a CSS pixel of the window, as the page shows now.
  pointsPerPixel: () => number;
  onPlace: (box: ViewBox, placed: PdfBoxPlaced) => void;
}): PdfBoxDrag {
  const [moving, setMoving] = useState<Moving | null>(null);
  const dragged = useRef(false);

  // Escape during a drag puts the box back, before a tool hears it and is put down.
  const held = moving !== null;
  useEffect(() => {
    if (!held) return undefined;
    const onKey = (event: globalThis.KeyboardEvent) => {
      if (event.key !== 'Escape') return;
      event.preventDefault();
      event.stopPropagation();
      setMoving(null);
    };
    window.addEventListener('keydown', onKey, true);
    return () => window.removeEventListener('keydown', onKey, true);
  }, [held]);

  const start = (event: PointerEvent<HTMLElement>, handle: LinkHandle | null) => {
    event.stopPropagation();
    if (handle) event.preventDefault();
    if (event.button !== 0 || !movable) return;
    event.currentTarget.setPointerCapture?.(event.pointerId);
    const at = { x: event.clientX, y: event.clientY };
    setMoving({ start: at, from: box, handle, now: box, dragged: false });
  };
  const move = (event: PointerEvent<HTMLElement>) => {
    if (!moving) return;
    const across = event.clientX - moving.start.x;
    const down = event.clientY - moving.start.y;
    if (!moving.dragged && Math.hypot(across, down) < PDF_DRAG_SLOP_PX) return;
    const perPixel = pointsPerPixel();
    const now = moving.handle
      ? resizedBox(moving.from, moving.handle, pointAt(event), shown)
      : movedBox(moving.from, { x: across * perPixel, y: down * perPixel }, shown);
    setMoving({ ...moving, now, dragged: true });
  };
  const end = () => {
    if (!moving) return;
    setMoving(null);
    if (!moving.dragged) return;
    dragged.current = true;
    onPlace(moving.now, moving.handle ? 'resized' : 'moved');
  };
  const justDragged = () => {
    const was = dragged.current;
    dragged.current = false;
    return was;
  };

  return {
    showing: moving?.dragged ? moving.now : box,
    start,
    move,
    end,
    cancel: () => setMoving(null),
    justDragged,
  };
}
