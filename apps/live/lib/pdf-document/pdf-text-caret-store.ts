// Where the caret is among a PDF's text boxes (docs/specs/035-pdf-documents/editing-text.md "Formatting",
// "Together"): the box it stands in, on which page, and what is selected there, so the toolbar and the Format menu
// change that box though they live outside its page; and when it was last keyed there, which holds the box for the
// person typing. The page that opened the box keeps it current and says how its caret's field is focused again once a
// format is applied. Pure: a value and its listeners.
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
  /** When the caret was placed in its box or last keyed there, by the store's clock; null with no caret. */
  keyedAt: () => number | null;
  /** A key pressed, or text put in, with the caret in its box. */
  keyed: () => void;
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

const sameBox = (one: PdfTextCaretAt | null, other: PdfTextCaretAt) =>
  one !== null && one.page === other.page && one.box === other.box;

export const PdfTextCaretStore = {
  /** `now`: the clock the keys are timed by. */
  create: (now: () => number = Date.now): PdfTextCaretStore => {
    let at: PdfTextCaretAt | null = null;
    let keyedAt: number | null = null;
    let focus: (() => void) | null = null;
    const listeners = new Set<() => void>();
    const tell = () => {
      for (const listener of [...listeners]) listener();
    };
    return {
      get: () => at,
      set: (next) => {
        if (same(at, next)) return;
        if (!next) keyedAt = null;
        else if (!sameBox(at, next)) keyedAt = now();
        at = next;
        tell();
      },
      keyedAt: () => keyedAt,
      keyed: () => {
        if (!at) return;
        keyedAt = now();
        tell();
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
