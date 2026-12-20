// What differs between two PDFs' text (docs/specs/035-pdf-documents/document-tools.md "Comparing"): their pages
// matched by their words, then each matched pair's words compared, each run that differs one difference with where
// it sits in each page's text. Pure, so it runs in the engine's worker and is tested without one.
import {
  PDF_COMPARE_MAX_EDITS,
  PDF_COMPARE_PAGE_MATCH,
  PDF_COMPARE_SIGNATURE_HASHES,
} from './limits';
import { matchPages, pageSignatures, type ComparedPages } from './compare-pages';
import { pageWordsOf, wordRuns, type PageWords, type WordRange } from './compare-words';

export type { ComparedPages } from './compare-pages';

/** Where a difference's words sit in its page's text, in UTF-16 units: `from` up to but not including `to`. */
export type TextSpan = { readonly from: number; readonly to: number };

/** One difference, as the list names it; `left` and `right` are page indexes from 0. */
export type CompareDifference =
  | {
      readonly kind: 'replaced' | 'inserted' | 'deleted';
      readonly left: number;
      readonly right: number;
      /** What was deleted, on the left page; null for an insertion. */
      readonly leftSpan: TextSpan | null;
      /** What was inserted, on the right page; null for a deletion. */
      readonly rightSpan: TextSpan | null;
      /** The words deleted and inserted, spacing as one space; empty where none are. */
      readonly leftWords: string;
      readonly rightWords: string;
    }
  | { readonly kind: 'throughout' | 'moved'; readonly left: number; readonly right: number }
  | { readonly kind: 'added'; readonly right: number }
  | { readonly kind: 'removed'; readonly left: number };

export type CompareDifferenceKind = CompareDifference['kind'];

export type PdfComparison =
  | {
      readonly ok: true;
      readonly rows: readonly ComparedPages[];
      readonly differences: readonly CompareDifference[];
    }
  /** Fewer than half the shorter side's pages match: `matched` of its `pages`. */
  | { readonly ok: false; readonly matched: number; readonly pages: number };

export type CompareLimits = {
  readonly pageMatch: number;
  readonly hashes: number;
  readonly maxEdits: number;
};

const LIMITS: CompareLimits = {
  pageMatch: PDF_COMPARE_PAGE_MATCH,
  hashes: PDF_COMPARE_SIGNATURE_HASHES,
  maxEdits: PDF_COMPARE_MAX_EDITS,
};

const spanOf = (words: PageWords, range: WordRange): TextSpan | null =>
  range.to > range.from ? { from: words.starts[range.from]!, to: words.ends[range.to - 1]! } : null;

const wordsIn = (text: string, span: TextSpan | null): string =>
  span ? text.slice(span.from, span.to).replace(/\s+/gu, ' ') : '';

/** The differences within one matched pair, in the order its words read. */
function pairDifferences(
  left: { text: string; words: PageWords; page: number },
  right: { text: string; words: PageWords; page: number },
  maxEdits: number,
): CompareDifference[] {
  const runs = wordRuns(left.words.words, right.words.words, maxEdits);
  if (!runs) return [{ kind: 'throughout', left: left.page, right: right.page }];
  return runs.map((run) => {
    const leftSpan = spanOf(left.words, run.left);
    const rightSpan = spanOf(right.words, run.right);
    return {
      kind: run.kind,
      left: left.page,
      right: right.page,
      leftSpan,
      rightSpan,
      leftWords: wordsIn(left.text, leftSpan),
      rightWords: wordsIn(right.text, rightSpan),
    };
  });
}

/** What differs between the pages' texts of `left` and `right`, the older on the left. */
export function compareTexts(
  left: readonly string[],
  right: readonly string[],
  limits: CompareLimits = LIMITS,
): PdfComparison {
  const leftWords = left.map(pageWordsOf);
  const rightWords = right.map(pageWordsOf);
  const least = Math.ceil(limits.pageMatch * limits.hashes);
  const { rows, matched } = matchPages(
    pageSignatures(
      leftWords.map((page) => page.words),
      limits.hashes,
    ),
    pageSignatures(
      rightWords.map((page) => page.words),
      limits.hashes,
    ),
    least,
  );
  const pages = Math.min(left.length, right.length);
  if (matched * 2 < pages) return { ok: false, matched, pages };
  const differences = rows.flatMap((row): CompareDifference[] => {
    if (row.kind === 'added' || row.kind === 'removed') return [row];
    const words = pairDifferences(
      { text: left[row.left]!, words: leftWords[row.left]!, page: row.left },
      { text: right[row.right]!, words: rightWords[row.right]!, page: row.right },
      limits.maxEdits,
    );
    return row.kind === 'moved'
      ? [{ kind: 'moved', left: row.left, right: row.right }, ...words]
      : words;
  });
  return { ok: true, rows, differences };
}

/** How many differences of each kind, for the summary. */
export function compareCounts(
  differences: readonly CompareDifference[],
): Readonly<Record<CompareDifferenceKind, number>> {
  const counts: Record<CompareDifferenceKind, number> = {
    replaced: 0,
    inserted: 0,
    deleted: 0,
    throughout: 0,
    moved: 0,
    added: 0,
    removed: 0,
  };
  for (const difference of differences) counts[difference.kind] += 1;
  return counts;
}
