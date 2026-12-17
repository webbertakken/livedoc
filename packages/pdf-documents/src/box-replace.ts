// A text box's words found and replaced (docs/specs/035-pdf-documents/editing-text.md "Find and replace"): a query is
// found in the words as Find reads a page's text, and each match is replaced in the look and the format of the first
// character it replaces, so a word replaced in bold stays bold. Pure: text and numbers only.
import { BoxText } from './box-text';
import { TextFind, type TextFindOptions } from './text-find';
import type { TextSpan } from './text-range';

export const BoxReplace = {
  /** Every match of `query` in the words, in order, none overlapping. */
  spans: (text: BoxText, query: string, options: TextFindOptions = {}): TextSpan[] =>
    TextFind.spans(BoxText.plain(text), query, options),

  /** The words with each of `spans` (in order, none overlapping) replaced by `put`; the very words with none. */
  put: (text: BoxText, spans: readonly TextSpan[], put: string): BoxText =>
    // Last first: a replacement never moves the matches before it.
    [...spans].reverse().reduce((out, [from, to]) => BoxText.swap(out, from, to, put), text),

  /** How many characters the words hold: what `PDF_TEXT_BOX_MAX_CHARS` limits. */
  length: (text: BoxText): number => BoxText.plain(text).length,
} as const;
