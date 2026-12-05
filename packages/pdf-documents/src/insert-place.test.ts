// docs/specs/035-pdf-documents/marks.md "Making a mark": Insert text placed at the caret place nearest a press, its
// glyph at the line's foot, its text the word before the place; Replace text's insert at the selection's end.
import { describe, expect, it } from 'vitest';
import { InsertPlace } from './insert-place';
import { PDF_MARK_TEXT_MAX_CHARS } from './limits';
import type { Box, Quad } from './mark';
import { MarkTurn } from './mark-turn';
import { PageReading } from './page-reading';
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

// marks.md "On a page the file turns": on a page the file turns, the text reads upright as the page reads, so the
// caret is placed as the page reads and stands at the page's turn.
describe('an Insert text on a page the file turns', () => {
  const reading = PageReading.of([0, 0, 0, 0], 90);
  /** A box as the page reads it, on the page as the file has it. */
  const onPage = (box: Box): Box => {
    const placed = PageReading.placed(reading, box);
    return MarkTurn.shownBox(placed.rect, placed.turn);
  };
  // The fixture's two lines as a page the file turns a quarter holds them, reading upright once turned.
  function turnedPage(): PageText {
    const upright = page();
    const boxes = Array.from({ length: upright.text.length }, (_, at) => {
      const box = PageText.boxAt(upright, at)!;
      const [left, bottom, right, top] = onPage([box.left, box.bottom, box.right, box.top]);
      return [left, bottom, right, top];
    }).flat();
    return PageText.of(
      Array.from(upright.text).map((character) => character.codePointAt(0)!),
      boxes,
    );
  }

  it('stands at the page’s turn where the caret is as the page reads', () => {
    const press = PageReading.toPage(reading, { x: 128, y: 704 });
    const place = InsertPlace.at(turnedPage(), press, 90)!;
    expect(place.turn).toBe(90);
    expect(place.text).toBe('Hello');
    MarkTurn.shownBox(place.rect, place.turn).forEach((n, at) =>
      expect(n).toBeCloseTo(onPage([128, 696, 132, 700])[at]!, 9),
    );
  });

  it('stands at the last quad’s foot as the page reads', () => {
    const corners = [100, 708, 160, 708, 100, 700, 160, 700];
    const quad = [0, 2, 4, 6].flatMap((at) => {
      const { x, y } = PageReading.toPage(reading, { x: corners[at]!, y: corners[at + 1]! });
      return [x, y];
    }) as unknown as Quad;
    const place = InsertPlace.after([quad], 'struck', 90)!;
    expect(place.turn).toBe(90);
    MarkTurn.shownBox(place.rect, place.turn).forEach((n, at) =>
      expect(n).toBeCloseTo(onPage([158, 696, 162, 700])[at]!, 9),
    );
  });
});
