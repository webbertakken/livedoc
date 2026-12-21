// What Find text to redact looks for in a page's text (docs/specs/035-pdf-documents/redaction-and-protection.md
// "Finding text to redact"): a word or phrase, a list (one a line, each searched), or patterns; matches overlapping on
// a page made one. Pure.
import { joinedSpans, RedactionPatterns, type RedactionPattern } from './redaction-patterns';
import { TextFind, type TextFindOptions } from './text-find';
import type { TextSpan } from './text-range';

export type RedactionSearch =
  | { readonly by: 'words'; readonly words: string; readonly options: TextFindOptions }
  | { readonly by: 'list'; readonly list: string; readonly options: TextFindOptions }
  | { readonly by: 'patterns'; readonly patterns: readonly RedactionPattern[] };

/** A list's lines that are searched: each trimmed, those only spaces passed over. */
const linesOf = (list: string): string[] =>
  list
    .split(/\r?\n/u)
    .map((line) => line.trim())
    .filter((line) => line.length > 0);

export const RedactionFind = {
  /** Whether the search asks for nothing: no words, no line of a list, no pattern. */
  isEmpty: (search: RedactionSearch): boolean =>
    search.by === 'words'
      ? search.words.trim().length === 0
      : search.by === 'list'
        ? linesOf(search.list).length === 0
        : search.patterns.length === 0,

  /** The spans of `text` the search finds, in order, those overlapping made one. */
  spans: (text: string, search: RedactionSearch): TextSpan[] => {
    if (search.by === 'words')
      return joinedSpans(TextFind.spans(text, search.words, search.options));
    if (search.by === 'list')
      return joinedSpans(
        linesOf(search.list).flatMap((line) => TextFind.spans(text, line, search.options)),
      );
    return joinedSpans(
      search.patterns.flatMap((pattern) => RedactionPatterns.spans(text, pattern)),
    );
  },
} as const;
