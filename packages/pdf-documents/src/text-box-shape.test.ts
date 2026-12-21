import { describe, expect, it } from 'vitest';
import { TextBoxShape, PDF_TEXT_SINGLE_LEADING } from './text-box-shape';
import type { TextFragment } from './text-fragment';

const fragment = (left: number, right: number, baseline: number, size = 10): TextFragment => ({
  at: 0,
  text: 'x',
  size,
  font: 'F',
  mcid: -1,
  readable: true,
  spaced: false,
  angle: 0,
  rect: [left, baseline - 2, right, baseline + 8],
  baseline,
});

describe('TextBoxShape', () => {
  // editing-text.md "Typing": what is measured.
  it('measures one line: its width, a leading of 1.2 its size, left aligned', () => {
    const shape = TextBoxShape.of([[fragment(10, 50, 100), fragment(52, 90, 100)]], 0);
    expect(shape).toEqual({
      angle: 0,
      left: 10,
      width: 80,
      indent: 0,
      firstBaseline: 100,
      leading: 10 * PDF_TEXT_SINGLE_LEADING,
      align: 'left',
      size: 10,
    });
  });

  it('measures the leading as the middle step and the first line’s indent', () => {
    const shape = TextBoxShape.of(
      [
        [fragment(30, 200, 100)],
        [fragment(10, 200, 88)],
        [fragment(10, 200, 76)],
        [fragment(10, 120, 62)],
      ],
      0,
    );
    expect(shape.leading).toBe(12);
    expect(shape.indent).toBe(20);
    expect(shape.left).toBe(10);
    expect(shape.width).toBe(190);
    expect(shape.align).toBe('justified');
  });

  it('reads ragged right edges as left, shared right edges as right, shared middles as centre', () => {
    const left = TextBoxShape.of(
      [[fragment(10, 200, 100)], [fragment(10, 150, 88)], [fragment(10, 180, 76)]],
      0,
    );
    expect(left.align).toBe('left');
    const right = TextBoxShape.of([[fragment(10, 200, 100)], [fragment(60, 200, 88)]], 0);
    expect(right.align).toBe('right');
    const centre = TextBoxShape.of([[fragment(10, 200, 100)], [fragment(55, 155, 88)]], 0);
    expect(centre.align).toBe('centre');
  });

  it('keeps a hanging first line at the box’s left with no indent', () => {
    const shape = TextBoxShape.of([[fragment(0, 100, 100)], [fragment(20, 100, 88)]], 0);
    expect(shape.left).toBe(0);
    expect(shape.indent).toBe(0);
  });
});
