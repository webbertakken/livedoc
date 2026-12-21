'use client';

// A field built here as field building shows it (docs/specs/035-pdf-documents/building-fields.md "The field tools",
// "Arranging fields"): a dashed box named with its type and name, a button that selects it and is focused, a
// double-click opening its properties. A drag moves it, snapping to the guides, and its eight handles, while selected, move a side or a
// corner, each written once let go; focused, an arrow moves it, ⇧ further, ⌥ resizes it, and Delete or ⌫ deletes it.
// With several selected (`group`), a drag or an arrow moves them all as one, and none shows handles; ⇧ with a press
// adds it or takes it out. A locked field is only selected, never moved. A field of the file (building-fields.md "A
// field of the file") is selected, opened, moved and resized as one built here, in the shell's muted colour, and not
// yet deleted.
import { useEffect, useRef, type KeyboardEvent } from 'react';
import type { AlignmentGuide, GuideBox } from '@livedoc/document';
import {
  PDF_MARK_NUDGE_FAR_PT,
  PDF_MARK_NUDGE_PT,
  type BuiltFieldId,
  type PagePoint,
} from '@livedoc/pdf-documents';
import { keyedBox, type ViewBox } from '@/lib/pdf-document/pdf-link-place';
import { shifted, usePdfBoxDrag, type PdfBoxPlaced } from '@/lib/pdf-document/usePdfBoxDrag';
import { PdfBoxHandles, percentOfBox } from './PdfBoxHandles';
import { PdfTabNumber } from './PdfTabNumber';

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
  group = null,
  offset = null,
  onMoving,
  onShift,
  snapTo = null,
  onGuides,
  tabNumber = null,
  ofFile = false,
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
  // A press: ⇧ held adds it or takes it out.
  onSelect: (adding: boolean) => void;
  onOpen: () => void;
  onPlace: (box: ViewBox, placed: PdfBoxPlaced) => void;
  onRemove: () => void;
  // The box around every field selected, where several are and this is one: they move as one, never resized.
  group?: ViewBox | null;
  // How far another field's drag has moved this one, shown as it goes.
  offset?: PagePoint | null;
  onMoving?: (by: PagePoint | null) => void;
  // Every field selected moved by `by`, held on the page already.
  onShift?: (by: PagePoint) => void;
  // The boxes a move snaps to, and the guides it meets as it goes (building-fields.md "Arranging fields": Guides).
  snapTo?: readonly GuideBox[] | null;
  onGuides?: (guides: readonly AlignmentGuide[]) => void;
  // Its number in its page's tab order, shown while Show tab order is on; null while it is off.
  tabNumber?: number | null;
  // A place of a field the file arrived with: its `id` its place's name. Delete passes it by.
  ofFile?: boolean;
}) {
  const button = useRef<HTMLButtonElement>(null);
  const movable = !locked;
  const drag = usePdfBoxDrag({
    box,
    shown,
    movable,
    pointAt,
    pointsPerPixel,
    group,
    onMoving,
    snapTo,
    onGuides,
    onPlace: (now, placed) => {
      if (group && placed === 'moved' && onShift)
        onShift({ x: now.left - box.left, y: now.top - box.top });
      else onPlace(now, placed);
    },
  });
  const showing = offset ? shifted(box, offset) : drag.showing;

  useEffect(() => {
    if (focusNow) button.current?.focus({ preventScroll: true });
  }, [focusNow]);

  const asOne = { shown, resizes: false };
  const onKeyDown = (event: KeyboardEvent<HTMLButtonElement>) => {
    if ((event.key === 'Delete' || event.key === 'Backspace') && !ofFile) {
      event.preventDefault();
      event.stopPropagation();
      onRemove();
      return;
    }
    if (event.ctrlKey || event.metaKey) return;
    const step = event.shiftKey ? PDF_MARK_NUDGE_FAR_PT : PDF_MARK_NUDGE_PT;
    if (group && onShift) {
      // Several move as one by the keys, never resized.
      const keyed = movable && !event.altKey ? keyedBox(group, event, step, asOne) : null;
      if (!keyed) return;
      event.preventDefault();
      event.stopPropagation();
      onShift({ x: keyed.box.left - group.left, y: keyed.box.top - group.top });
      return;
    }
    const keyed = movable ? keyedBox(box, event, step, { shown, resizes: true }) : null;
    if (!keyed) return;
    event.preventDefault();
    event.stopPropagation();
    onPlace(keyed.box, keyed.placed);
  };

  return (
    <div className="pointer-events-auto absolute" style={percentOfBox(showing, shown)}>
      <button
        ref={button}
        type="button"
        aria-label={locked ? `${label}, locked` : label}
        aria-pressed={selected}
        data-pdf-built-field={ofFile ? undefined : id}
        data-pdf-file-field-box={ofFile ? name : undefined}
        data-pdf-file-field={ofFile ? id : undefined}
        className={`absolute inset-0 rounded-control border bg-transparent outline-none focus-visible:ring-2 focus-visible:ring-(--office-focus) ${
          selected
            ? 'border-2 border-solid border-(--office-focus)'
            : `border-dashed ${ofFile ? 'border-(--office-muted)' : 'border-(--office-focus)'}`
        } ${movable ? 'cursor-move' : 'cursor-pointer'}`}
        onPointerDown={(event) => {
          // A press on a field built is the field's: it selects it, whatever tool is in hand.
          // ⇧ with a press on one of several selected takes it out, and moves none.
          if (event.button === 0 && event.shiftKey) {
            event.stopPropagation();
            onSelect(true);
            return;
          }
          if (event.button === 0) {
            if (!selected) onSelect(false);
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
          className={`pointer-events-none absolute bottom-full left-0 mb-px max-w-48 truncate rounded-control px-1 text-glyph ${
            ofFile && !selected
              ? 'bg-(--office-chrome) text-(--office-muted)'
              : 'bg-(--office-primary) text-(--office-primary-ink)'
          }`}
        >
          {name}
        </span>
        <PdfTabNumber number={tabNumber} />
      </button>
      {selected && movable && !group ? (
        <PdfBoxHandles drag={drag} data="data-pdf-built-field-handle" />
      ) : null}
    </div>
  );
}
