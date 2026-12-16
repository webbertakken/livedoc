// Where the caret is among a PDF's text boxes (docs/specs/035-pdf-documents/editing-text.md "Formatting"): the box it
// stands in, on which page, and what is selected there, so the toolbar and the Format menu change that box though they
// live outside its page. The page that opened the box keeps it current and says how its caret's field is focused
// again once a format is applied. Pure: a value and its listeners.
import type { TextBox, TextBoxLaidOut } from '@livedoc/pdf-documents';

/** The caret's box: its page, the box, the selection in its words, and the box as last laid out. */
export type PdfTextCaretAt = {
  readonly page: number;
  readonly box: TextBox;
  readonly start: number;
  readonly end: number;
  readonly laid: TextBoxLaidOut;
};

export type PdfTextCaretStore = {
  get: () => PdfTextCaretAt | null;
  /** The page's caret moved, or left its box (null). */
  set: (at: PdfTextCaretAt | null) => void;
  subscribe: (listener: () => void) => () => void;
  /** The caret's field focused again, by the page that holds it. */
  refocus: () => void;
  /** Set by the page holding the caret: how its field is focused. Answers its release, which leaves another's be. */
  onRefocus: (focus: () => void) => () => void;
};

const same = (one: PdfTextCaretAt | null, other: PdfTextCaretAt | null) =>
  one === other ||
  (one !== null &&
    other !== null &&
    one.page === other.page &&
    one.box === other.box &&
    one.start === other.start &&
    one.end === other.end &&
    one.laid === other.laid);

export const PdfTextCaretStore = {
  create: (): PdfTextCaretStore => {
    let at: PdfTextCaretAt | null = null;
    let focus: (() => void) | null = null;
    const listeners = new Set<() => void>();
    return {
      get: () => at,
      set: (next) => {
        if (same(at, next)) return;
        at = next;
        for (const listener of [...listeners]) listener();
      },
      subscribe: (listener) => {
        listeners.add(listener);
        return () => listeners.delete(listener);
      },
      refocus: () => focus?.(),
      onRefocus: (next) => {
        focus = next;
        return () => {
          if (focus === next) focus = null;
        };
      },
    };
  },
} as const;
