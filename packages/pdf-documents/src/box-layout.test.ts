import { describe, expect, it } from 'vitest';
import {
  BoxLayout,
  PDF_TEXT_ASCENT_EM,
  PDF_TEXT_DESCENT_EM,
  type SetCharacter,
} from './box-layout';
import type { TextBoxShape } from './text-box-shape';

// Every character 10 wide at size 10: a line of `width` 50 holds five.
const set = (text: string): SetCharacter[] => [...text].map(() => ({ advance: 10, size: 10 }));
const shape = (over: Partial<TextBoxShape> = {}): TextBoxShape => ({
  angle: 0,
  left: 100,
  width: 50,
  indent: 0,
  firstBaseline: 500,
  leading: 12,
  align: 'left',
  size: 10,
  ...over,
});
const lay = (text: string, over: Partial<TextBoxShape> = {}) =>
  BoxLayout.lay(text, set(text), shape(over));
const ranges = (text: string, over: Partial<TextBoxShape> = {}) =>
  lay(text, over).lines.map((line) => text.slice(line.start, line.end));

// editing-text.md "Typing": reflow inside the box, line breaking.
describe('BoxLayout.lay', () => {
  it('breaks at spaces, a line’s ending spaces hanging on it', () => {
    expect(ranges('aa bb cc')).toEqual(['aa bb ', 'cc']);
    expect(ranges('abc    de')).toEqual(['abc    ', 'de']);
  });

  it('breaks a word wider than the box between characters', () => {
    expect(ranges('abcdefgh')).toEqual(['abcde', 'fgh']);
  });

  it('breaks at a typed line break, and an ending one opens an empty line', () => {
    expect(ranges('ab\ncd\n')).toEqual(['ab\n', 'cd\n', '']);
  });

  it('lays an empty box as one empty line at the box’s size', () => {
    const { lines } = lay('');
    expect(lines).toEqual([{ start: 0, end: 0, baseline: 500, size: 10, x: [100] }]);
  });

  it('indents the first line and sets each line a leading below the last', () => {
    const { lines } = lay('aa bb cc', { indent: 20 });
    expect(lines.map((line) => line.x[0])).toEqual([120, 100]);
    expect(lines.map((line) => line.baseline)).toEqual([500, 488]);
    expect(ranges('aa bb cc', { indent: 20 })).toEqual(['aa ', 'bb cc']);
  });

  it('places lines right, centred and justified, the last line of a justified one left', () => {
    expect(lay('aa bb cc', { align: 'right' }).lines.map((line) => line.x[0])).toEqual([100, 130]);
    expect(lay('aa bb cc', { align: 'centre' }).lines.map((line) => line.x[0])).toEqual([100, 115]);
    const justified = lay('a b cc', { align: 'justified', width: 40 });
    // 'a b ' ink 30 in 40: its one inner space takes the 10 over; 'cc' stays left.
    expect(justified.lines[0]!.x).toEqual([100, 110, 130, 140, 150]);
    expect(justified.lines[1]!.x[0]).toBe(100);
  });
});

// editing-text.md "Lists": a tab moves to the next stop, PDF_TEXT_TAB_EM (15 at size 10); an item's lines hang.
// document-tools.md "A watermark": a text watermark fitted to the page by its widest line.
describe('BoxLayout.widest', () => {
  it('measures the widest line, the breaks and spaces ending it left out', () => {
    const text = 'ab \nabcd  \n';
    expect(BoxLayout.widest(lay(text, { width: 200, align: 'centre' }), text)).toBe(40);
    expect(BoxLayout.widest(lay(''), '')).toBe(0);
  });
});

describe('BoxLayout.lay with lists', () => {
  it('moves a tab to the next stop and hangs an item’s lines after its first under its text', () => {
    const { lines } = lay('\t• ab cd', { width: 80 });
    expect(lines[0]!.x).toEqual([100, 115, 125, 135, 145, 155, 165]);
    expect(lines[1]!.x[0]).toBe(135);
    expect(ranges('\t• ab cd', { width: 80 })).toEqual(['\t• ab ', 'cd']);
  });

  it('hangs only a list item, and starts the next paragraph at the box’s edge', () => {
    expect(lay('ab cd ef\nx', { width: 50 }).lines.map((line) => line.x[0])).toEqual([
      100, 100, 100,
    ]);
    expect(lay('- ab cd\nx', { width: 50 }).lines.map((line) => line.x[0])).toEqual([
      100, 120, 100,
    ]);
  });

  it('stretches a justified line’s spaces, never its tabs', () => {
    const { lines } = lay('\ta b cc', { align: 'justified', width: 50 });
    // '\ta b' inks 45 in 50: its one inner space takes the 5 over, the tab none.
    expect(lines[0]!.x).toEqual([100, 115, 125, 140, 150, 160]);
  });
});

