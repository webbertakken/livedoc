// docs/specs/035-pdf-documents/marks.md "Making a mark": Insert text placed at the caret place nearest a press, its
// glyph at the line's foot, its text the word before the place; Replace text's insert at the selection's end.
import { describe, expect, it } from 'vitest';
import { InsertPlace } from './insert-place';
import { PDF_MARK_TEXT_MAX_CHARS } from './limits';
import type { Quad } from './mark';
import { PageText } from './page-text';

// Two lines of characters 6 wide and 8 tall: "Hello world" from 100 at 700 up, "next" from 100 at 680 up; a space
// and the line break are the reader's own, of no size.
function page(): PageText {
  const codes: number[] = [];
  const boxes: number[] = [];
  const line = (text: string, y: number) => {
    let x = 100;
    for (const character of text) {
      codes.push(character.codePointAt(0)!);
      if (character === ' ') boxes.push(x, y, x, y);
      else boxes.push(x, y, x + 6, y + 8);
      x += 6;
    }
    return x;
  };
  const end = line('Hello world', 700);
  codes.push(13, 10);
  boxes.push(end, 700, end, 700, end, 700, end, 700);
  line('next', 680);
  return PageText.of(codes, boxes);
}

describe('InsertPlace.at', () => {
  it('stands after the character whose right half was pressed, its glyph’s point at the line’s foot', () => {
    // The press on the right half of "o" in "Hello" (124 to 130): the place after it, at 130.
    const place = InsertPlace.at(page(), { x: 128, y: 704 })!;
    expect(place.rect).toEqual([128, 696, 132, 700]);
    expect(place.text).toBe('Hello');
  });

  it('stands before the character whose left half was pressed, quoting the word before the place', () => {
    // The left half of "w" (136 to 142): the place before it, at 136, after "Hello ".
    expect(InsertPlace.at(page(), { x: 137, y: 703 })).toEqual({
      rect: [134, 696, 138, 700],
      text: 'Hello',
    });
  });

  it('quotes the word after the place at the start of a line', () => {
    expect(InsertPlace.at(page(), { x: 100, y: 682 })?.text).toBe('next');
  });

  it('answers none where the page has no drawn character', () => {
    expect(InsertPlace.at(PageText.of([], []), { x: 1, y: 1 })).toBeNull();
    expect(InsertPlace.at(PageText.of([32], [5, 5, 5, 5]), { x: 1, y: 1 })).toBeNull();
  });
});

describe('InsertPlace.after', () => {
  const quad = (left: number, bottom: number, right: number, top: number): Quad => [
    left,
    top,
    right,
    top,
    left,
    bottom,
    right,
    bottom,
  ];

  it('stands at the last quad’s right foot, quoting the text struck', () => {
    expect(
      InsertPlace.after([quad(100, 700, 160, 708), quad(100, 680, 124, 688)], 'quarterly results'),
    ).toEqual({
      rect: [122, 676, 126, 680],
      text: 'quarterly results',
    });
  });

  it('cuts the text struck to the most a mark holds, and answers none for no quads or a flat one', () => {
    const long = 'w'.repeat(PDF_MARK_TEXT_MAX_CHARS + 1);
    expect(InsertPlace.after([quad(0, 0, 6, 8)], long)?.text).toHaveLength(PDF_MARK_TEXT_MAX_CHARS);
    expect(InsertPlace.after([], 'x')).toBeNull();
    expect(InsertPlace.after([quad(0, 5, 6, 5)], 'x')).toBeNull();
  });
});
