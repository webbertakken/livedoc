'use client';

// One link as the Link tool shows it (docs/specs/035-pdf-documents/objects.md "Links": The Link tool, Moving and
// resizing): a control over its rectangle, named for editing where it goes. A press opens its editor; a drag past
// PDF_DRAG_SLOP_PX moves it, shown as it goes and handed on once let go; while selected, its eight handles move a
// side or a corner. Arrow keys move it, ⇧ further; Delete or Backspace deletes it; Escape during a drag puts it back.
// A link that cannot be carried into one LiveDoc added, or a locked one, is never moved; a locked one is named so.
import type { KeyboardEvent } from 'react';
import { PDF_MARK_NUDGE_FAR_PT, PDF_MARK_NUDGE_PT, type PagePoint } from '@livedoc/pdf-documents';
import { Tooltip } from '@livedoc/ui';
import type { Box } from '@/lib/office/popup-place';
import { keyedBox, type ViewBox } from '@/lib/pdf-document/pdf-link-place';
import { usePdfBoxDrag } from '@/lib/pdf-document/usePdfBoxDrag';
import type { PdfLinkPlaced } from '@/lib/pdf-document/usePdfLinkTool';
import { PdfBoxHandles, percentOfBox } from './PdfBoxHandles';

const OUTLINE = 'absolute rounded-control border border-dashed border-(--office-focus)';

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
  const label = locked ? `${name}, locked` : `Edit ${name.replace(/^Link/, 'link')}`;
  const drag = usePdfBoxDrag({ box, shown, movable, pointAt, pointsPerPixel, onPlace });

  const onKeyDown = (event: KeyboardEvent<HTMLButtonElement>) => {
    if (event.key === 'Delete' || event.key === 'Backspace') {
      event.preventDefault();
      event.stopPropagation();
      onRemove();
      return;
    }
    const step = event.shiftKey ? PDF_MARK_NUDGE_FAR_PT : PDF_MARK_NUDGE_PT;
    const keyed = movable ? keyedBox(box, event, step, { shown, resizes: false }) : null;
    if (!keyed) return;
    event.preventDefault();
    event.stopPropagation();
    onPlace(keyed.box, keyed.placed);
  };

  return (
    <div className="absolute" style={percentOfBox(drag.showing, shown)}>
      <Tooltip label={label}>
        <button
          type="button"
          aria-label={label}
          {...data}
          className={`${OUTLINE} inset-0 outline-none focus-visible:ring-2 focus-visible:ring-(--office-focus) ${
            movable ? 'cursor-move' : 'cursor-pointer'
          }`}
          onPointerDown={(event) => drag.start(event, null)}
          onPointerMove={drag.move}
          onPointerUp={drag.end}
          onPointerCancel={drag.cancel}
          onKeyDown={onKeyDown}
          onClick={(event) => {
            event.stopPropagation();
            if (drag.justDragged()) return;
            onEdit(anchorOf(event.currentTarget));
          }}
        />
      </Tooltip>
      {selected && movable ? <PdfBoxHandles drag={drag} data="data-pdf-link-handle" /> : null}
    </div>
  );
}
