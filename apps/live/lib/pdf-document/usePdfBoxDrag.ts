'use client';

// An upright box on a page moved or resized by the pointer (docs/specs/035-pdf-documents/objects.md "Links": Moving
// and resizing; building-fields.md "Arranging fields": Moving and resizing): a drag past PDF_DRAG_SLOP_PX moves it,
// a handle's drag takes its side or corner to the pointer, shown as it goes and handed on once let go; Escape during a
// drag puts it back. A link and a field built here share it. Given guides, a move snaps the box around what moves to
// their lines unless ⌘ or Ctrl is held (building-fields.md "Arranging fields": Guides); a handle's drag never snaps.
import { useEffect, useRef, useState, type PointerEvent } from 'react';
import type { AlignmentGuide, GuideBox } from '@livedoc/document';
import { PDF_DRAG_SLOP_PX, PDF_GUIDE_SNAP_PX, type PagePoint } from '@livedoc/pdf-documents';
import { guidedBox } from './pdf-object-guides';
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

const NO_GUIDES: readonly AlignmentGuide[] = [];

/** A box as the guides measure it. */
export const guideBoxOfView = ({ left, top, right, bottom }: ViewBox): GuideBox => ({
  x: left,
  y: top,
  width: right - left,
  height: bottom - top,
});

/** A box moved by `by`, its size kept. */
export const shifted = (box: ViewBox, by: PagePoint): ViewBox => ({
  left: box.left + by.x,
  top: box.top + by.y,
  right: box.right + by.x,
  bottom: box.bottom + by.y,
});

/** How far `group` moves by `by` before its edges meet the page's. */
export function heldBy(group: ViewBox, by: PagePoint, shown: { width: number; height: number }) {
  const moved = movedBox(group, by, shown);
  return { x: moved.left - group.left, y: moved.top - group.top };
}

export function usePdfBoxDrag({
  box,
  shown,
  movable,
  pointAt,
  pointsPerPixel,
  onPlace,
  group = null,
  onMoving,
  snapTo = null,
  onGuides,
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
  // The box around everything moved with it, where several move together: held on the page as one.
  group?: ViewBox | null;
  // How far a drag has moved it as it goes, null once let go or put back: others moved with it follow.
  onMoving?: (by: PagePoint | null) => void;
  // The boxes a move snaps to, in view space; none where it never snaps.
  snapTo?: readonly GuideBox[] | null;
  // The guides a move meets as it goes, none once let go or put back.
  onGuides?: (guides: readonly AlignmentGuide[]) => void;
}): PdfBoxDrag {
  const [moving, setMoving] = useState<Moving | null>(null);
  const dragged = useRef(false);
  // The latest onMoving, for Escape's listener, which is set once a drag starts.
  const onMovingRef = useRef(onMoving);
  const onGuidesRef = useRef(onGuides);
  useEffect(() => {
    onMovingRef.current = onMoving;
    onGuidesRef.current = onGuides;
  });
  // Where several move as one, the box around them snaps: it moves as the box does.
  const snapped = (
    box: ViewBox,
    from: ViewBox,
    targets: readonly GuideBox[],
    threshold: number,
  ): { box: ViewBox; guides: readonly AlignmentGuide[] } => {
    const around = group ? shifted(group, { x: box.left - from.left, y: box.top - from.top }) : box;
    const { by, guides } = guidedBox(guideBoxOfView(around), targets, threshold);
    return { box: shifted(box, heldBy(around, by, shown)), guides };
  };

  // Escape during a drag puts the box back, before a tool hears it and is put down.
  const held = moving !== null;
  useEffect(() => {
    if (!held) return undefined;
    const onKey = (event: globalThis.KeyboardEvent) => {
      if (event.key !== 'Escape') return;
      event.preventDefault();
      event.stopPropagation();
      setMoving(null);
      onMovingRef.current?.(null);
      onGuidesRef.current?.(NO_GUIDES);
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
    const by = { x: across * perPixel, y: down * perPixel };
    const free = moving.handle
      ? resizedBox(moving.from, moving.handle, pointAt(event), shown)
      : group
        ? shifted(moving.from, heldBy(group, by, shown))
        : movedBox(moving.from, by, shown);
    const guided =
      !moving.handle && snapTo && !(event.metaKey || event.ctrlKey)
        ? snapped(free, moving.from, snapTo, PDF_GUIDE_SNAP_PX * perPixel)
        : null;
    const now = guided?.box ?? free;
    onGuides?.(guided?.guides ?? NO_GUIDES);
    setMoving({ ...moving, now, dragged: true });
    if (!moving.handle)
      onMoving?.({ x: now.left - moving.from.left, y: now.top - moving.from.top });
  };
  const end = () => {
    if (!moving) return;
    setMoving(null);
    onMoving?.(null);
    onGuides?.(NO_GUIDES);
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
    cancel: () => {
      setMoving(null);
      onMoving?.(null);
      onGuides?.(NO_GUIDES);
    },
    justDragged,
  };
}
