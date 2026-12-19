import { describe, expect, it } from 'vitest';
import { parsePageChoice } from './pdf-page-choice';

// docs/specs/035-pdf-documents/organising-pages.md "The organise view": Select pages takes numbers and runs, odd,
// even, landscape and portrait, joined by commas; "Errors" names what a range that is none says.

const portrait = { width: 595, height: 842 };
const landscape = { width: 842, height: 595 };
const pages = [portrait, landscape, portrait, portrait, landscape, portrait];

describe('parsePageChoice', () => {
  it('takes numbers and runs, each page once, ascending', () => {
    expect(parsePageChoice('5, 1-3, 2', pages)).toEqual({ ok: true, indexes: [0, 1, 2, 4] });
  });

  it('takes odd and even pages by their number', () => {
    expect(parsePageChoice('odd', pages)).toEqual({ ok: true, indexes: [0, 2, 4] });
    expect(parsePageChoice('Even', pages)).toEqual({ ok: true, indexes: [1, 3, 5] });
  });

  it('takes landscape and portrait pages as shown, a square page counted portrait', () => {
    expect(parsePageChoice('landscape', pages)).toEqual({ ok: true, indexes: [1, 4] });
    expect(parsePageChoice('portrait', [...pages, { width: 500, height: 500 }])).toEqual({
      ok: true,
      indexes: [0, 2, 3, 5, 6],
    });
  });

  it('joins words and runs', () => {
    expect(parsePageChoice('1-3, 8, odd, landscape', [...pages, portrait, portrait])).toEqual({
      ok: true,
      indexes: [0, 1, 2, 4, 6, 7],
    });
  });

  it('names a run past the last page, as "Errors" says', () => {
    expect(parsePageChoice('40-50', pages)).toEqual({
      ok: false,
      reason: 'no-page',
      words: 'There are no pages 40-50. This PDF has 6 pages.',
    });
    expect(parsePageChoice('2, 40', pages)).toEqual({
      ok: false,
      reason: 'no-page',
      words: 'There is no page 40. This PDF has 6 pages.',
    });
    expect(parsePageChoice('0', [portrait])).toEqual({
      ok: false,
      reason: 'no-page',
      words: 'There is no page 0. This PDF has 1 page.',
    });
  });

  it('refuses what is no range', () => {
    for (const text of ['', ' , ', 'some', '3-1', '1-', 'odd even'])
      expect(parsePageChoice(text, pages)).toEqual({
        ok: false,
        reason: 'not-a-range',
        words: 'Pages like 1-3, 8, odd, even or landscape.',
      });
  });
});
