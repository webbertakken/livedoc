'use client';

// One link as the Link tool shows it (docs/specs/035-pdf-documents/objects.md "Links": The Link tool, Moving and
// resizing): a control over its rectangle, named for editing where it goes. A press opens its editor; a drag past
// PDF_DRAG_SLOP_PX moves it, shown as it goes and handed on once let go; while selected, its eight handles move a
// side or a corner. Arrow keys move it, ⇧ further; Delete or Backspace deletes it; Escape during a drag puts it back.
// A link that cannot be carried into one LiveDoc added, or a locked one, is never moved; a locked one is named so.
import { useEffect, useRef, useState, type KeyboardEvent, type PointerEvent } from 'react';
import {
  PDF_DRAG_SLOP_PX,
  PDF_MARK_NUDGE_FAR_PT,
  PDF_MARK_NUDGE_PT,
  type PagePoint,
} from '@livedoc/pdf-documents';
import { Tooltip } from '@livedoc/ui';
import type { Box } from '@/lib/office/popup-place';
import {
  LINK_HANDLES,
  movedBox,
  resizedBox,
  type LinkHandle,
  type ViewBox,
} from '@/lib/pdf-document/pdf-link-place';
import type { PdfLinkPlaced } from '@/lib/pdf-document/usePdfLinkTool';

const OUTLINE = 'absolute rounded-control border border-dashed border-(--office-focus)';

/** Where each handle sits on the box, as shares of its width and height. */
const HANDLE_AT: Record<LinkHandle, { x: number; y: number }> = {
  nw: { x: 0, y: 0 },
  n: { x: 0.5, y: 0 },
  ne: { x: 1, y: 0 },
  e: { x: 1, y: 0.5 },
  se: { x: 1, y: 1 },
  s: { x: 0.5, y: 1 },
  sw: { x: 0, y: 1 },
  w: { x: 0, y: 0.5 },
};

/** The pointer over each handle: the way it resizes. */
const CURSORS: Record<LinkHandle, string> = {
  nw: 'cursor-nwse-resize',
  se: 'cursor-nwse-resize',
  ne: 'cursor-nesw-resize',
  sw: 'cursor-nesw-resize',
  n: 'cursor-ns-resize',
  s: 'cursor-ns-resize',
  e: 'cursor-ew-resize',
  w: 'cursor-ew-resize',
};

const ARROWS: Record<string, PagePoint> = {
  ArrowLeft: { x: -1, y: 0 },
  ArrowRight: { x: 1, y: 0 },
  ArrowUp: { x: 0, y: -1 },
  ArrowDown: { x: 0, y: 1 },
};

/** A drag under way: where it started on screen, the box it started from, and the box shown now. */
type Moving = {
  readonly start: { x: number; y: number };
  readonly from: ViewBox;
  readonly handle: LinkHandle | null;
  readonly now: ViewBox;
  readonly dragged: boolean;
};

const percentOf = (box: ViewBox, shown: { width: number; height: number }) => ({
  left: `${(box.left / shown.width) * 100}%`,
  top: `${(box.top / shown.height) * 100}%`,
  width: `${((box.right - box.left) / shown.width) * 100}%`,
  height: `${((box.bottom - box.top) / shown.height) * 100}%`,
});

/** A place on the page, as a box of the window: where the link editor opens beside. */
const anchorOf = (element: Element): Box => {
  const { left, top, bottom } = element.getBoundingClientRect();
  return { left, top, bottom };
};

export function PdfLinkControl({
  box,
  shown,
  name,
  data,
  selected,
  movable,
  locked = false,
  pointAt,
  pointsPerPixel,
  onEdit,
  onPlace,
  onRemove,
}: {
  // Its rectangle as the page shows it.
  box: ViewBox;
  // The page as it shows, in points.
  shown: { width: number; height: number };
  // What the link is called as a reader meets it: "Link to page 2".
  name: string;
  data: Record<string, string>;
  // The selected link shows its handles.
  selected: boolean;
  // Whether it may be moved and resized.
  movable: boolean;
  // Whether it is locked (objects.md "Links": Locked): a press selects it alone.
  locked?: boolean;
  // A point of the window as the page shows it, in points.
  pointAt: (client: { clientX: number; clientY: number }) => PagePoint;
  // Points a CSS pixel of the window, as the page shows now.
  pointsPerPixel: () => number;
  onEdit: (anchor: Box) => void;
  onPlace: (box: ViewBox, change: PdfLinkPlaced) => void;
  onRemove: () => void;
}) {
  const [moving, setMoving] = useState<Moving | null>(null);
  // A drag just let go: the click the browser sends after it opens no editor.
  const dragged = useRef(false);
  const label = locked ? `${name}, locked` : `Edit ${name.replace(/^Link/, 'link')}`;

  // Escape during a drag puts the link back, before the tool hears it and is put down.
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
  const onKeyDown = (event: KeyboardEvent<HTMLButtonElement>) => {
    if (event.key === 'Delete' || event.key === 'Backspace') {
      event.preventDefault();
      event.stopPropagation();
      onRemove();
      return;
    }
    const arrow = ARROWS[event.key];
    if (!arrow || !movable) return;
    event.preventDefault();
    event.stopPropagation();
    const step = event.shiftKey ? PDF_MARK_NUDGE_FAR_PT : PDF_MARK_NUDGE_PT;
    onPlace(movedBox(box, { x: arrow.x * step, y: arrow.y * step }, shown), 'moved');
  };

  const showing = moving?.dragged ? moving.now : box;
  return (
    <div className="absolute" style={percentOf(showing, shown)}>
      <Tooltip label={label}>
        <button
          type="button"
          aria-label={label}
          {...data}
          className={`${OUTLINE} inset-0 outline-none focus-visible:ring-2 focus-visible:ring-(--office-focus) ${
            movable ? 'cursor-move' : 'cursor-pointer'
          }`}
          onPointerDown={(event) => start(event, null)}
          onPointerMove={move}
          onPointerUp={end}
          onPointerCancel={() => setMoving(null)}
          onKeyDown={onKeyDown}
          onClick={(event) => {
            event.stopPropagation();
            if (dragged.current) {
              dragged.current = false;
              return;
            }
            onEdit(anchorOf(event.currentTarget));
          }}
        />
      </Tooltip>
      {selected && movable
        ? LINK_HANDLES.map((handle) => (
            <span
              key={handle}
              aria-hidden="true"
              data-pdf-link-handle={handle}
              className={`absolute flex size-chip -translate-x-1/2 -translate-y-1/2 touch-none items-center justify-center pointer-coarse:size-11 ${CURSORS[handle]}`}
              style={{
                left: `${HANDLE_AT[handle].x * 100}%`,
                top: `${HANDLE_AT[handle].y * 100}%`,
              }}
              onPointerDown={(event) => start(event, handle)}
              onPointerMove={move}
              onPointerUp={end}
              onPointerCancel={() => setMoving(null)}
            >
              <span className="size-2 rounded-control bg-(--office-focus) outline outline-1 outline-(--office-ground)" />
            </span>
          ))
        : null}
    </div>
  );
}
