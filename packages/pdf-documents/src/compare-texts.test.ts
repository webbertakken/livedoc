// docs/specs/035-pdf-documents/document-tools.md "Matching pages" and "Word differences".
import { describe, expect, it } from 'vitest';
import { matchPages, pageSignatures, slotsAlike } from './compare-pages';
import { compareCounts, compareTexts } from './compare-texts';
import { pageWordsOf, wordRuns } from './compare-words';

// Pages of distinct words, so no two are alike by chance.
const page = (name: string, count = 40): string =>
  Array.from({ length: count }, (_, n) => `${name}${n}`).join(' ');

describe('pageWordsOf', () => {
  it('cuts runs of letters, marks and digits, and every other character but spacing on its own', () => {
    const words = pageWordsOf('Net 30 days, café\u0301 €5!');
    expect(words.words).toEqual(['Net', '30', 'days', ',', 'café\u0301', '€', '5', '!']);
    expect([...words.starts]).toEqual([0, 4, 7, 11, 13, 19, 20, 21]);
    expect([...words.ends]).toEqual([3, 6, 11, 12, 18, 20, 21, 22]);
  });

  it('reads no words in spacing alone', () => {
    expect(pageWordsOf(' \n\t ').words).toEqual([]);
  });
});

describe('wordRuns', () => {
  const runs = (a: string, b: string, most = 100) =>
    wordRuns(pageWordsOf(a).words, pageWordsOf(b).words, most);

  it('finds nothing where only the spacing differs', () => {
    expect(runs('pay within  thirty\ndays', 'pay within thirty days')).toEqual([]);
  });

  it('names a deleted run beside an inserted one replaced', () => {
    expect(runs('pay within thirty days', 'pay within sixty days')).toEqual([
      { kind: 'replaced', left: { from: 2, to: 3 }, right: { from: 2, to: 3 } },
    ]);
  });

  it('names runs inserted and deleted on their own', () => {
    expect(runs('a b c d e', 'a x b c e')).toEqual([
      { kind: 'inserted', left: { from: 1, to: 1 }, right: { from: 1, to: 2 } },
      { kind: 'deleted', left: { from: 3, to: 4 }, right: { from: 4, to: 4 } },
    ]);
  });

  it('compares lists either of which is empty', () => {
    expect(runs('', 'a b')).toEqual([
      { kind: 'inserted', left: { from: 0, to: 0 }, right: { from: 0, to: 2 } },
    ]);
    expect(runs('a b', '')).toEqual([
      { kind: 'deleted', left: { from: 0, to: 2 }, right: { from: 0, to: 0 } },
    ]);
    expect(runs('', '')).toEqual([]);
  });

  it('finds the fewest words inserted and deleted', () => {
    const found = runs('the cat sat on the mat', 'the dog sat on a mat today');
    expect(found).toEqual([
      { kind: 'replaced', left: { from: 1, to: 2 }, right: { from: 1, to: 2 } },
      { kind: 'replaced', left: { from: 4, to: 5 }, right: { from: 4, to: 5 } },
      { kind: 'inserted', left: { from: 6, to: 6 }, right: { from: 6, to: 7 } },
    ]);
  });

  it('gives up past the most words inserted and deleted', () => {
    expect(runs(page('a', 10), page('b', 10), 19)).toBeNull();
    expect(runs(page('a', 10), page('b', 10), 20)).toHaveLength(1);
  });
});

describe('matchPages', () => {
  const signed = (pages: readonly string[]) =>
    pageSignatures(
      pages.map((text) => pageWordsOf(text).words),
      64,
    );

  it('estimates how alike pages are from their signatures', () => {
    const [a, b, c] = signed([page('a'), page('a'), page('z')]);
    expect(slotsAlike(a!, b!)).toBe(64);
    expect(slotsAlike(a!, c!)).toBeLessThan(8);
  });

  it('holds two pages with no words alike, and one with none unlike one with some', () => {
    const [empty, blank, words] = signed(['', '  ', page('a')]);
    expect(slotsAlike(empty!, blank!)).toBe(64);
    expect(slotsAlike(empty!, words!)).toBe(0);
  });

  it('matches past an inserted page, never shifting every later one', () => {
    const left = signed([page('a'), page('b'), page('c')]);
    const right = signed([page('a'), page('new'), page('b'), page('c')]);
    expect(matchPages(left, right, 26)).toEqual({
      rows: [
        { kind: 'matched', left: 0, right: 0 },
        { kind: 'added', right: 1 },
        { kind: 'matched', left: 1, right: 2 },
        { kind: 'matched', left: 2, right: 3 },
      ],
      matched: 3,
    });
  });

  it('puts a removed page where the order puts it', () => {
    const left = signed([page('a'), page('gone'), page('b')]);
    const right = signed([page('a'), page('b')]);
    expect(matchPages(left, right, 26).rows).toEqual([
      { kind: 'matched', left: 0, right: 0 },
      { kind: 'removed', left: 1 },
      { kind: 'matched', left: 2, right: 1 },
    ]);
  });

  it('pairs a page added and one removed that are alike as moved, beside its new place', () => {
    const left = signed([page('a'), page('b'), page('c'), page('d')]);
    const right = signed([page('b'), page('c'), page('a'), page('d')]);
    expect(matchPages(left, right, 26)).toEqual({
      rows: [
        { kind: 'matched', left: 1, right: 0 },
        { kind: 'matched', left: 2, right: 1 },
        { kind: 'moved', left: 0, right: 2 },
        { kind: 'matched', left: 3, right: 3 },
      ],
      matched: 4,
    });
  });
});

