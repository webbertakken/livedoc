// A page's text boxes (docs/specs/035-pdf-documents/editing-text.md "Text boxes"): its fragments grouped into lines
// and paragraphs, edited as writing. Where the file's tags cover the page each element holding text is a box; else
// the page's geometry decides: a line is fragments on one baseline with word-sized gaps, a paragraph lines below one
// another sharing a left edge, a font and a leading, and a line the page draws keeps what it lies between apart.
// Grouping changes no file. Pure: numbers and text only.
import type { AddedName, AddedTextBoxLook } from './added-text-box';
import type { PagePoint } from './engine-contract';
import { BoxText, type BoxRun } from './box-text';
import type { Segment } from './mark';
import type { PageRules } from './page-rules';
import { INLINE_TAG_TYPES, type TagElement } from './page-tags';
import { intoFrame, outOfFrame, type TextFragment } from './text-fragment';

/** (default) How far apart, in ems of the larger size, two baselines of one line may be: a superscript's shift. */
export const PDF_TEXT_BASELINE_EM = 0.4;
/** (default) The widest gap within a line, in ems; a wider one is a gutter. A word space is a quarter to a third. */
export const PDF_TEXT_WORD_GAP_EM = 1;
/** (default) How far two lines' sizes may differ in one paragraph, in points: a producer's rounding. */
export const PDF_TEXT_SIZE_SLACK_PT = 0.5;
/** (default) How far a paragraph's left edges may differ, in ems. */
export const PDF_TEXT_EDGE_SLACK_EM = 0.5;
/** (default) How much further in a paragraph's first line may stand, in ems: its first-line indent. */
export const PDF_TEXT_INDENT_MAX_EM = 4;
/** (default) The least and the most a line may sit below the last, in ems of its size: set solid to double spaced. */
export const PDF_TEXT_LEADING_MIN = 0.9;
export const PDF_TEXT_LEADING_MAX = 2;
/** (default) How far, as a share, a paragraph's leading may vary once it has one. */
export const PDF_TEXT_LEADING_SLACK = 0.1;

/** (default) How far a box's outline stands clear of its text, in points: a hairline never touching a glyph. */
export const PDF_TEXT_BOX_GAP_PT = 2;
/**
 * (default) The band along a box's outline a drag moves it by, in pixels; only its half outside the outline is reached
 * (editing-text.md "Boxes as objects"). Safe range: 8 to 24.
 */
export const PDF_TEXT_BOX_EDGE_PX = 12;

// A gap wider than this, in ems, reads as a space between two fragments that hold none, whatever the reader read: half
// a monospaced advance, past the side bearings a glyph's ink leaves.
const SPACE_EM = 0.5;
// How far from level or upright a rule may lean in a frame, in points, and how far past the glyphs it may lie.
const RULE_LEAN_PT = 0.5;
// A list item's body is part of its item: its label and its words are one box.
const FOLDED_TAG_TYPES: ReadonlySet<string> = new Set([...INLINE_TAG_TYPES, 'LBody']);

export type TextBox = {
  /** Its fragments' indexes in the page's list of objects, in reading order. */
  readonly fragments: readonly number[];
  /** The same, a list a line. */
  readonly lines: readonly (readonly number[])[];
  /** Its four corners on the page, at its angle: bottom left, bottom right, top right, top left as it reads. */
  readonly corners: readonly [PagePoint, PagePoint, PagePoint, PagePoint];
  /** Its direction, degrees anticlockwise. */
  readonly angle: number;
  /** Its words, its lines joined by a space. */
  readonly text: string;
  /** The same, each character in the look of the fragment it came from (editing-text.md "Typing"). */
  readonly runs: BoxText;
  /** False where its font maps no characters: it is moved and deleted as an object, never typed in. */
  readonly readable: boolean;
  /** Where it was added (editing-text.md "Boxes as objects": Add): its name and its own look; it has no fragments. */
  readonly added?: { readonly name: AddedName; readonly look: AddedTextBoxLook };
  /** The language the file gives its words, BCP 47 (editing-text.md "Typing": Spelling); absent where it gives none. */
  readonly lang?: string;
};

export type PageTextBoxes = {
  /** Whether the page's tags or its geometry grouped it. */
  readonly source: 'tags' | 'geometry';
  readonly boxes: readonly TextBox[];
  /** Whether the page held more fragments than were read (`PDF_PAGE_FRAGMENTS_MAX`). */
  readonly cut: boolean;
  /** The file's own language, BCP 47, an added box's; absent where the file gives none. */
  readonly language?: string;
};

