// docs/specs/035-pdf-documents/document-tools.md "Options": Compare text only.
import { describe, expect, it } from 'vitest';
import { anchorsOf, compareWholeTexts, wholeRuns } from './compare-whole';
import { numberedWords, pageWordsOf } from './compare-words';

const numbers = (a: string, b: string) => numberedWords(pageWordsOf(a).words, pageWordsOf(b).words);

describe('anchorsOf', () => {
  it('keeps the words found once on each side, in the same order on both', () => {
    const [a, b] = numbers('x a y b c', 'b a c z');
    // a, b and c are each found once on both sides; a then c and b then c rise on both, the later-found kept.
    expect(anchorsOf(a, b)).toEqual([
      [3, 0],
      [4, 2],
    ]);
  });

  it('keeps no word found twice on either side', () => {
    const [a, b] = numbers('a a b', 'a b b');
    expect(anchorsOf(a, b)).toEqual([]);
  });
});

describe('wholeRuns', () => {
  it('compares the words between two anchors by the fewest edits', () => {
    const [a, b] = numbers('one the cat two', 'one the dog two');
    expect(wholeRuns(a, b, 10)).toEqual([
      { kind: 'replaced', left: { from: 2, to: 3 }, right: { from: 2, to: 3 } },
    ]);
  });

  it('makes a stretch past the budget one replaced, and keeps the anchors either side', () => {
    const [a, b] = numbers('one p q r s two k', 'one w t y z two m');
    expect(wholeRuns(a, b, 2)).toEqual([
      { kind: 'replaced', left: { from: 1, to: 5 }, right: { from: 1, to: 5 } },
      { kind: 'replaced', left: { from: 6, to: 7 }, right: { from: 6, to: 7 } },
    ]);
  });

  it('names a stretch past the budget on one side only deleted or inserted', () => {
    const [a, b] = numbers('one p q r two', 'one two');
    expect(wholeRuns(a, b, 1)).toEqual([
      { kind: 'deleted', left: { from: 1, to: 4 }, right: { from: 1, to: 1 } },
    ]);
    const [c, d] = numbers('one two', 'one p q r two');
    expect(wholeRuns(c, d, 1)).toEqual([
      { kind: 'inserted', left: { from: 1, to: 1 }, right: { from: 1, to: 4 } },
    ]);
  });
});

describe('compareWholeTexts', () => {
  it('finds no difference where only the page breaks moved', () => {
    const compared = compareWholeTexts(
      ['pay within thirty', 'days of'],
      ['pay within', 'thirty days of'],
    );
    expect(compared.differences).toEqual([]);
    expect(compared.rows).toEqual([
      { kind: 'matched', left: 0, right: 0 },
      { kind: 'matched', left: 1, right: 1 },
    ]);
    expect(compared.words).toBe(10);
  });

  it('names each difference by the pages its words sit on, with where they sit', () => {
    const compared = compareWholeTexts(
      ['intro text', 'pay within thirty days'],
      ['intro text pay', 'within sixty days'],
    );
    expect(compared.differences).toEqual([
      {
        kind: 'replaced',
        left: 1,
        right: 1,
        leftSpan: [11, 17],
        rightSpan: [7, 12],
        leftWords: 'thirty',
        rightWords: 'sixty',
      },
    ]);
  });

  it('cuts a run crossing pages at each page, its pieces paired in order', () => {
    const compared = compareWholeTexts(['a b c', 'd e f'], ['a x', 'y z f']);
    expect(compared.differences).toEqual([
      {
        kind: 'replaced',
        left: 0,
        right: 0,
        leftSpan: [2, 5],
        rightSpan: [2, 3],
        leftWords: 'b c',
        rightWords: 'x',
      },
      {
        kind: 'replaced',
        left: 1,
        right: 1,
        leftSpan: [0, 3],
        rightSpan: [0, 3],
        leftWords: 'd e',
        rightWords: 'y z',
      },
    ]);
  });

  it('names an insertion by the left page where it sits, and a deletion by the right page', () => {
    const inserted = compareWholeTexts(['a b', 'c'], ['a b', 'new c']);
    expect(inserted.differences).toMatchObject([
      { kind: 'inserted', left: 1, right: 1, leftSpan: null, rightWords: 'new', leftWords: '' },
    ]);
    const deleted = compareWholeTexts(['a b', 'old c'], ['a b', 'c']);
    expect(deleted.differences).toMatchObject([
      { kind: 'deleted', left: 1, right: 1, rightSpan: null, leftWords: 'old', rightWords: '' },
    ]);
  });

  it('cuts a deletion past the other side’s last page into a piece a page, each beside the last right page', () => {
    const compared = compareWholeTexts(['a', 'b', 'c'], ['a']);
    expect(compared.differences).toMatchObject([
      { kind: 'deleted', left: 1, right: 0, leftWords: 'b' },
      { kind: 'deleted', left: 2, right: 0, leftWords: 'c' },
    ]);
    expect(compared.rows).toEqual([
      { kind: 'matched', left: 0, right: 0 },
      { kind: 'removed', left: 1 },
      { kind: 'removed', left: 2 },
    ]);
  });

  it('rows a right side longer than the left with the pages beside none', () => {
    expect(compareWholeTexts(['a'], ['a', 'b']).rows).toEqual([
      { kind: 'matched', left: 0, right: 0 },
      { kind: 'added', right: 1 },
    ]);
  });

  it('skips pages with no words when it finds the page a word sits on', () => {
    const compared = compareWholeTexts(['a', '', 'b'], ['a', '', 'c']);
    expect(compared.differences).toMatchObject([
      { kind: 'replaced', left: 2, right: 2, leftWords: 'b', rightWords: 'c' },
    ]);
  });

  it('compares sides with no pages', () => {
    expect(compareWholeTexts([], [])).toEqual({ ok: true, rows: [], differences: [], words: 0 });
    expect(compareWholeTexts([], ['a']).differences).toMatchObject([
      { kind: 'inserted', left: 0, right: 0, rightWords: 'a', leftWords: '' },
    ]);
  });
});
