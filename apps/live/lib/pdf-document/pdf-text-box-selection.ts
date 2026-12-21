// The text box selected in Editing (docs/specs/035-pdf-documents/editing-text.md "Boxes as objects": Selected, Copy,
// Paste): the box whose outline holds the keyboard's focus with no caret in it, kept while focus moves into the menus,
// so Edit > Copy, Cut and Duplicate reach it from outside its page; and a box just written, to be selected once its page
// shows it. Pure: a value and its listeners.
import type { TextBox } from '@livedoc/pdf-documents';
import { textBoxId } from './pdf-text-edit-changes';

/** The box selected: its page, by index, and the box as outlined. */
export type PdfTextBoxSelected = { readonly page: number; readonly box: TextBox };

/** A box to be selected once shown: its page, by index, and its name on it. */
export type PdfTextBoxToSelect = { readonly page: number; readonly name: string };

export type PdfTextBoxSelection = {
  get: () => PdfTextBoxSelected | null;
  /** A box selected, or none (null). */
  set: (next: PdfTextBoxSelected | null) => void;
  /** `name` on `page` to be selected once its page shows it. */
  select: (page: number, name: string) => void;
  /** The box waiting to be selected; null with none. */
  waiting: () => PdfTextBoxToSelect | null;
  /** The box waiting was selected, by the page that shows it. */
  selected: () => void;
  subscribe: (listener: () => void) => () => void;
};

const same = (one: PdfTextBoxSelected | null, other: PdfTextBoxSelected | null) =>
  one === other ||
  (one !== null && other !== null && one.page === other.page && one.box === other.box);

export const PdfTextBoxSelection = {
  create: (): PdfTextBoxSelection => {
    let at: PdfTextBoxSelected | null = null;
    let waiting: PdfTextBoxToSelect | null = null;
    const listeners = new Set<() => void>();
    const tell = () => {
      for (const listener of [...listeners]) listener();
    };
    return {
      get: () => at,
      set: (next) => {
        if (same(at, next)) return;
        at = next;
        tell();
      },
      select: (page, name) => {
        waiting = { page, name };
        tell();
      },
      waiting: () => waiting,
      selected: () => {
        if (!waiting) return;
        waiting = null;
        tell();
      },
      subscribe: (listener) => {
        listeners.add(listener);
        return () => listeners.delete(listener);
      },
    };
  },

  /** Whether `selected` is `box` on `page`, by its name. */
  is: (selected: PdfTextBoxSelected | null, page: number, box: TextBox): boolean =>
    selected !== null && selected.page === page && textBoxId(selected.box) === textBoxId(box),
} as const;
