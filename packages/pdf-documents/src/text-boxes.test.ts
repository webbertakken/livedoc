import { describe, expect, it } from 'vitest';
import { PageRules } from './page-rules';
import { TextBoxes, type TextBox } from './text-boxes';
import { TextFragment, type TextFragmentRead } from './text-fragment';

// editing-text.md "Text boxes": a page's fragments grouped into lines and paragraphs, by its tags where they are used,
// else by geometry; nothing of the file is changed by it.

let next = 0;

/** An upright fragment drawn at `x` on the baseline `y`, half an em a character wide. */
function upright(
  text: string,
  x: number,
  y: number,
  { size = 12, font = 'Helvetica', mcid = -1, readable = true, spaced = false, at = next++ } = {},
): TextFragment {
  const right = x + text.length * size * 0.5;
  const read: TextFragmentRead = {
    at,
    text,
    quad: [x, y - size * 0.2, right, y - size * 0.2, right, y + size * 0.8, x, y + size * 0.8],
    origin: { x, y },
    angle: 0,
    size,
    font,
    mcid,
    readable,
    spaced,
  };
  return TextFragment.of(read);
}

const textsOf = (boxes: readonly TextBox[]) => boxes.map((box) => box.text);
const none = { rules: null, blocks: null };

describe('text boxes by geometry', () => {
  it('keeps each character in the look of the fragment it came from, a space between lines', () => {
    // editing-text.md "Typing": each character keeps its look.
    const boxes = TextBoxes.group(
      [
        upright('The quick', 72, 700, { at: 7 }),
        upright('brown', 72 + 9 * 6 + 3, 700, { spaced: true, at: 8 }),
        upright('fox', 72, 686, { at: 9 }),
      ],
      none,
    );
    expect(boxes[0]!.runs).toEqual([
      { text: 'The quick ', look: 7 },
      { text: 'brown ', look: 8 },
      { text: 'fox', look: 9 },
    ]);
    expect(boxes[0]!.text).toBe('The quick brown fox');
  });

  it('joins fragments on one baseline with word-sized gaps into a line, a space between words', () => {
    const boxes = TextBoxes.group(
      [upright('The quick', 72, 700), upright('brown fox', 72 + 9 * 6 + 3, 700, { spaced: true })],
      none,
    );
    expect(textsOf(boxes)).toEqual(['The quick brown fox']);
    expect(boxes[0]!.lines).toHaveLength(1);
  });

  it('keeps a fragment that already ends in a space from gaining another', () => {
    const boxes = TextBoxes.group(
      [upright('The quick ', 72, 700), upright('brown', 72 + 10 * 6 + 3, 700, { spaced: true })],
      none,
    );
    expect(textsOf(boxes)).toEqual(['The quick brown']);
  });

  it('splits a line at a gutter wider than a word gap: two columns are two boxes', () => {
    const boxes = TextBoxes.group(
      [upright('Left column', 72, 700), upright('Right column', 330, 700)],
      none,
    );
    expect(textsOf(boxes)).toEqual(['Left column', 'Right column']);
  });

  it('joins a superscript on its line', () => {
    const boxes = TextBoxes.group(
      [upright('E = mc', 72, 700), upright('2', 72 + 36, 704, { size: 7 })],
      none,
    );
    expect(textsOf(boxes)).toEqual(['E = mc2']);
  });

  it('joins lines sharing a left edge, a font and a leading into one paragraph', () => {
    const lines = [0, 1, 2, 3].map((row) =>
      upright(`Line ${row + 1} reads on`, 72, 700 - row * 14),
    );
    const boxes = TextBoxes.group(lines, none);
    expect(boxes).toHaveLength(1);
    expect(boxes[0]!.lines).toHaveLength(4);
    expect(boxes[0]!.text).toBe('Line 1 reads on Line 2 reads on Line 3 reads on Line 4 reads on');
  });

  it('takes a first line standing further in as the paragraph’s indent', () => {
    const boxes = TextBoxes.group(
      [
        upright('Indented first', 96, 700),
        upright('then the rest', 72, 686),
        upright('of it', 72, 672),
      ],
      none,
    );
    expect(textsOf(boxes)).toEqual(['Indented first then the rest of it']);
  });

  it('keeps apart lines too far below, in another size or font, at another leading, or off the left edge', () => {
    const boxes = TextBoxes.group(
      [
        upright('A heading', 72, 740, { size: 18 }),
        upright('Body one', 72, 710),
        upright('Body two', 72, 696),
        upright('Body far', 72, 640),
        upright('Bold now', 72, 626, { font: 'Helvetica-Bold' }),
        upright('Plain', 72, 612),
        upright('Looser', 72, 590),
        upright('Further in', 150, 576),
      ],
      none,
    );
    expect(textsOf(boxes)).toEqual([
      'A heading',
      'Body one Body two',
      'Body far',
      'Bold now',
      'Plain Looser',
      'Further in',
    ]);
  });

  it('keeps a paragraph at its own leading once it has one', () => {
    const boxes = TextBoxes.group(
      [upright('One', 72, 700), upright('Two', 72, 686), upright('Three', 72, 666)],
      none,
    );
    expect(textsOf(boxes)).toEqual(['One Two', 'Three']);
  });

  it('keeps lines a drawn rule lies between apart, and fragments an upright rule parts', () => {
    const rules: PageRules = {
      lines: [
        [60, 696.5, 300, 696.5],
        [81, 670, 81, 690],
      ],
      boxes: [],
      circles: [],
      cut: false,
    };
    const boxes = TextBoxes.group(
      [
        upright('Above', 72, 700),
        upright('Below', 72, 686),
        upright('a', 72, 676),
        upright('b', 84, 676),
      ],
      { rules, blocks: null },
    );
    expect(textsOf(boxes)).toEqual(['Above', 'Below', 'a', 'b']);
  });

  it('keeps a ruled table’s cells apart by the edges of the boxes drawn round them', () => {
    const rules: PageRules = {
      lines: [],
      boxes: [
        [70, 696, 200, 712],
        [70, 680, 200, 696],
      ],
      circles: [],
      cut: false,
    };
    const boxes = TextBoxes.group([upright('Apple', 72, 700), upright('Pear', 72, 686)], {
      rules,
      blocks: null,
    });
    expect(textsOf(boxes)).toEqual(['Apple', 'Pear']);
  });

  it('boxes text in a font that maps no characters alone, marked unreadable', () => {
    const boxes = TextBoxes.group(
      [upright('Words', 72, 700), upright('\uFFFD\uFFFD', 72 + 33, 700, { readable: false })],
      none,
    );
    expect(boxes.map((box) => [box.text, box.readable])).toEqual([
      ['Words', true],
      ['\uFFFD\uFFFD', false],
    ]);
  });

  it('groups text at an angle along its own direction, its corners at that angle', () => {
    const turned = (text: string, x: number, y: number, at: number): TextFragment => {
      // Upright text turned a quarter anticlockwise: it runs up the page.
      const length = text.length * 6;
      return TextFragment.of({
        at,
        text,
        quad: [x + 2.4, y, x + 2.4, y + length, x - 9.6, y + length, x - 9.6, y],
        origin: { x, y },
        angle: 90,
        size: 12,
        font: 'Helvetica',
        mcid: -1,
        readable: true,
        spaced: true,
      });
    };
    const boxes = TextBoxes.group(
      [turned('Up the', 100, 100, 0), turned('margin', 100, 139, 1), turned('Next', 114, 100, 2)],
      none,
    );
    expect(textsOf(boxes)).toEqual(['Up the margin Next']);
    expect(boxes[0]!.angle).toBe(90);
    const [first] = boxes[0]!.corners;
    expect([first.x, first.y]).toEqual([expect.closeTo(116.4, 5), expect.closeTo(100, 5)]);
  });

  it('orders boxes as their first fragments are drawn', () => {
    const boxes = TextBoxes.group(
      [upright('Second', 330, 700, { at: 0 }), upright('First', 72, 700, { at: 1 })],
      none,
    );
    expect(textsOf(boxes)).toEqual(['Second', 'First']);
    expect(boxes.map((box) => box.fragments)).toEqual([[0], [1]]);
  });

  it('makes no box of spaces alone, and keeps a space between words', () => {
    const boxes = TextBoxes.group(
      [
        upright('Words', 72, 700),
        upright(' ', 102, 700),
        upright('more', 108, 700),
        upright('  ', 300, 500),
      ],
      none,
    );
    expect(textsOf(boxes)).toEqual(['Words more']);
  });

  it('answers no boxes for a page without text', () => {
    expect(TextBoxes.group([], none)).toEqual([]);
  });
});

