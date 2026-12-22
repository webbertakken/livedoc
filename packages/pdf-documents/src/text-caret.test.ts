// docs/specs/035-pdf-documents/accessibility.md "Keyboard alone": a text caret in the pages, moved by character and
// line, ⌥ by word, on a page's text as the reader hands it over (generated spaces and `\r\n` line breaks with boxes
// of no size).
import { describe, expect, it } from 'vitest';
import { PageText } from './page-text';
import { pageOf } from './testing/page-texts';
import { TextCaret } from './text-caret';

// "Hello world\r\nSecond line\r\nend": "Second" starts at 13, "end" at 26.
const page = pageOf([
  { text: 'Hello world', x: 100, y: 700 },
  { text: 'Second line', x: 100, y: 680 },
  { text: 'end', x: 100, y: 660 },
]);

describe('a caret moved by character', () => {
  it('steps one character either way, held to the page’s text', () => {
    expect(TextCaret.byCharacter(page, 0, 1)).toBe(1);
    expect(TextCaret.byCharacter(page, 1, -1)).toBe(0);
    expect(TextCaret.byCharacter(page, 0, -1)).toBe(0);
    expect(TextCaret.byCharacter(page, page.text.length, 1)).toBe(page.text.length);
  });

  it('crosses a line’s break as one step, never stopping inside it', () => {
    expect(TextCaret.byCharacter(page, 11, 1)).toBe(13);
    expect(TextCaret.byCharacter(page, 13, -1)).toBe(11);
  });

  it('crosses a character past the first plane as one step', () => {
    const wide = PageText.of([0x1d400, 0x41], [0, 0, 6, 8, 6, 0, 12, 8]);
    // "𝐀" is two units of the text.
    expect(TextCaret.byCharacter(wide, 0, 1)).toBe(2);
    expect(TextCaret.byCharacter(wide, 2, -1)).toBe(0);
  });
});

describe('a caret moved by word', () => {
  it('goes to the end of the word it is in or the next, and back to a word’s start', () => {
    expect(TextCaret.byWord(page, 0, 1)).toBe(5);
    expect(TextCaret.byWord(page, 5, 1)).toBe(11);
    expect(TextCaret.byWord(page, 11, 1)).toBe(19);
    expect(TextCaret.byWord(page, 19, -1)).toBe(13);
    expect(TextCaret.byWord(page, 13, -1)).toBe(6);
    expect(TextCaret.byWord(page, 3, -1)).toBe(0);
  });

  it('stops at the page’s ends', () => {
    expect(TextCaret.byWord(page, 0, -1)).toBe(0);
    expect(TextCaret.byWord(page, page.text.length, 1)).toBe(page.text.length);
  });
});

describe('a caret moved by line', () => {
  it('lands on the next or previous line nearest where it stands across', () => {
    // After "Hel" (x 118): after "Sec" below.
    expect(TextCaret.byLine(page, 3, 1)).toBe(16);
    expect(TextCaret.byLine(page, 16, -1)).toBe(3);
  });

  it('lands at a shorter line’s end where it stands past it', () => {
    // After "Second line" (x 166): after "end" below.
    expect(TextCaret.byLine(page, 24, 1)).toBe(29);
  });

  it('goes to the text’s start from its first line, and its end from its last', () => {
    expect(TextCaret.byLine(page, 4, -1)).toBe(0);
    expect(TextCaret.byLine(page, 27, 1)).toBe(page.text.length);
  });
});

describe('where a caret is drawn', () => {
  it('stands at the left of the character after it, as tall as that character', () => {
    // "e" of "Hello" spans 106 to 112, 700 to 708.
    const [left, top, right, , , bottom] = TextCaret.quad(page, 1)!;
    expect([(left + right) / 2, top, bottom]).toEqual([106, 708, 700]);
  });

  it('stands at the right of the character before it at a line’s end or a space', () => {
    const middle = (at: number) => {
      const quad = TextCaret.quad(page, at)!;
      return (quad[0] + quad[2]) / 2;
    };
    expect(middle(11)).toBe(166);
    expect(middle(5)).toBe(130);
  });

  it('is a thin quad, and none where no drawn character is beside it', () => {
    const quad = TextCaret.quad(page, 0)!;
    expect(quad[2] - quad[0]).toBeGreaterThan(0);
    expect(quad[2] - quad[0]).toBeLessThan(2);
    expect(TextCaret.quad(PageText.of([32], [5, 5, 5, 5]), 0)).toBeNull();
  });
});

describe('what a move passes over, read aloud', () => {
  it('names the character, word or line the caret moved over', () => {
    expect(TextCaret.passed(page, 0, 1)).toBe('H');
    expect(TextCaret.passed(page, 11, 13)).toBe('new line');
    expect(TextCaret.passed(page, 5, 6)).toBe('space');
    expect(TextCaret.passed(page, 13, 19)).toBe('Second');
  });

  it('reads a line by the line the caret landed on', () => {
    expect(TextCaret.lineAt(page, 16)).toBe('Second line');
    expect(TextCaret.lineAt(page, page.text.length)).toBe('end');
  });
});

describe('a caret on lines with nothing drawn, or wide characters', () => {
  // "   \r\nabc\r\n   ": the first and last lines only generated spaces.
  const blank = pageOf([
    { text: '   ', x: 100, y: 700 },
    { text: 'abc', x: 100, y: 680 },
    { text: '   ', x: 100, y: 660 },
  ]);

  it('goes to a line’s start going down, and its end going up, where it stands on nothing drawn', () => {
    expect(TextCaret.byLine(blank, 1, 1)).toBe(5);
    expect(TextCaret.byLine(blank, 11, -1)).toBe(8);
  });

  it('stays at the start of a line with nothing drawn to stand nearest', () => {
    expect(TextCaret.byLine(blank, 6, -1)).toBe(0);
  });

  it('never lands between the halves of a wide character on another line', () => {
    const wide = pageOf([
      { text: 'ab', x: 100, y: 700 },
      { text: '𝐀𝐁', x: 100, y: 680 },
    ]);
    // After "a" (x 106): after "𝐀" below, past its two units.
    expect(TextCaret.byLine(wide, 1, 1)).toBe(6);
  });

  it('says nothing for no move, and reads an empty page’s line as empty', () => {
    expect(TextCaret.passed(page, 3, 3)).toBe('');
    expect(TextCaret.lineAt(PageText.of([], []), 0)).toBe('');
  });
});

describe('a caret over a lone line break', () => {
  // "ab\ncd": a file whose reader writes a bare line feed between its lines.
  const lone = PageText.of(
    [97, 98, 10, 99, 100],
    [0, 20, 6, 28, 6, 20, 12, 28, 12, 20, 12, 20, 0, 10, 6, 18, 6, 10, 12, 18],
  );

  it('moves down and up across it, as across a \\r\\n', () => {
    expect(TextCaret.byLine(lone, 1, 1)).toBe(4);
    expect(TextCaret.byLine(lone, 4, -1)).toBe(1);
  });
});
