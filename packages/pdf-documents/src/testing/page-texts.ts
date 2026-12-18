// A page's text as the engine's reader hands it over, for the tests of what reads it (text-range.test.ts,
// page-addresses.test.ts): generated spaces and line breaks with boxes of no size.
import { PageText } from '../page-text';

export type Line = { text: string; x: number; y: number; height?: number; width?: number };

// A page of lines, each character `width` wide and `height` tall from its line's bottom `y`; a space is generated
// (a box of no size), and lines are joined by a generated \r\n, as the engine's reader writes them.
export function pageOf(lines: readonly Line[]): PageText {
  const codes: number[] = [];
  const boxes: number[] = [];
  const point = (x: number, y: number) => boxes.push(x, y, x, y);
  lines.forEach((line, at) => {
    const { width = 6, height = 8 } = line;
    let x = line.x;
    for (const character of line.text) {
      codes.push(character.codePointAt(0)!);
      if (character === ' ') point(x, line.y);
      else boxes.push(x, line.y, x + width, line.y + height);
      x += width;
    }
    if (at < lines.length - 1) {
      codes.push(13, 10);
      point(x, line.y);
      point(x, line.y);
    }
  });
  return PageText.of(codes, boxes);
}