describe('a text box’s outline', () => {
  it('stands its gap clear of the text along the box’s own sides, at its angle', () => {
    const [plain] = TextBoxes.group([upright('Hello', 72, 700)], none);
    expect(TextBoxes.outline(plain!, 2)[0]).toEqual({ x: 70, y: 695.6 });
    const [a, b, c, d] = plain!.corners.map(({ x, y }) => ({ x: -y, y: x }));
    const turned: TextBox = { ...plain!, angle: 90, corners: [a!, b!, c!, d!] };
    expect(TextBoxes.outline(turned, 2)[0]).toEqual({ x: -695.6, y: 70 });
  });
});

describe('text boxes by tags', () => {
  it('boxes each block’s fragments, in the tags’ order, whatever their geometry', () => {
    const boxes = TextBoxes.group(
      [
        upright('Body text', 72, 700, { mcid: 1, at: 0 }),
        upright('Heading', 72, 740, { mcid: 0, size: 18, at: 1 }),
        upright('more body', 72, 686, { mcid: 1, font: 'Times', at: 2 }),
      ],
      { rules: null, blocks: [[0], [1]] },
    );
    expect(textsOf(boxes)).toEqual(['Heading', 'Body text more body']);
  });

  it('splits a block that runs on into another column, and groups artifacts by geometry after', () => {
    const boxes = TextBoxes.group(
      [
        upright('Runs on', 72, 100, { mcid: 3 }),
        upright('and on', 330, 700, { mcid: 3 }),
        upright('Page 1', 300, 40),
      ],
      { rules: null, blocks: [[3]] },
    );
    expect(textsOf(boxes)).toEqual(['Runs on', 'and on', 'Page 1']);
  });
});

