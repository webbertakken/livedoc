'use client';

// A field built here as field building shows it (docs/specs/035-pdf-documents/building-fields.md "The field tools",
// "Arranging fields"): a dashed box named with its type and name, a button that selects it and is focused, a
// double-click opening its properties. A drag moves it and its eight handles, while selected, move a side or a
// corner, each written once let go; focused, an arrow moves it, ⇧ further, ⌥ resizes it, and Delete or ⌫ deletes it.
// A locked field is only selected, never moved.
import { useEffect, useRef, type KeyboardEvent } from 'react';
import {
  PDF_MARK_NUDGE_FAR_PT,
  PDF_MARK_NUDGE_PT,
  type BuiltFieldId,
  type PagePoint,
} from '@livedoc/pdf-documents';
import { keyedBox, type ViewBox } from '@/lib/pdf-document/pdf-link-place';
import { usePdfBoxDrag, type PdfBoxPlaced } from '@/lib/pdf-document/usePdfBoxDrag';
import { PdfBoxHandles, percentOfBox } from './PdfBoxHandles';

export function PdfBuiltFieldBox({
  id,
  name,
  label,
  box,
  shown,
  selected,
  locked,
  focusNow,
  pointAt,
  pointsPerPixel,
  onSelect,
  onOpen,
  onPlace,
  onRemove,
}: {
  id: BuiltFieldId;
  // The field's name, shown above its box.
  name: string;
  // Its type and name, as a screen reader is told.
  label: string;
  // Its box as the page shows it.
  box: ViewBox;
  // The page as it shows, in points.
  shown: { width: number; height: number };
  selected: boolean;
  locked: boolean;
  // Whether it was just made here: it takes the focus.
  focusNow: boolean;
  pointAt: (client: { clientX: number; clientY: number }) => PagePoint;
  pointsPerPixel: () => number;
  onSelect: () => void;
  onOpen: () => void;
  onPlace: (box: ViewBox, placed: PdfBoxPlaced) => void;
  onRemove: () => void;
}) {
  const button = useRef<HTMLButtonElement>(null);
  const movable = !locked;
  const drag = usePdfBoxDrag({ box, shown, movable, pointAt, pointsPerPixel, onPlace });

  useEffect(() => {
    if (focusNow) button.current?.focus({ preventScroll: true });
  }, [focusNow]);

  const onKeyDown = (event: KeyboardEvent<HTMLButtonElement>) => {
    if (event.key === 'Delete' || event.key === 'Backspace') {
      event.preventDefault();
      event.stopPropagation();
      onRemove();
      return;
    }
    if (event.ctrlKey || event.metaKey) return;
    const step = event.shiftKey ? PDF_MARK_NUDGE_FAR_PT : PDF_MARK_NUDGE_PT;
    const keyed = movable ? keyedBox(box, event, step, { shown, resizes: true }) : null;
    if (!keyed) return;
    event.preventDefault();
    event.stopPropagation();
    onPlace(keyed.box, keyed.placed);
  };

  return (
    <div className="pointer-events-auto absolute" style={percentOfBox(drag.showing, shown)}>
      <button
        ref={button}
        type="button"
        aria-label={locked ? `${label}, locked` : label}
        aria-pressed={selected}
        data-pdf-built-field={id}
        className={`absolute inset-0 rounded-control border bg-transparent outline-none focus-visible:ring-2 focus-visible:ring-(--office-focus) ${
          selected
            ? 'border-2 border-solid border-(--office-focus)'
            : 'border-dashed border-(--office-focus)'
        } ${movable ? 'cursor-move' : 'cursor-pointer'}`}
        onPointerDown={(event) => {
          // A press on a field built is the field's: it selects it, whatever tool is in hand.
          if (event.button === 0) {
            onSelect();
            event.currentTarget.focus({ preventScroll: true });
          }
          drag.start(event, null);
        }}
        onPointerMove={drag.move}
        onPointerUp={drag.end}
        onPointerCancel={drag.cancel}
        onDoubleClick={onOpen}
        onKeyDown={onKeyDown}
      >
        <span
          aria-hidden="true"
          className="pointer-events-none absolute bottom-full left-0 mb-px max-w-48 truncate rounded-control bg-(--office-primary) px-1 text-glyph text-(--office-primary-ink)"
        >
          {name}
        </span>
      </button>
      {selected && movable ? (
        <PdfBoxHandles drag={drag} data="data-pdf-built-field-handle" />
      ) : null}
    </div>
  );
}