/** What groups a page besides its fragments: the lines it draws, and its tags' blocks of marked content. */
export type TextBoxContext = {
  readonly rules: PageRules | null;
  /** Each block's marked-content ids, in the tags' order; null where the page reads from geometry. */
  readonly blocks: readonly (readonly number[])[] | null;
};

type Line = {
  readonly fragments: readonly TextFragment[];
  readonly left: number;
  readonly right: number;
  readonly baseline: number;
  readonly bottom: number;
  readonly top: number;
  readonly size: number;
  readonly font: string;
  readonly readable: boolean;
};

type Paragraph = { lines: Line[]; left: number; leading: number | null };

/** A rule in a direction's frame: level ones as `[y, from, to]`, upright ones as `[x, from, to]`. */
type FrameRules = { level: [number, number, number][]; upright: [number, number, number][] };

const sizeOf = (a: TextFragment, b: TextFragment): number => Math.max(a.size, b.size);

/** The fragment of a list that holds the most characters: whose look a line takes. */
const mostOf = (fragments: readonly TextFragment[]): TextFragment =>
  fragments.reduce((most, each) => (each.text.length > most.text.length ? each : most));

function segmentsOf(rules: PageRules | null): Segment[] {
  if (!rules) return [];
  const edges = rules.boxes.flatMap(([left, bottom, right, top]): Segment[] => [
    [left, bottom, right, bottom],
    [left, top, right, top],
    [left, bottom, left, top],
    [right, bottom, right, top],
  ]);
  return [...rules.lines, ...edges];
}

function frameRules(segments: readonly Segment[], angle: number): FrameRules {
  const framed: FrameRules = { level: [], upright: [] };
  for (const [x1, y1, x2, y2] of segments) {
    const from = intoFrame({ x: x1, y: y1 }, angle);
    const to = intoFrame({ x: x2, y: y2 }, angle);
    if (Math.abs(from.y - to.y) <= RULE_LEAN_PT)
      framed.level.push([from.y, Math.min(from.x, to.x), Math.max(from.x, to.x)]);
    else if (Math.abs(from.x - to.x) <= RULE_LEAN_PT)
      framed.upright.push([from.x, Math.min(from.y, to.y), Math.max(from.y, to.y)]);
  }
  return framed;
}

function lineOf(fragments: readonly TextFragment[]): Line {
  const most = mostOf(fragments);
  return {
    fragments,
    left: Math.min(...fragments.map((each) => each.rect[0])),
    right: Math.max(...fragments.map((each) => each.rect[2])),
    bottom: Math.min(...fragments.map((each) => each.rect[1])),
    top: Math.max(...fragments.map((each) => each.rect[3])),
    baseline: most.baseline,
    size: most.size,
    font: most.font,
    readable: most.readable,
  };
}

/** Whether an upright rule parts two fragments side by side on a line. */
const parted = (rules: FrameRules, left: TextFragment, right: TextFragment): boolean =>
  rules.upright.some(
    ([x, from, to]) =>
      x >= left.rect[2] - RULE_LEAN_PT &&
      x <= right.rect[0] + RULE_LEAN_PT &&
      from <= left.baseline &&
      to >= left.baseline,
  );

/** One direction's fragments as lines: by baseline, then left to right, parted at a gutter or a rule. */
function linesOf(fragments: readonly TextFragment[], rules: FrameRules): Line[] {
  const sorted = [...fragments].sort((a, b) => b.baseline - a.baseline || a.rect[0] - b.rect[0]);
  const rows: TextFragment[][] = [];
  for (const fragment of sorted) {
    const row = rows[rows.length - 1];
    const anchor = row ? row.reduce((big, each) => (each.size > big.size ? each : big)) : null;
    const near =
      anchor &&
      Math.abs(anchor.baseline - fragment.baseline) <=
        PDF_TEXT_BASELINE_EM * sizeOf(anchor, fragment);
    if (row && near) row.push(fragment);
    else rows.push([fragment]);
  }
  const lines: Line[] = [];
  for (const row of rows) {
    row.sort((a, b) => a.rect[0] - b.rect[0]);
    let run: TextFragment[] = [];
    for (const fragment of row) {
      const last = run[run.length - 1];
      const apart =
        last &&
        (fragment.rect[0] - last.rect[2] > PDF_TEXT_WORD_GAP_EM * sizeOf(last, fragment) ||
          last.readable !== fragment.readable ||
          parted(rules, last, fragment));
      if (apart) {
        lines.push(lineOf(run));
        run = [];
      }
      run.push(fragment);
    }
    if (run.length > 0) lines.push(lineOf(run));
  }
  return lines;
}