describe('BoxLayout caret', () => {
  const text = 'aa bb cc';
  const layout = lay(text);

  it('stands a soft break’s index at the start of the line it opens', () => {
    expect(BoxLayout.caretOf(layout, 6)).toEqual({ line: 1, x: 100, baseline: 488, size: 10 });
    expect(BoxLayout.caretOf(layout, 8)).toEqual({ line: 1, x: 120, baseline: 488, size: 10 });
    expect(BoxLayout.caretOf(layout, 1).x).toBe(110);
  });

  it('finds the index nearest a point, never past a line’s last visible character', () => {
    expect(BoxLayout.indexAt(layout, text, { x: 114, y: 502 })).toBe(1);
    expect(BoxLayout.indexAt(layout, text, { x: 300, y: 502 })).toBe(5);
    expect(BoxLayout.indexAt(layout, text, { x: 300, y: 400 })).toBe(8);
  });

  it('moves a line up and down at its place, to the box’s ends past them', () => {
    expect(BoxLayout.vertical(layout, text, 1, 1)).toBe(7);
    expect(BoxLayout.vertical(layout, text, 7, -1)).toBe(1);
    expect(BoxLayout.vertical(layout, text, 1, -1)).toBe(0);
    expect(BoxLayout.vertical(layout, text, 7, 1)).toBe(8);
  });

  it('answers a line’s start and visible end for Home and End', () => {
    expect(BoxLayout.lineEdges(layout, text, 2)).toEqual([0, 5]);
    expect(BoxLayout.lineEdges(layout, text, 7)).toEqual([6, 8]);
  });

  it('bands a selection a line, its hanging spaces left out', () => {
    const top = 500 + PDF_TEXT_ASCENT_EM * 10;
    const bottom = 500 - PDF_TEXT_DESCENT_EM * 10;
    expect(BoxLayout.selection(layout, text, 1, 7)).toEqual([
      [110, 150, bottom, top],
      [100, 110, bottom - 12, top - 12],
    ]);
  });

  it('bounds the box by its width and its lines', () => {
    expect(BoxLayout.bounds(layout, shape())).toEqual({
      left: 100,
      right: 150,
      bottom: 488 - PDF_TEXT_DESCENT_EM * 10,
      top: 500 + PDF_TEXT_ASCENT_EM * 10,
    });
  });
});

// editing-text.md "Formatting": alignment replaces what was measured; line spacing a multiple of single; paragraph
// spacing between paragraphs; a line whose text grows past the box's size steps further, the box's top kept.
describe('BoxLayout.lay with a box format', () => {
  const baselines = (
    text: string,
    format: Parameters<typeof BoxLayout.lay>[3],
    glyphs = set(text),
  ) => BoxLayout.lay(text, glyphs, shape(), format).lines.map((line) => line.baseline);

  it('lays out as measured with no format', () => {
    expect(baselines('aaaaa bbbbb', undefined)).toEqual([500, 488]);
  });

  it('aligns as the format says', () => {
    const laid = BoxLayout.lay('ab', set('ab'), shape(), { align: 'right' });
    expect(laid.lines[0]!.x[0]).toBe(130);
  });

  it('sets lines a multiple of single apart', () => {
    expect(baselines('aaaaa bbbbb', { lineSpacing: 2 })).toEqual([500, 500 - 2 * 1.2 * 10]);
  });

  it('adds paragraph spacing between paragraphs alone, the first line kept', () => {
    expect(baselines('aa\nbb ccccc', { before: 3, after: 5 })).toEqual([500, 480, 468]);
  });

  it('steps further below a line grown past the box’s size, and lowers a grown first line from the top', () => {
    const grown = [...'aaaaa bbbbb'].map((_, at) => ({ advance: 10, size: at < 6 ? 20 : 10 }));
    const [first, second] = baselines('aaaaa bbbbb', undefined, grown);
    expect(first).toBe(500 - PDF_TEXT_ASCENT_EM * 10);
    // The second line steps by the leading as the larger of the two lines' sizes asks.
    expect(first! - second!).toBe(12 * 2);
  });
});
