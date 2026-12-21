// The boxes chosen to join (docs/specs/035-pdf-documents/editing-text.md "Split and Join"): each ⇧-press or ⇧Enter
// takes a box of a page in or out; a box of another page starts afresh there. The pages, where boxes are chosen, and
// Format > Join boxes, which joins them in the page's order of boxes, agree though they live apart. Pure: a value and
// its listeners.
import type { TextBox } from '@livedoc/pdf-documents';
import { textBoxId } from './pdf-text-edit-changes';

/** The boxes chosen, all of one page, in the page's order; and the page's boxes as last read, in that order. */
export type PdfTextJoinChosen = {
  readonly page: number;
  readonly boxes: readonly TextBox[];
  readonly read: readonly TextBox[];
};

export type PdfTextJoinChoice = {
  readonly get: () => PdfTextJoinChosen | null;
  /** A box of the page's `read` taken in, or out where it was in; one of another page starts afresh. */
  readonly toggle: (page: number, box: TextBox, read: readonly TextBox[]) => void;
  /** The choice emptied. */
  readonly clear: () => void;
  /** The page's boxes read again: each chosen one as it now reads, those no longer there left out. */
  readonly keep: (page: number, read: readonly TextBox[]) => void;
  readonly subscribe: (listener: () => void) => () => void;
};

const linesOf = (box: TextBox) => JSON.stringify(box.lines);

/** The boxes of `read` that are among `chosen`, by their lines, in `read`'s order. */
const among = (read: readonly TextBox[], chosen: readonly TextBox[]): TextBox[] => {
  const lines = new Set(chosen.map(linesOf));
  return read.filter((box) => !box.added && lines.has(linesOf(box)));
};

export const PdfTextJoinChoice = {
  create: (): PdfTextJoinChoice => {
    let chosen: PdfTextJoinChosen | null = null;
    const listeners = new Set<() => void>();
    const set = (next: PdfTextJoinChosen | null) => {
      chosen = next && next.boxes.length > 0 ? next : null;
      for (const listener of [...listeners]) listener();
    };
    return {
      get: () => chosen,
      toggle: (page, box, read) => {
        const id = textBoxId(box);
        const boxes = chosen?.page === page ? chosen.boxes : [];
        const there = boxes.some((each) => textBoxId(each) === id);
        const next = there ? boxes.filter((each) => textBoxId(each) !== id) : [...boxes, box];
        set({ page, boxes: among(read, next), read });
      },
      clear: () => {
        if (chosen) set(null);
      },
      keep: (page, read) => {
        if (chosen?.page !== page || chosen.read === read) return;
        set({ page, boxes: among(read, chosen.boxes), read });
      },
      subscribe: (listener) => {
        listeners.add(listener);
        return () => listeners.delete(listener);
      },
    };
  },
} as const;
