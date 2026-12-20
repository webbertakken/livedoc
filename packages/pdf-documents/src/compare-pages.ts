// Which pages of two PDFs are one another (docs/specs/035-pdf-documents/document-tools.md "Matching pages"): how alike
// two pages are is the share of their distinct words they hold in common, estimated from a few hashes of each page's
// words (a MinHash signature), so two thousand pages a side are weighed against each other in a fraction of a second.
// Pages are matched in order, the pairs together the most alike; a page added on one side and removed from the other
// that are alike enough are one page moved.

/** A page's signature: for each of its hashes, the least it gives any of the page's words. */
export type PageSignature = Uint32Array;

/** Two pages as Compare shows them side by side: one row of the view. */
export type ComparedPages =
  | { readonly kind: 'matched' | 'moved'; readonly left: number; readonly right: number }
  | { readonly kind: 'added'; readonly right: number }
  | { readonly kind: 'removed'; readonly left: number };

/** How the pages of two PDFs match: the rows, in the right side's order, and how many pages are matched or moved. */
export type PagesMatched = { readonly rows: readonly ComparedPages[]; readonly matched: number };

// A signature's slot for a page with no words: never a word's, since every word's hash is below it.
const NONE = 0xffffffff;

// Murmur3's finaliser: every bit of the input moves every bit of the output.
function mixed(value: number): number {
  let h = value;
  h = Math.imul(h ^ (h >>> 16), 0x85ebca6b);
  h = Math.imul(h ^ (h >>> 13), 0xc2b2ae35);
  return (h ^ (h >>> 16)) >>> 0;
}

function wordHash(word: string): number {
  let h = 0x811c9dc5;
  for (let at = 0; at < word.length; at += 1) h = Math.imul(h ^ word.charCodeAt(at), 0x01000193);
  return h >>> 0;
}

const seedsOf = (count: number): Uint32Array =>
  Uint32Array.from({ length: count }, (_, n) => mixed(Math.imul(n + 1, 0x9e3779b9)));

/** Each page's signature of `hashes` slots, from its words. */
export function pageSignatures(
  pages: readonly (readonly string[])[],
  hashes: number,
): readonly PageSignature[] {
  const seeds = seedsOf(hashes);
  return pages.map((words) => {
    const signature = new Uint32Array(hashes).fill(NONE);
    for (const word of new Set(words)) {
      const base = wordHash(word);
      for (let slot = 0; slot < hashes; slot += 1) {
        const hash = Math.min(mixed(base ^ seeds[slot]!), NONE - 1);
        if (hash < signature[slot]!) signature[slot] = hash;
      }
    }
    return signature;
  });
}

/** How many slots two signatures share: of all of them, the estimate of how alike their pages are. */
export function slotsAlike(a: PageSignature, b: PageSignature): number {
  let same = 0;
  for (let slot = 0; slot < a.length; slot += 1) if (a[slot] === b[slot]) same += 1;
  return same;
}

/**
 * The pages of `left` and `right` matched: in order, each pair at least `least` slots alike, the pairs together the
 * most alike; then pages left unmatched on both sides at least that alike paired as moved, the most alike first.
 */
export function matchPages(
  left: readonly PageSignature[],
  right: readonly PageSignature[],
  least: number,
): PagesMatched {
  const n = left.length;
  const m = right.length;
  const width = m + 1;
  const best = new Int32Array((n + 1) * width);
  const alike = (i: number, j: number): number => {
    const same = slotsAlike(left[i]!, right[j]!);
    return same >= least ? same : 0;
  };
  for (let i = 1; i <= n; i += 1)
    for (let j = 1; j <= m; j += 1) {
      const pair = alike(i - 1, j - 1);
      const skip = Math.max(best[(i - 1) * width + j]!, best[i * width + j - 1]!);
      best[i * width + j] = pair > 0 ? Math.max(skip, best[(i - 1) * width + j - 1]! + pair) : skip;
    }

  // Back from the end: a pair where it made the best, else the side that kept it.
  const pairedLeft = new Int32Array(n).fill(-1);
  const pairedRight = new Int32Array(m).fill(-1);
  for (let i = n, j = m; i > 0 && j > 0;) {
    const here = best[i * width + j]!;
    const pair = alike(i - 1, j - 1);
    if (pair > 0 && here === best[(i - 1) * width + j - 1]! + pair) {
      pairedLeft[i - 1] = j - 1;
      pairedRight[j - 1] = i - 1;
      i -= 1;
      j -= 1;
    } else if (here === best[(i - 1) * width + j]) i -= 1;
    else j -= 1;
  }

  const moved = movedPages(left, right, pairedLeft, pairedRight, least);
  return { rows: rowsOf(pairedLeft, pairedRight, moved), matched: countMatched(pairedLeft) };
}

const countMatched = (paired: Int32Array): number => paired.filter((right) => right >= 0).length;

/** Pages unmatched on both sides paired as moved, the most alike first: each pairing written into both sides. */
function movedPages(
  left: readonly PageSignature[],
  right: readonly PageSignature[],
  pairedLeft: Int32Array,
  pairedRight: Int32Array,
  least: number,
): Map<number, number> {
  const candidates: { left: number; right: number; same: number }[] = [];
  pairedLeft.forEach((paired, i) => {
    if (paired >= 0) return;
    pairedRight.forEach((back, j) => {
      if (back >= 0) return;
      const same = slotsAlike(left[i]!, right[j]!);
      if (same >= least) candidates.push({ left: i, right: j, same });
    });
  });
  candidates.sort((a, b) => b.same - a.same || a.right - b.right || a.left - b.left);
  // The right page each moved left page sits beside.
  const moved = new Map<number, number>();
  const taken = new Set<number>();
  for (const candidate of candidates) {
    if (moved.has(candidate.left) || taken.has(candidate.right)) continue;
    moved.set(candidate.left, candidate.right);
    taken.add(candidate.right);
  }
  for (const [i, j] of moved) {
    pairedLeft[i] = j;
    pairedRight[j] = i;
  }
  return moved;
}

/**
 * The view's rows: the right side's pages in order, each beside its match (a moved one beside its own), and each
 * left page matched by none where the order puts it, before the right page the next left page is matched with.
 */
function rowsOf(
  pairedLeft: Int32Array,
  pairedRight: Int32Array,
  moved: ReadonlyMap<number, number>,
): ComparedPages[] {
  const rows: ComparedPages[] = [];
  let i = 0;
  const removedUpTo = (end: number) => {
    for (; i < end; i += 1) {
      if (pairedLeft[i]! < 0) rows.push({ kind: 'removed', left: i });
    }
  };
  pairedRight.forEach((back, j) => {
    if (back < 0) {
      rows.push({ kind: 'added', right: j });
      return;
    }
    if (moved.get(back) === j) {
      rows.push({ kind: 'moved', left: back, right: j });
      return;
    }
    removedUpTo(back);
    rows.push({ kind: 'matched', left: back, right: j });
    i = Math.max(i, back + 1);
  });
  removedUpTo(pairedLeft.length);
  return rows;
}
