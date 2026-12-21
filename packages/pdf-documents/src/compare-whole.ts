// Compare text only (docs/specs/035-pdf-documents/document-tools.md "Options"): each side's pages' words read as one
// list, pages not matched. Words found exactly once on each side, in the same order on both, are anchors (patience
// difference); the words between two anchors are compared by the fewest inserted and deleted, and a stretch past the
// budget is one replaced. Each run is then cut at the pages it crosses, one difference a page. Pure, as compareTexts is.
import { PDF_COMPARE_MAX_EDITS } from './limits';
import {
  numberedWords,
  numberRuns,
  pageWordsOf,
  spanWords,
  wordSpan,
  type PageWords,
  type WordRange,
  type WordRun,
} from './compare-words';
import type { CompareDifference, PdfComparison } from './compare-texts';
import type { ComparedPages } from './compare-pages';

/** A pair of word indexes, one a side, holding the same word found once on each. */
type Anchor = readonly [left: number, right: number];

/** Words found exactly once in `a` and once in `b`, paired, in `a`'s order. */
function uniquePairs(a: Int32Array, b: Int32Array): Anchor[] {
  // For each word number: where it was seen in `a` (or -2 for more than once), and the same for `b`.
  const seen = (words: Int32Array): Map<number, number> => {
    const at = new Map<number, number>();
    words.forEach((word, index) => at.set(word, at.has(word) ? -2 : index));
    return at;
  };
  const inA = seen(a);
  const inB = seen(b);
  const pairs: Anchor[] = [];
  inA.forEach((left, word) => {
    const right = inB.get(word);
    if (left >= 0 && right !== undefined && right >= 0) pairs.push([left, right]);
  });
  return pairs.sort((x, y) => x[0] - y[0]);
}

/** The longest run of `pairs` rising on both sides (patience sorting): the anchors, in order. */
export function anchorsOf(a: Int32Array, b: Int32Array): Anchor[] {
  const pairs = uniquePairs(a, b);
  // tops[n]: the pair ending the best rising run of n + 1 pairs found so far; before[k]: the pair before pair k.
  const tops: number[] = [];
  const before = new Int32Array(pairs.length).fill(-1);
  pairs.forEach(([, right], k) => {
    let low = 0;
    let high = tops.length;
    while (low < high) {
      const middle = (low + high) >> 1;
      if (pairs[tops[middle]!]![1] < right) low = middle + 1;
      else high = middle;
    }
    if (low > 0) before[k] = tops[low - 1]!;
    tops[low] = k;
  });
  const anchors: Anchor[] = [];
  for (let k = tops.at(-1) ?? -1; k >= 0; k = before[k]!) anchors.push(pairs[k]!);
  return anchors.reverse();
}

/** The runs where `b` differs from `a`: between each two anchors by the fewest edits, else one replaced. */
export function wholeRuns(a: Int32Array, b: Int32Array, most: number): WordRun[] {
  const runs: WordRun[] = [];
  let x = 0;
  let y = 0;
  for (const [left, right] of [...anchorsOf(a, b), [a.length, b.length] as const]) {
    const found = numberRuns(a.subarray(x, left), b.subarray(y, right), most, x, y);
    if (found) runs.push(...found);
    else
      runs.push({
        kind: left > x ? (right > y ? 'replaced' : 'deleted') : 'inserted',
        left: { from: x, to: left },
        right: { from: y, to: right },
      });
    x = left + 1;
    y = right + 1;
  }
  return runs;
}

/** One side's pages as one list of words: each page's words, and where each page's first word sits in the list. */
type Side = {
  readonly texts: readonly string[];
  readonly pages: readonly PageWords[];
  readonly starts: Int32Array;
};

function sideOf(texts: readonly string[]): Side {
  const pages = texts.map(pageWordsOf);
  const starts = new Int32Array(pages.length);
  pages.reduce((at, page, index) => {
    starts[index] = at;
    return at + page.words.length;
  }, 0);
  return { texts, pages, starts };
}

/** The page holding the word at `index` in the side's list; past the last word, the last page. */
function pageAt(side: Side, index: number): number {
  let low = 0;
  let high = side.starts.length;
  while (low < high) {
    const middle = (low + high) >> 1;
    if (side.starts[middle]! <= index) low = middle + 1;
    else high = middle;
  }
  return Math.max(0, low - 1);
}

/** A range of the side's list cut at its pages: each piece a page and the range within it. */
function piecesOf(side: Side, range: WordRange): { page: number; range: WordRange }[] {
  const pieces: { page: number; range: WordRange }[] = [];
  let from = range.from;
  while (from < range.to) {
    const page = pageAt(side, from);
    const start = side.starts[page]!;
    const to = Math.min(range.to, start + side.pages[page]!.words.length);
    pieces.push({ page, range: { from: from - start, to: to - start } });
    from = to;
  }
  return pieces;
}

/** A run cut at the pages it crosses on either side, its pieces paired in order: one difference a page. */
function runDifferences(left: Side, right: Side, run: WordRun): CompareDifference[] {
  const lefts = piecesOf(left, run.left);
  const rights = piecesOf(right, run.right);
  return Array.from({ length: Math.max(lefts.length, rights.length) }, (_, at) => {
    const l = lefts[at];
    const r = rights[at];
    const leftSpan = l ? wordSpan(left.pages[l.page]!, l.range) : null;
    const rightSpan = r ? wordSpan(right.pages[r.page]!, r.range) : null;
    const leftPage = l?.page ?? pageAt(left, run.left.to);
    const rightPage = r?.page ?? pageAt(right, run.right.to);
    return {
      kind: l ? (r ? 'replaced' : 'deleted') : 'inserted',
      left: leftPage,
      right: rightPage,
      leftSpan,
      rightSpan,
      leftWords: spanWords(left.texts[leftPage]!, leftSpan),
      rightWords: spanWords(right.texts[rightPage]!, rightSpan),
    };
  });
}

/** Page 1 beside page 1, and so on; a page past the other side's last beside none. */
function rowsOf(left: number, right: number): ComparedPages[] {
  return Array.from({ length: Math.max(left, right) }, (_, at): ComparedPages => {
    if (at >= left) return { kind: 'added', right: at };
    if (at >= right) return { kind: 'removed', left: at };
    return { kind: 'matched', left: at, right: at };
  });
}

/** What differs between the whole texts of `left` and `right`, the older on the left, pages not matched. */
export function compareWholeTexts(
  left: readonly string[],
  right: readonly string[],
  maxEdits: number = PDF_COMPARE_MAX_EDITS,
): Extract<PdfComparison, { ok: true }> & { readonly words: number } {
  const leftSide = sideOf(left);
  const rightSide = sideOf(right);
  const [a, b] = numberedWords(
    leftSide.pages.flatMap((page) => page.words),
    rightSide.pages.flatMap((page) => page.words),
  );
  const differences = wholeRuns(a, b, maxEdits).flatMap((run) =>
    runDifferences(leftSide, rightSide, run),
  );
  return {
    ok: true,
    rows: rowsOf(left.length, right.length),
    differences,
    words: a.length + b.length,
  };
}
