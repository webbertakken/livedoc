'use client';

// A page's part in Split and Join (docs/specs/035-pdf-documents/editing-text.md "Split and Join"): ⇧-press or ⇧Enter
// takes a box in or out of the boxes to join, the caret staying in its box; a press without ⇧, Escape on a focused box
// and leaving Editing empty them. As the page's boxes are read again (a box split or joined), the chosen ones are kept
// as they now read, and the caret's box, no longer one of them, is left.
import {
  useEffect,
  useRef,
  useSyncExternalStore,
  type KeyboardEvent as ReactKeyboardEvent,
  type RefObject,
} from 'react';
import type { TextBox } from '@livedoc/pdf-documents';
import { textBoxId } from './pdf-text-edit-changes';
import type { PdfTextEdits } from './usePdfTextEdits';

export type PdfPageTextJoin = {
  /** The names of this page's boxes chosen to join. */
  readonly chosen: ReadonlySet<string>;
  /** A box taken in or out of the boxes to join. */
  readonly choose: (box: TextBox) => void;
  /** The choice emptied: a press without ⇧. */
  readonly clear: () => void;
  /** A key on a focused box, before its own keys: Escape empties the choice. Says whether it took the key. */
  readonly onKey: (event: ReactKeyboardEvent<SVGPolygonElement>) => boolean;
  /** Whether the caret's field lost focus to a ⇧-press, which gives it back: the box stays open. */
  readonly choosing: () => boolean;
};

export function usePdfPageTextJoin({
  edits,
  index,
  editing,
  boxes,
  open,
  field,
  leave,
}: {
  edits: Pick<PdfTextEdits, 'join'>;
  index: number;
  editing: boolean;
  // The page's boxes as read; null until read.
  boxes: readonly TextBox[] | null;
  // The box the caret is in.
  open: TextBox | null;
  field: RefObject<HTMLTextAreaElement | null>;
  // The caret's box left: its words written, no caret.
  leave: () => void;
}): PdfPageTextJoin {
  const { join } = edits;
  const chosenNow = useSyncExternalStore(join.subscribe, join.get, () => null);
  const choosing = useRef(false);
  const latestLeave = useRef(leave);
  useEffect(() => {
    latestLeave.current = leave;
  });

  useEffect(() => {
    if (!boxes) return;
    join.keep(index, boxes);
    if (!open || open.added) return;
    const lines = JSON.stringify(open.lines);
    if (!boxes.some((each) => JSON.stringify(each.lines) === lines)) latestLeave.current();
  }, [boxes, join, index, open]);

  useEffect(() => {
    if (!editing && join.get()?.page === index) join.clear();
  }, [editing, join, index]);

  return {
    chosen: new Set(chosenNow?.page === index ? chosenNow.boxes.map(textBoxId) : []),
    choose: (box) => {
      if (!boxes) return;
      join.toggle(index, box, boxes);
      if (!open) return;
      // The field's blur to the box pressed is passed over, and focus given back once the press is done.
      choosing.current = true;
      setTimeout(() => {
        choosing.current = false;
        field.current?.focus();
      }, 0);
    },
    clear: () => join.clear(),
    onKey: (event) => {
      if (event.key !== 'Escape' || !chosenNow) return false;
      join.clear();
      return true;
    },
    choosing: () => choosing.current,
  };
}