/** Whether a level rule lies between a line and the one above it, across both. */
const ruledApart = (rules: FrameRules, above: Line, below: Line): boolean =>
  rules.level.some(
    ([y, from, to]) =>
      y >= below.top - RULE_LEAN_PT &&
      y <= above.bottom + RULE_LEAN_PT &&
      from < Math.min(above.right, below.right) &&
      to > Math.max(above.left, below.left),
  );

/** How well `line` continues `paragraph`, as the gap to its last line; null where it does not. */
function continues(
  paragraph: Paragraph,
  line: Line,
  rules: FrameRules,
  loose: boolean,
): number | null {
  const last = paragraph.lines[paragraph.lines.length - 1]!;
  if (!last.readable || !line.readable || ruledApart(rules, last, line)) return null;
  const gap = last.baseline - line.baseline;
  const size = Math.max(last.size, line.size);
  if (gap <= 0 || gap > PDF_TEXT_LEADING_MAX * size) return null;
  if (loose) return line.left < last.right && line.right > last.left ? gap : null;
  if (gap < PDF_TEXT_LEADING_MIN * size) return null;
  if (last.font !== line.font || Math.abs(last.size - line.size) > PDF_TEXT_SIZE_SLACK_PT)
    return null;
  if (
    paragraph.leading !== null &&
    Math.abs(gap - paragraph.leading) > PDF_TEXT_LEADING_SLACK * paragraph.leading
  )
    return null;
  const slack = PDF_TEXT_EDGE_SLACK_EM * size;
  if (Math.abs(line.left - paragraph.left) <= slack) return gap;
  const indent = paragraph.left - line.left;
  const indented =
    paragraph.lines.length === 1 && indent > 0 && indent <= PDF_TEXT_INDENT_MAX_EM * size;
  return indented ? gap : null;
}

function paragraphsOf(lines: readonly Line[], rules: FrameRules, loose: boolean): Paragraph[] {
  const paragraphs: Paragraph[] = [];
  for (const line of lines) {
    let best: Paragraph | null = null;
    let bestGap = Infinity;
    for (const paragraph of paragraphs) {
      const gap = continues(paragraph, line, rules, loose);
      if (gap !== null && gap < bestGap) {
        best = paragraph;
        bestGap = gap;
      }
    }
    if (!best) {
      paragraphs.push({ lines: [line], left: line.left, leading: null });
      continue;
    }
    const last = best.lines[best.lines.length - 1]!;
    best.leading ??= last.baseline - line.baseline;
    if (best.lines.length === 1) best.left = line.left;
    best.lines.push(line);
  }
  return paragraphs;
}

/** A line's characters, a piece a fragment, a space before one the reader reads one before or that stands apart. */
function linePieces(line: Line): BoxRun[] {
  const pieces: BoxRun[] = [];
  let text = '';
  let last: TextFragment | null = null;
  for (const fragment of line.fragments) {
    const spaced =
      last &&
      (fragment.spaced || fragment.rect[0] - last.rect[2] > SPACE_EM * sizeOf(last, fragment)) &&
      !/\s$/.test(text) &&
      !/^\s/.test(fragment.text);
    if (spaced && last) pieces.push({ text: ' ', look: last.at });
    pieces.push({ text: fragment.text, look: fragment.at });
    text += (spaced ? ' ' : '') + fragment.text;
    last = fragment;
  }
  return pieces;
}

