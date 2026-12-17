import { describe, expect, it } from 'vitest';
import {
  BoxLayout,
  PDF_TEXT_ASCENT_EM,
  PDF_TEXT_DESCENT_EM,
  type PageMatrix,
  type TextBox,
  type TextBoxLaidOut,
  type TextBoxShape,
} from '@livedoc/pdf-documents';
import {
  caretLine,
  indexAtView,
  laidOutBox,
  selectionPolygons,
  wordAround,
} from './pdf-text-caret';

// editing-text.md "Typing": the caret and the selection drawn where the laid-out characters lie, at the box's angle;
// a press finds the character it is nearest.

// A page 792 points tall drawn at 1:1, its y axis turned down.
const MATRIX: PageMatrix = [1, 0, 0, -1, 0, 792];
const shape: TextBoxShape = {
  angle: 0,
  left: 100,
  width: 50,
  indent: 0,
  firstBaseline: 700,
  leading: 12,
  align: 'left',
  size: 10,
};
const TEXT = 'aa bb cc';
const laidOf = (angle = 0): TextBoxLaidOut => ({
  shape: { ...shape, angle },
  layout: BoxLayout.lay(
    TEXT,
    [...TEXT].map(() => ({ advance: 10, size: 10 })),
    { ...shape, angle },
  ),
  missing: 0,
  sizes: {},
  fonts: {},
  styles: {},
  pageFonts: [],
});

describe('the caret', () => {
  it('stands from its line’s foot to its head in view space', () => {
    const [foot, head] = caretLine(MATRIX, laidOf(), 1);
    expect(foot).toEqual({ x: 110, y: 792 - (700 - PDF_TEXT_DESCENT_EM * 10) });
    expect(head).toEqual({ x: 110, y: 792 - (700 + PDF_TEXT_ASCENT_EM * 10) });
  });

  it('turns with a box at an angle', () => {
    const [foot, head] = caretLine([1, 0, 0, 1, 0, 0], laidOf(90), 0);
    // A quarter turn: the line's x along the page's y, its height along the page's -x.
    expect(foot.x).toBeCloseTo(-(700 - PDF_TEXT_DESCENT_EM * 10), 3);
    expect(foot.y).toBeCloseTo(100, 3);
    expect(head.x).toBeCloseTo(-(700 + PDF_TEXT_ASCENT_EM * 10), 3);
  });

  it('finds the character nearest a press in view space', () => {
    expect(indexAtView(MATRIX, laidOf(), TEXT, { x: 121, y: 792 - 702 })).toBe(2);
    expect(indexAtView(MATRIX, laidOf(), TEXT, { x: 101, y: 792 - 690 })).toBe(6);
  });
});

describe('the selection', () => {
  it('is a polygon a line', () => {
    const polygons = selectionPolygons(MATRIX, laidOf(), TEXT, 1, 7);
    expect(polygons).toHaveLength(2);
    expect(polygons[0]!.map((point) => point.x)).toEqual([110, 150, 150, 110]);
  });
});

describe('a box typed in', () => {
  it('is outlined where its lines now lie', () => {
    const box = { corners: [], angle: 0, fragments: [1] } as unknown as TextBox;
    const { corners } = laidOutBox(box, laidOf());
    expect(corners[0]).toEqual({ x: 100, y: 688 - PDF_TEXT_DESCENT_EM * 10 });
    expect(corners[2]).toEqual({ x: 150, y: 700 + PDF_TEXT_ASCENT_EM * 10 });
  });
});

describe('a word', () => {
  it('is its run of letters and digits, or the one character there', () => {
    expect(wordAround('hello, world', 2)).toEqual([0, 5]);
    expect(wordAround('hello, world', 5)).toEqual([0, 5]);
    expect(wordAround('hello, world', 6)).toEqual([6, 7]);
    expect(wordAround('it’s', 1)).toEqual([0, 4]);
  });
});
