import { describe, expect, it } from 'vitest';
import type { AddedName } from './added-text-box';
import { TextBoxGrouping } from './text-box-grouping';
import { TextBoxes, type TextBox } from './text-boxes';
import { TextFragment } from './text-fragment';

// editing-text.md "Split and Join": a person corrects the grouping; a page's boxes are its edits' first, then its boxes
// grouped by hand, then the rest by tags or geometry.

/** An upright fragment drawn at `x` on the baseline `y`, half an em a character wide. */
function upright(
  at: number,
  text: string,
  x: number,
  y: number,
  { size = 12, readable = true, angle = 0 } = {},
): TextFragment {
  const right = x + text.length * size * 0.5;
  return TextFragment.of({
    at,
    text,
    quad: [x, y - size * 0.2, right, y - size * 0.2, right, y + size * 0.8, x, y + size * 0.8],
    origin: { x, y },
    angle,
    size,
    font: 'Helvetica',
    mcid: -1,
    readable,
    spaced: false,
  });
}

const none = { rules: null, blocks: null };
const ADDED = { at: { x: 72, y: 500 }, width: 200, size: 12, font: 'Arimo' };

// One paragraph of three lines, its second line two fragments; and a heading above in another size.
const PAGE = [
  upright(0, 'Heading', 72, 740, { size: 18 }),
  upright(1, 'First line', 72, 700),
  upright(2, 'Second', 72, 686),
  upright(3, 'half', 72 + 7 * 6 + 3, 686),
  upright(4, 'Third line', 72, 672),
];

const textsOf = (boxes: readonly TextBox[]) => boxes.map((box) => box.text);
const linesOf = (boxes: readonly TextBox[]) => boxes.map((box) => box.lines);

describe('a page grouped with claims', () => {
  it('groups as read where nothing is claimed', () => {
    const boxes = TextBoxGrouping.group(PAGE, none, []);
    expect(textsOf(boxes)).toEqual(['Heading', 'First line Second half Third line']);
  });

  it('makes each claim a box of its lines, and the rest by geometry, in the order read', () => {
    const boxes = TextBoxGrouping.group(PAGE, none, [[[1]], [[2, 3], [4]]]);
    expect(textsOf(boxes)).toEqual(['Heading', 'First line', 'Second half Third line']);
    expect(linesOf(boxes)).toEqual([[[0]], [[1]], [[2, 3], [4]]]);
  });

  it('builds a claimed box as the read one where the claim is its lines', () => {
    const read = TextBoxes.group(PAGE, none);
    const claimed = TextBoxGrouping.group(PAGE, none, [read[1]!.lines]);
    expect(claimed).toEqual(read);
  });

  it('joins boxes of other sizes into one, the rest left as read', () => {
    const boxes = TextBoxGrouping.group(PAGE, none, [[[0], [1]]]);
    expect(textsOf(boxes)).toEqual(['Heading First line', 'Second half Third line']);
  });

  it('takes a claim as no box where an earlier one holds one of its fragments', () => {
    // Two people's groupings at once: the first claim wins, for everyone.
    const boxes = TextBoxGrouping.group(PAGE, none, [
      [[1], [2, 3]],
      [[2, 3], [4]],
    ]);
    expect(linesOf(boxes)).toEqual([[[0]], [[1], [2, 3]], [[4]]]);
  });

  it('takes a claim as no box where it names a fragment the page lacks, one twice, or mixes what can be typed', () => {
    const mixed = [...PAGE, upright(5, 'Glyphs', 72, 600, { readable: false })];
    for (const claim of [[[1], [9]], [[1], [1]], [[4], [5]], [[]], []])
      expect(TextBoxGrouping.group(mixed, none, [claim])).toEqual(TextBoxes.group(mixed, none));
  });

  it('takes a claim across two angles as no box', () => {
    const turned = [...PAGE, upright(5, 'Aside', 300, 300, { angle: 90 })];
    expect(TextBoxGrouping.group(turned, none, [[[4], [5]]])).toEqual(
      TextBoxes.group(turned, none),
    );
  });
});

describe('where a split falls', () => {
  const [, paragraph] = TextBoxes.group(PAGE, none);
  // "First line Second half Third line": fragment 2 starts at 11, 3 at 18, 4 at 23.

  it('falls before the fragment the caret is in', () => {
    expect(TextBoxGrouping.splitAt(paragraph!, 14)).toEqual([[[1]], [[2, 3], [4]]]);
  });

  it('falls where the caret stands between two fragments', () => {
    expect(TextBoxGrouping.splitAt(paragraph!, 18)).toEqual([
      [[1], [2]],
      [[3], [4]],
    ]);
  });

  it('falls after the first fragment where the caret is in it', () => {
    expect(TextBoxGrouping.splitAt(paragraph!, 0)).toEqual([[[1]], [[2, 3], [4]]]);
  });

  it('falls before the last fragment from the end', () => {
    expect(TextBoxGrouping.splitAt(paragraph!, 33)).toEqual([[[1], [2, 3]], [[4]]]);
  });

  it('splits no box of one fragment, an added box, or text that cannot be typed', () => {
    const [heading] = TextBoxes.group(PAGE, none);
    expect(TextBoxGrouping.splitAt(heading!, 3)).toBeNull();
    expect(TextBoxGrouping.splitAt({ ...paragraph!, readable: false }, 14)).toBeNull();
    const added = { ...paragraph!, added: { name: 'n:a' as AddedName, look: ADDED } };
    expect(TextBoxGrouping.splitAt(added, 14)).toBeNull();
  });
});

describe('boxes joined', () => {
  const [heading, paragraph] = TextBoxes.group(PAGE, none);

  it('joins each one’s lines after the last one’s, in the order given', () => {
    expect(TextBoxGrouping.joined([heading!, paragraph!])).toEqual([[0], [1], [2, 3], [4]]);
  });

  it('joins no fewer than two, nor an added box, text that cannot be typed, or two angles', () => {
    expect(TextBoxGrouping.joined([heading!])).toBeNull();
    expect(TextBoxGrouping.joined([heading!, { ...paragraph!, readable: false }])).toBeNull();
    expect(TextBoxGrouping.joined([heading!, { ...paragraph!, angle: 90 }])).toBeNull();
    const added = { ...paragraph!, added: { name: 'n:a' as AddedName, look: ADDED } };
    expect(TextBoxGrouping.joined([heading!, added])).toBeNull();
  });
});

describe('a page’s claims', () => {
  it('puts the edits’ boxes first, then the groupings, each by its first fragment', () => {
    expect(TextBoxGrouping.claims([[[9]], [[4]]], [[[7], [8]], [[2]]])).toEqual([
      [[4]],
      [[9]],
      [[2]],
      [[7], [8]],
    ]);
  });
});