describe('compareTexts', () => {
  it('names each difference with its words and where they sit on each page', () => {
    const left = [`${page('a')} pay within thirty days`, page('b')];
    const right = [`${page('a')} pay within sixty days`, page('b')];
    const compared = compareTexts(left, right);
    expect(compared.ok).toBe(true);
    if (!compared.ok) return;
    const at = left[0]!.indexOf('thirty');
    expect(compared.differences).toEqual([
      {
        kind: 'replaced',
        left: 0,
        right: 0,
        leftSpan: [at, at + 6],
        rightSpan: [at, at + 5],
        leftWords: 'thirty',
        rightWords: 'sixty',
      },
    ]);
  });

  it('quotes a run across lines with one space', () => {
    const compared = compareTexts([`${page('a')} one\ntwo`], [page('a')]);
    expect(compared.ok && compared.differences[0]).toMatchObject({
      kind: 'deleted',
      leftWords: 'one two',
      rightWords: '',
      rightSpan: null,
    });
  });

  it('lists pages added, removed and moved in the right side’s order, a moved page’s words after it', () => {
    const left = [page('a'), page('b'), page('gone'), `${page('c')} old`];
    const right = [`${page('c')} new`, page('a'), page('new'), page('b')];
    const compared = compareTexts(left, right);
    expect(compared.ok && compared.differences.map((d) => d.kind)).toEqual([
      'moved',
      'replaced',
      'added',
      'removed',
    ]);
  });

  it('says a pair too changed to compare word by word is changed throughout', () => {
    const left = [page('a', 30) + ' ' + page('x', 30)];
    const right = [page('a', 30) + ' ' + page('y', 30)];
    const compared = compareTexts(left, right, { pageMatch: 0.2, hashes: 64, maxEdits: 10 });
    expect(compared.ok && compared.differences).toEqual([
      { kind: 'throughout', left: 0, right: 0 },
    ]);
  });

  it('compares PDFs where half the shorter side’s pages match, and refuses fewer', () => {
    expect(compareTexts([page('a'), page('b'), page('c')], [page('x'), page('b')])).toEqual({
      ok: true,
      rows: [
        { kind: 'added', right: 0 },
        { kind: 'removed', left: 0 },
        { kind: 'matched', left: 1, right: 1 },
        { kind: 'removed', left: 2 },
      ],
      differences: [
        { kind: 'added', right: 0 },
        { kind: 'removed', left: 0 },
        { kind: 'removed', left: 2 },
      ],
    });
    expect(compareTexts([page('a'), page('b')], [page('x'), page('y')])).toEqual({
      ok: false,
      matched: 0,
      pages: 2,
    });
  });

  it('matches scans without text in order', () => {
    const compared = compareTexts(['', ''], ['', '']);
    expect(compared).toEqual({
      ok: true,
      rows: [
        { kind: 'matched', left: 0, right: 0 },
        { kind: 'matched', left: 1, right: 1 },
      ],
      differences: [],
    });
  });

  it('counts each kind for the summary', () => {
    const compared = compareTexts(
      [`${page('a')} one two`, page('b')],
      [`${page('a')} one three four`, page('b'), page('c')],
    );
    expect(compared.ok && compareCounts(compared.differences)).toEqual({
      replaced: 1,
      inserted: 0,
      deleted: 0,
      throughout: 0,
      moved: 0,
      added: 1,
      removed: 0,
      'picture-changed': 0,
      'picture-added': 0,
      'picture-removed': 0,
      'mark-added': 0,
      'mark-removed': 0,
    });
  });
});
