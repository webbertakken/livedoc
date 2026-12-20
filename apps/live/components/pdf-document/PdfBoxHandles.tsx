'use client';

// The eight handles of an upright box selected on a page (docs/specs/035-pdf-documents/objects.md "Links": Moving and
// resizing; building-fields.md "Arranging fields"): four corners and four sides, each a drag that moves its edges.
import type { PointerEvent } from 'react';
import { LINK_HANDLES, type LinkHandle } from '@/lib/pdf-document/pdf-link-place';
import type { PdfBoxDrag } from '@/lib/pdf-document/usePdfBoxDrag';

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

export function PdfBoxHandles({ drag, data }: { drag: PdfBoxDrag; data: string }) {
  return LINK_HANDLES.map((handle) => (
    <span
      key={handle}
      aria-hidden="true"
      {...{ [data]: handle }}
      className={`absolute flex size-chip -translate-x-1/2 -translate-y-1/2 touch-none items-center justify-center pointer-coarse:size-11 ${CURSORS[handle]}`}
      style={{ left: `${HANDLE_AT[handle].x * 100}%`, top: `${HANDLE_AT[handle].y * 100}%` }}
      onPointerDown={(event: PointerEvent<HTMLElement>) => drag.start(event, handle)}
      onPointerMove={drag.move}
      onPointerUp={drag.end}
      onPointerCancel={drag.cancel}
    >
      <span className="size-2 rounded-control bg-(--office-focus) outline outline-1 outline-(--office-ground)" />
    </span>
  ));
}

/** A box as shares of the page it shows on: its place in the page's overlay. */
export const percentOfBox = (
  box: { left: number; top: number; right: number; bottom: number },
  shown: { width: number; height: number },
) => ({
  left: `${(box.left / shown.width) * 100}%`,
  top: `${(box.top / shown.height) * 100}%`,
  width: `${((box.right - box.left) / shown.width) * 100}%`,
  height: `${((box.bottom - box.top) / shown.height) * 100}%`,
});