describe('the blocks of a page’s tags', () => {
  it('takes each element holding marked content as a block, inline kids and a list item’s parts folded in', () => {
    const blocks = TextBoxes.blocksOf([
      {
        type: 'L',
        alt: '',
        actual: '',
        lang: '',
        kids: [
          {
            type: 'LI',
            alt: '',
            actual: '',
            lang: '',
            kids: [
              { type: 'Lbl', alt: '', actual: '', lang: '', kids: [4] },
              {
                type: 'LBody',
                alt: '',
                actual: '',
                lang: '',
                kids: [5, { type: 'Link', alt: '', actual: '', lang: '', kids: [6] }],
              },
            ],
          },
        ],
      },
      {
        type: 'P',
        alt: '',
        actual: '',
        lang: '',
        kids: [7, { type: 'Span', alt: '', actual: '', lang: '', kids: [8] }],
      },
    ]);
    expect(blocks).toEqual([
      [4, 5, 6],
      [7, 8],
    ]);
  });
});

describe('a fragment read', () => {
  it('measures its rectangle and baseline in its own direction', () => {
    const fragment = upright('Hello', 72, 700);
    expect(fragment.rect).toEqual([72, 697.6, 102, 709.6]);
    expect(fragment.baseline).toBe(700);
  });
});
