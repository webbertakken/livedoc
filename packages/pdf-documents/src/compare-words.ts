// A page's words as Compare reads them, and where two pages' words differ (docs/specs/035-pdf-documents/
// document-tools.md "Matching pages", "Word differences"): words are runs of letters, marks and digits, and every other
// character but spacing is a word of its own, so a change in spacing alone is no difference. Two lists of words are
// compared by the fewest words inserted and deleted (Myers' difference), which stops past a budget so a page rewritten
// costs no more than one changed throughout.
import type { TextSpan } from './text-range';

/** A page's words, each with where it sits in the page's text, in UTF-16 units: `starts[n]` to `ends[n]`. */
export type PageWords = {
  readonly words: readonly string[];
  readonly starts: Int32Array;
  readonly ends: Int32Array;
};

/** Word indexes, from `from` up to but not including `to`; empty where `from` is `to`. */
export type WordRange = { readonly from: number; readonly to: number };

/** A run of words that differ: deleted from the left, inserted on the right, or both at once (replaced). */
export type WordRun = {
  readonly kind: 'replaced' | 'inserted' | 'deleted';
  readonly left: WordRange;
  readonly right: WordRange;
};

/** Where a range of words sits in its page's text; null where the range is empty. */
export const wordSpan = (words: PageWords, range: WordRange): TextSpan | null =>
  range.to > range.from ? [words.starts[range.from]!, words.ends[range.to - 1]!] : null;

/** The words of a span of a page's text, spacing as one space; empty where there is no span. */
export const spanWords = (text: string, span: TextSpan | null): string =>
  span ? text.slice(span[0], span[1]).replace(/\s+/gu, ' ') : '';

const WORD = /[\p{L}\p{M}\p{N}]+|[^\s\p{L}\p{M}\p{N}]/gu;

/** The words of a page's text, in order, spacing dropped. */
export function pageWordsOf(text: string): PageWords {
  const words: string[] = [];
  const starts: number[] = [];
  const ends: number[] = [];
  for (const found of text.matchAll(WORD)) {
    words.push(found[0]);
    starts.push(found.index);
    ends.push(found.index + found[0].length);
  }
  return { words, starts: Int32Array.from(starts), ends: Int32Array.from(ends) };
}

/** Each word as a number, the same word the same number on both sides, so comparing is comparing numbers. */
export function numberedWords(
  left: readonly string[],
  right: readonly string[],
): readonly [Int32Array, Int32Array] {
  const numbers = new Map<string, number>();
  const numberOf = (word: string): number => {
    const known = numbers.get(word);
    if (known !== undefined) return known;
    numbers.set(word, numbers.size);
    return numbers.size - 1;
  };
  return [Int32Array.from(left, numberOf), Int32Array.from(right, numberOf)];
}

// One step of the path through the two lists, as Myers' backtrack finds it: a word kept, deleted or inserted.
const KEPT = 0;
const DELETED = 1;
const INSERTED = 2;

/**
 * The fewest deletions from `a` and insertions from `b` that make one the other, as steps from first to last; null
 * where that takes more than `most`. Each round's furthest reaches are kept, only the ones that round can have, so
 * the whole costs about `most` squared numbers at worst.
 */
function shortestEdit(a: Int32Array, b: Int32Array, most: number): Uint8Array | null {
  const n = a.length;
  const m = b.length;
  const limit = Math.min(n + m, most);
  const middle = limit + 1;
  const reach = new Int32Array(2 * limit + 3);
  const rounds: Int32Array[] = [];
  for (let d = 0; d <= limit; d += 1) {
    for (let k = -d; k <= d; k += 2) {
      const down = k === -d || (k !== d && reach[middle + k - 1]! < reach[middle + k + 1]!);
      let x = down ? reach[middle + k + 1]! : reach[middle + k - 1]! + 1;
      let y = x - k;
      while (x < n && y < m && a[x] === b[y]) {
        x += 1;
        y += 1;
      }
      reach[middle + k] = x;
      if (x >= n && y >= m) {
        rounds.push(reach.slice(middle - d, middle + d + 1));
        return backtrack(rounds, n, m);
      }
    }
    rounds.push(reach.slice(middle - d, middle + d + 1));
  }
  return null;
}

function backtrack(rounds: readonly Int32Array[], n: number, m: number): Uint8Array {
  const steps: number[] = [];
  let x = n;
  let y = m;
  for (let d = rounds.length - 1; d > 0; d -= 1) {
    const before = rounds[d - 1]!;
    const at = (k: number): number => before[k + d - 1]!;
    const k = x - y;
    const down = k === -d || (k !== d && at(k - 1) < at(k + 1));
    const fromK = down ? k + 1 : k - 1;
    const fromX = at(fromK);
    const fromY = fromX - fromK;
    while (x > fromX && y > fromY) {
      steps.push(KEPT);
      x -= 1;
      y -= 1;
    }
    steps.push(down ? INSERTED : DELETED);
    x = fromX;
    y = fromY;
  }
  while (x > 0 && y > 0) {
    steps.push(KEPT);
    x -= 1;
    y -= 1;
  }
  return Uint8Array.from(steps.reverse());
}

/**
 * Where `right`'s words differ from `left`'s, in order: each run of words deleted, inserted, or both beside each other
 * (replaced). Null where more than `most` words are inserted and deleted.
 */
export function wordRuns(
  left: readonly string[],
  right: readonly string[],
  most: number,
): readonly WordRun[] | null {
  const [a, b] = numberedWords(left, right);
  return numberRuns(a, b, most, 0, 0);
}

/**
 * Where numbered words `b` differ from `a`, as `wordRuns` finds them, each run's word indexes moved on by `fromA`
 * and `fromB`: the place of `a` and `b` in longer lists they are cut from. Null past `most`.
 */
export function numberRuns(
  a: Int32Array,
  b: Int32Array,
  most: number,
  fromA: number,
  fromB: number,
): WordRun[] | null {
  // The words both begin and end with are kept without searching.
  let first = 0;
  while (first < a.length && first < b.length && a[first] === b[first]) first += 1;
  let last = 0;
  while (
    last < a.length - first &&
    last < b.length - first &&
    a[a.length - 1 - last] === b[b.length - 1 - last]
  )
    last += 1;
  const steps = shortestEdit(
    a.subarray(first, a.length - last),
    b.subarray(first, b.length - last),
    most,
  );
  if (!steps) return null;
  const runs: WordRun[] = [];
  let x = fromA + first;
  let y = fromB + first;
  let at = 0;
  while (at < steps.length) {
    if (steps[at] === KEPT) {
      x += 1;
      y += 1;
      at += 1;
      continue;
    }
    const fromX = x;
    const fromY = y;
    while (at < steps.length && steps[at] !== KEPT) {
      if (steps[at] === DELETED) x += 1;
      else y += 1;
      at += 1;
    }
    const kind = x > fromX ? (y > fromY ? 'replaced' : 'deleted') : 'inserted';
    runs.push({ kind, left: { from: fromX, to: x }, right: { from: fromY, to: y } });
  }
  return runs;
}
