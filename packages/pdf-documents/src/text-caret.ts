// The text caret in a PDF's pages (docs/specs/035-pdf-documents/accessibility.md "Keyboard alone"): a caret place
// between the units of a page's text, moved by character and line, ⌥ by word; where it is drawn; and what a move
// passed over, read aloud. Pure: it reads a `PageText`, as `TextRange` does.
import type { Quad } from './mark';
import { PageText, type CharacterBox } from './page-text';
import { TextRange } from './text-range';

/** Which way a caret moves along the text: back toward its start, or on toward its end. */
export type CaretWay = -1 | 1;

// The reader's mark of a word broken by a hyphen at a line's end: part of the word.
const BROKEN_WORD = '\u0002';
const LETTER_OR_DIGIT = /[\p{L}\p{M}\p{N}\uD800-\uDFFF]/u;
const inWord = (unit: string | undefined): boolean =>
  unit !== undefined && (unit === BROKEN_WORD || LETTER_OR_DIGIT.test(unit));
const isBreak = (unit: string | undefined): boolean => unit === '\r' || unit === '\n';
const isHighHalf = (unit: string | undefined): boolean =>
  unit !== undefined && unit >= '\uD800' && unit <= '\uDBFF';

// A caret's width, against the height of the character it stands beside: a hairline that still shows.
const CARET_WIDTH_OF_HEIGHT = 0.08;

const clamp = (page: PageText, at: number): number => Math.min(Math.max(at, 0), page.text.length);

// A place inside a `\r\n` or between the halves of a character past the first plane is no place for a caret.
const between = (page: PageText, at: number): boolean =>
  (page.text[at - 1] === '\r' && page.text[at] === '\n') || isHighHalf(page.text[at - 1]);

const drawnBox = (page: PageText, index: number): CharacterBox | null => {
  const box = PageText.boxAt(page, index);
  return box && (box.right > box.left || box.top > box.bottom) ? box : null;
};

// Where a caret place stands across the page: the left of the drawn character after it, else the right of the one
// before it; null where neither is drawn.
function edgeAt(page: PageText, at: number): { x: number; box: CharacterBox } | null {
  const after = drawnBox(page, at);
  if (after) return { x: after.left, box: after };
  const before = drawnBox(page, at - 1);
  return before ? { x: before.right, box: before } : null;
}

export const TextCaret = {
  /** One character on, or back: a line's break and a character past the first plane each one step. */
  byCharacter: (page: PageText, at: number, way: CaretWay): number => {
    let next = clamp(page, at + way);
    while (next > 0 && next < page.text.length && between(page, next)) next += way;
    return next;
  },

  /** On to the end of the word the caret is in or the next; back to the start of the word it is in or the one before. */
  byWord: (page: PageText, at: number, way: CaretWay): number => {
    const { text } = page;
    let next = clamp(page, at);
    const unit = (place: number) => (way > 0 ? text[place] : text[place - 1]);
    const inside = (place: number) => (way > 0 ? place < text.length : place > 0);
    while (inside(next) && !inWord(unit(next))) next += way;
    while (inside(next) && inWord(unit(next))) next += way;
    return next;
  },

  /**
   * The place on the next or the previous line of the file nearest where the caret stands across; the text's start
   * from its first line, its end from its last.
   */
  byLine: (page: PageText, at: number, way: CaretWay): number => {
    const { text } = page;
    const [start, end] = TextRange.line(page, clamp(page, at));
    let target: readonly [number, number];
    if (way > 0) {
      if (end >= text.length) return text.length;
      const next = end + (text[end] === '\r' && text[end + 1] === '\n' ? 2 : 1);
      target = TextRange.line(page, next);
    } else {
      if (start === 0) return 0;
      let breakAt = start - 1;
      if (text[breakAt] === '\n' && text[breakAt - 1] === '\r') breakAt -= 1;
      target = TextRange.line(page, breakAt);
    }
    const across = edgeAt(page, clamp(page, at))?.x;
    if (across === undefined) return way > 0 ? target[0] : target[1];
    let best = target[0];
    let bestGap = Infinity;
    for (let place = target[0]; place <= target[1]; place += 1) {
      if (between(page, place)) continue;
      const x = edgeAt(page, place)?.x;
      if (x === undefined) continue;
      const gap = Math.abs(x - across);
      if (gap < bestGap) [best, bestGap] = [place, gap];
    }
    return best;
  },

  /** The caret drawn at a place: a thin quad as tall as the character beside it; null where none is drawn. */
  quad: (page: PageText, at: number): Quad | null => {
    const edge = edgeAt(page, at);
    if (!edge) return null;
    const { x, box } = edge;
    const width = Math.max((box.top - box.bottom) * CARET_WIDTH_OF_HEIGHT, 0.5);
    const left = x - width / 2;
    const right = x + width / 2;
    return [left, box.top, right, box.top, left, box.bottom, right, box.bottom];
  },

  /** What a move from one place to another passed over, as a screen reader says it. */
  passed: (page: PageText, from: number, to: number): string => {
    const [start, end] = TextRange.between(from, to);
    const text = page.text.slice(start, end);
    if (text === ' ') return 'space';
    if (text.length > 0 && [...text].every(isBreak)) return 'new line';
    return text
      .replaceAll(BROKEN_WORD, '')
      .replaceAll('\r\n', ' ')
      .replaceAll(/[\r\n]/g, ' ');
  },

  /** The file's line a caret place stands on, as a screen reader says it after a move by line. */
  lineAt: (page: PageText, at: number): string => {
    const place = clamp(page, at);
    const index = place === page.text.length && place > 0 ? place - 1 : place;
    const [start, end] = TextRange.line(page, index);
    return page.text.slice(start, end).replaceAll(BROKEN_WORD, '');
  },
};
