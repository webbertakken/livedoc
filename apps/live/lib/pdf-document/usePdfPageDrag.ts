'use client';

// Dragging pages by their thumbnails (docs/specs/035-pdf-documents/organising-pages.md "Moving and duplicating"): the
// thumbnails panel's column and the organise view's grid both drag so. A drag carries its pages' names for this
// document and, for another PDF document open in this browser, the pages held as a cut; a drop on a gap, shown by a
// line, moves them there, or copies them with ⌥ held. A drag from another document lands as a paste from it does.
import { useCallback, useState, type DragEvent } from 'react';
import type { PageName } from '@livedoc/pdf-documents';
import { parseHeldPages, type HeldPages } from './pdf-pages-held';

/** What a dragged thumbnail carries for this document: its pages' names, never their content. */
export const PAGE_DRAG = 'application/x-livedoc-pdf-page';
/** What it carries for another PDF document: the pages held, as a cut names them. */
export const PAGES_DRAG = 'application/x-livedoc-pdf-pages';

/** The pages a drop from another PDF document carries; null where it carries none. */
export function readPagesDrag(data: Pick<DataTransfer, 'getData'>): HeldPages | null {
  try {
    return parseHeldPages(JSON.parse(data.getData(PAGES_DRAG)));
  } catch {
    return null;
  }
}

export type PdfPageDragActions = {
  /** Moves the pages named to the gap `to` (0 before the first). */
  readonly onMove?: (pages: readonly PageName[], to: number) => void;
  /** Copies the pages named to the gap `to`. */
  readonly onDuplicate?: (pages: readonly PageName[], to: number) => void;
  /** The pages named, held as a cut for another PDF document to take. */
  readonly onCarry?: (pages: readonly PageName[]) => HeldPages | null;
  /** Puts pages dragged from another PDF document at the gap `to`, copies of them where `copy`. */
  readonly onDropPages?: (held: HeldPages, to: number, copy: boolean) => void;
};

export function usePdfPageDrag({
  onMove,
  onDuplicate,
  onCarry,
  onDropPages,
  axis,
}: PdfPageDragActions & {
  /** Which way the thumbnails run: down a column, or across a grid's rows. */
  axis: 'x' | 'y';
}) {
  // The pages being dragged from here, and the gap a drop would land in.
  const [dragging, setDragging] = useState<readonly PageName[] | null>(null);
  const [gap, setGap] = useState<number | null>(null);

  const endDrag = useCallback(() => {
    setDragging(null);
    setGap(null);
  }, []);

  const startDrag = useCallback(
    (moving: readonly PageName[], event: DragEvent<HTMLElement>) => {
      event.dataTransfer.setData(PAGE_DRAG, moving.join(' '));
      const carried = onCarry?.(moving);
      if (carried) event.dataTransfer.setData(PAGES_DRAG, JSON.stringify(carried));
      event.dataTransfer.effectAllowed = 'copyMove';
      setDragging(moving);
    },
    [onCarry],
  );

  const takes = (event: DragEvent<HTMLElement>) =>
    dragging
      ? onMove !== undefined
      : onDropPages !== undefined && event.dataTransfer.types.includes(PAGES_DRAG);

  const dragOver = (event: DragEvent<HTMLElement>, index: number) => {
    if (!takes(event)) return;
    event.preventDefault();
    const copies = event.altKey && (dragging ? onDuplicate !== undefined : true);
    event.dataTransfer.dropEffect = copies ? 'copy' : 'move';
    const box = event.currentTarget.getBoundingClientRect();
    const before =
      axis === 'y'
        ? event.clientY < box.top + box.height / 2
        : event.clientX < box.left + box.width / 2;
    setGap(before ? index : index + 1);
  };

  const drop = (event: DragEvent<HTMLElement>) => {
    if (gap === null || !takes(event)) return;
    event.preventDefault();
    if (dragging) {
      if (event.altKey && onDuplicate) onDuplicate(dragging, gap);
      else onMove?.(dragging, gap);
    } else {
      const held = readPagesDrag(event.dataTransfer);
      if (held) onDropPages?.(held, gap, event.altKey);
    }
    endDrag();
  };

  // A drag from elsewhere that leaves the thumbnails takes its line with it.
  const dragLeave = (event: DragEvent<HTMLElement>) => {
    const to = event.relatedTarget;
    if (!dragging && !(to instanceof Node && event.currentTarget.contains(to))) setGap(null);
  };

  return { dragging, gap, startDrag, dragOver, drop, endDrag, dragLeave };
}
