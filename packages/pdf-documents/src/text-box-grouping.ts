// A page's text boxes as people corrected them (docs/specs/035-pdf-documents/editing-text.md "Split and Join"): a box
// split at the caret, boxes joined, each a **claim** of fragments, line by line. A page's boxes are its edits' boxes
// first, then its boxes grouped by hand, each in the order of its first fragment, unless a box before it holds one of
// its fragments; then the rest of its fragments by tags or geometry. Each box stands in the page's order where its first
// fragment's box stood as read. Pure: numbers and text only.
import { TextBoxes, type TextBox, type TextBoxContext } from './text-boxes';
import type { TextFragment } from './text-fragment';

/** A box's fragments, a list a line, as page object indexes. */
export type BoxLines = readonly (readonly number[])[];

/** A page's claims, the first winning a fragment two of them name. */
export type PageClaims = readonly BoxLines[];

const firstOf = (lines: BoxLines): number => lines[0]?.[0] ?? -1;

const byFirst = (claims: readonly BoxLines[]): BoxLines[] =>
  [...claims].sort((a, b) => firstOf(a) - firstOf(b));

/** The claim's fragments, line by line; null where it names one the page lacks, one twice, or none. */
function fragmentsOf(
  claim: BoxLines,
  byIndex: ReadonlyMap<number, TextFragment>,
  taken: ReadonlySet<number>,
): TextFragment[][] | null {
  if (claim.length === 0) return null;
  const seen = new Set<number>();
  const lines: TextFragment[][] = [];
  for (const line of claim) {
    if (line.length === 0) return null;
    const fragments: TextFragment[] = [];
    for (const at of line) {
      const fragment = byIndex.get(at);
      if (!fragment || seen.has(at) || taken.has(at)) return null;
      seen.add(at);
      fragments.push(fragment);
    }
    lines.push(fragments);
  }
  const all = lines.flat();
  // One direction, and text that can be typed never with text that cannot.
  const one = all.every(
    (each) => each.angle === all[0]!.angle && each.readable === all[0]!.readable,
  );
  return one ? lines : null;
}

/** The part of a box before position `at` in its fragments, and the rest, line by line. */
function partAt(box: TextBox, at: number): [BoxLines, BoxLines] {
  const before: number[][] = [];
  const after: number[][] = [];
  let position = 0;
  for (const line of box.lines) {
    const head = line.filter((_each, index) => position + index < at);
    const tail = line.slice(head.length);
    if (head.length > 0) before.push(head);
    if (tail.length > 0) after.push(tail);
    position += line.length;
  }
  return [before, after];
}

export const TextBoxGrouping = {
  /** A page's fragments as its boxes: `claims` first, in their order, then the rest as `TextBoxes.group` reads them. */
  group: (
    fragments: readonly TextFragment[],
    context: TextBoxContext,
    claims: PageClaims,
  ): TextBox[] => {
    const read = TextBoxes.group(fragments, context);
    if (claims.length === 0) return read;
    const byIndex = new Map(fragments.map((fragment) => [fragment.at, fragment]));
    const taken = new Set<number>();
    const claimed: TextBox[] = [];
    for (const claim of claims) {
      const lines = fragmentsOf(claim, byIndex, taken);
      if (!lines) continue;
      for (const fragment of lines.flat()) taken.add(fragment.at);
      claimed.push(TextBoxes.ofLines(lines, lines[0]![0]!.angle));
    }
    if (claimed.length === 0) return read;
    // Where each fragment stood as read: its box's place, then its own within the box.
    const rank = new Map<number, number>();
    read.forEach((box, at) =>
      box.fragments.forEach((fragment, within) =>
        rank.set(fragment, at * fragments.length + within),
      ),
    );
    const rest = TextBoxes.group(
      fragments.filter((fragment) => !taken.has(fragment.at)),
      context,
    );
    const rankOf = (box: TextBox) => rank.get(box.fragments[0]!) ?? Infinity;
    return [...claimed, ...rest].sort((a, b) => rankOf(a) - rankOf(b));
  },

  /**
   * Where a box parts at the caret, `offset` in its words: before the fragment the caret is in, or where it stands
   * between two; in the first fragment, after it. Null for a box that is not split: of one fragment, added, or of text
   * that cannot be typed.
   */
  splitAt: (box: TextBox, offset: number): [BoxLines, BoxLines] | null => {
    if (box.added || !box.readable) return null;
    // Where each fragment's words start in the box's: its first run's.
    const starts = new Map<number, number>();
    let at = 0;
    for (const run of box.runs) {
      if (!starts.has(run.look)) starts.set(run.look, at);
      at += run.text.length;
    }
    let part = -1;
    box.fragments.forEach((fragment, position) => {
      const start = starts.get(fragment);
      if (position === 0 || start === undefined) return;
      if (part === -1 || start <= offset) part = position;
    });
    return part === -1 ? null : partAt(box, part);
  },

  /** The boxes as one, each one's lines after the last one's; null unless two or more, of typed text, at one angle. */
  joined: (boxes: readonly TextBox[]): BoxLines | null => {
    if (boxes.length < 2) return null;
    const angle = boxes[0]!.angle;
    if (boxes.some((box) => box.added || !box.readable || box.angle !== angle)) return null;
    return boxes.flatMap((box) => box.lines);
  },

  /** A page's claims: its edits' boxes, then its groupings, each by its first fragment. */
  claims: (edits: readonly BoxLines[], groups: readonly BoxLines[]): PageClaims => [
    ...byFirst(edits),
    ...byFirst(groups),
  ],
} as const;