function boxOf(paragraph: Paragraph, angle: number): TextBox {
  const { lines } = paragraph;
  const left = Math.min(...lines.map((line) => line.left));
  const right = Math.max(...lines.map((line) => line.right));
  const bottom = Math.min(...lines.map((line) => line.bottom));
  const top = Math.max(...lines.map((line) => line.top));
  const corner = (x: number, y: number) => outOfFrame({ x, y }, angle);
  const runs = BoxText.of(
    lines.flatMap((line, at) => [
      ...(at > 0 ? [{ text: ' ', look: lines[at - 1]!.fragments.at(-1)!.at }] : []),
      ...linePieces(line),
    ]),
  );
  return {
    fragments: lines.flatMap((line) => line.fragments.map((fragment) => fragment.at)),
    lines: lines.map((line) => line.fragments.map((fragment) => fragment.at)),
    corners: [corner(left, bottom), corner(right, bottom), corner(right, top), corner(left, top)],
    angle,
    text: BoxText.plain(runs),
    runs,
    readable: lines.every((line) => line.readable),
  };
}

/** Fragments as boxes, each direction on its own, in the order each box's first fragment is drawn. */
function geometryBoxes(
  fragments: readonly TextFragment[],
  segments: readonly Segment[],
  loose: boolean,
): TextBox[] {
  const byAngle = new Map<number, TextFragment[]>();
  for (const fragment of fragments) {
    const list = byAngle.get(fragment.angle);
    if (list) list.push(fragment);
    else byAngle.set(fragment.angle, [fragment]);
  }
  const boxes: TextBox[] = [];
  for (const [angle, list] of byAngle) {
    const rules = frameRules(segments, angle);
    for (const paragraph of paragraphsOf(linesOf(list, rules), rules, loose)) {
      const box = boxOf(paragraph, angle);
      // Spaces alone draw nothing: no box.
      if (box.text) boxes.push(box);
    }
  }
  return boxes.sort((a, b) => a.fragments[0]! - b.fragments[0]!);
}

function collect(element: TagElement, into: number[]): void {
  for (const kid of element.kids) {
    if (typeof kid === 'number') into.push(kid);
    else if (FOLDED_TAG_TYPES.has(kid.type)) collect(kid, into);
  }
}

export const TextBoxes = {
  /** A page's fragments as its text boxes, by its tags' blocks where there are some, else by its geometry. */
  group: (fragments: readonly TextFragment[], { rules, blocks }: TextBoxContext): TextBox[] => {
    const segments = segmentsOf(rules);
    if (!blocks) return geometryBoxes(fragments, segments, false);
    const blockOf = new Map<number, number>();
    blocks.forEach((ids, block) => ids.forEach((id) => blockOf.set(id, block)));
    const inBlocks: TextFragment[][] = blocks.map(() => []);
    const rest: TextFragment[] = [];
    for (const fragment of fragments) {
      const block = fragment.mcid >= 0 ? blockOf.get(fragment.mcid) : undefined;
      if (block === undefined) rest.push(fragment);
      else inBlocks[block]!.push(fragment);
    }
    return [
      ...inBlocks.flatMap((list) => geometryBoxes(list, segments, true)),
      ...geometryBoxes(rest, segments, false),
    ];
  },

  /** A box of the given lines' fragments, each line in its order, at `angle`: a box grouped by hand. */
  ofLines: (lines: readonly (readonly TextFragment[])[], angle: number): TextBox =>
    boxOf({ lines: lines.map(lineOf), left: 0, leading: null }, angle),

  /** A box's corners moved `gap` points out along its own sides: where its outline is drawn. */
  outline: (box: TextBox, gap: number): readonly PagePoint[] => {
    const out = [
      [-gap, -gap],
      [gap, -gap],
      [gap, gap],
      [-gap, gap],
    ] as const;
    return box.corners.map((corner, at) => {
      const { x, y } = intoFrame(corner, box.angle);
      return outOfFrame({ x: x + out[at]![0], y: y + out[at]![1] }, box.angle);
    });
  },

  /**
   * The blocks of a page's tags: each element holding marked content, with its inline kids' and, for a list item,
   * its label's and body's; an element inside another that is no inline one is a block of its own, after it.
   */
  blocksOf: (elements: readonly TagElement[]): number[][] => {
    const blocks: number[][] = [];
    const visit = (element: TagElement): void => {
      const own: number[] = [];
      collect(element, own);
      if (own.length > 0) blocks.push(own);
      within(element);
    };
    const within = (element: TagElement): void => {
      for (const kid of element.kids) {
        if (typeof kid === 'number') continue;
        if (FOLDED_TAG_TYPES.has(kid.type)) within(kid);
        else visit(kid);
      }
    };
    elements.forEach(visit);
    return blocks;
  },
} as const;
