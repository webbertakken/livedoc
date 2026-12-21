// docs/specs/035-pdf-documents/scans.md "Reviewing recognised text": the low-confidence words of the pages standing,
// in page order then reading order; Accept sets one and makes it sure by the person's origin; a word gone meanwhile
// is said gone, and nothing is left to set is refused.
import { describe, expect, it, vi } from 'vitest';
import {
  PdfChange,
  PdfLiveChanges,
  RecognisedPage,
  type PageName,
  type RecognisedWord,
} from '@livedoc/pdf-documents';
import { debugLog } from '@/lib/debug-log';
import { acceptWord, reviewQueue, wordTile } from './pdf-recognised-review';
import { PDF_LOCAL_ORIGIN } from './pdf-undo';

vi.mock('@/lib/debug-log', () => ({ debugLog: vi.fn() }));

const word = (text: string, confidence: number, x: number): RecognisedWord => ({
  text,
  box: [x, 700, x + 40, 714],
  confidence,
  line: x === 72,
});

const read = (...words: RecognisedWord[]) => RecognisedPage.of(words, ['eng'], 300)!;

function recognisedDoc(pages: ReadonlyMap<PageName, RecognisedPage>) {
  const doc = PdfLiveChanges.load();
  for (const [page, words] of pages) PdfChange.apply(doc, PdfChange.recognise(page, words));
  return doc;
}

const PAGES = new Map<PageName, RecognisedPage>([
  ['p:4', read(word('Fine', 0.9, 72), word('Hazy', 0.3, 120))],
  ['p:3', read(word('Blur', 0.5, 72), word('Smudge', 0.2, 120))],
]);

describe('reviewQueue', () => {
  it('offers the unsure words of the pages standing, in page order then reading order', () => {
    expect(
      reviewQueue(PAGES, ['p:3', 'p:5', 'p:4']).map(({ page, index, at, text }) => [
        page,
        index,
        at,
        text,
      ]),
    ).toEqual([
      ['p:3', 0, 0, 'Blur'],
      ['p:3', 0, 1, 'Smudge'],
      ['p:4', 2, 1, 'Hazy'],
    ]);
  });
});

describe('acceptWord', () => {
  it('corrects a word, made sure, as a step of the person’s own', () => {
    const doc = recognisedDoc(PAGES);
    const origins: unknown[] = [];
    doc.on('update', (_update: Uint8Array, origin: unknown) => origins.push(origin));
    const [first] = reviewQueue(PAGES, ['p:3']);
    expect(acceptWord(doc, first!, 'Blue')).toBe('corrected');
    expect(PdfLiveChanges.recognised(doc).get('p:3')!.words[0]).toMatchObject({
      text: 'Blue',
      confidence: 1,
    });
    expect(origins).toEqual([PDF_LOCAL_ORIGIN]);
    expect(debugLog).toHaveBeenCalledWith('[pdf] recognised-word-accepted page=1 changed=true');
  });

  it('confirms a word as read', () => {
    const doc = recognisedDoc(PAGES);
    const [, second] = reviewQueue(PAGES, ['p:3']);
    expect(acceptWord(doc, second!, 'Smudge')).toBe('confirmed');
    expect(reviewQueue(PdfLiveChanges.recognised(doc), ['p:3'])).toHaveLength(1);
  });

  it('says a word gone from its page, and refuses nothing to set', () => {
    const doc = recognisedDoc(PAGES);
    const [first, second] = reviewQueue(PAGES, ['p:3']);
    expect(acceptWord(doc, first!, '  ')).toBe('refused');
    PdfChange.apply(doc, PdfChange.recognise('p:3', read(word('Other', 0.2, 72))));
    expect(acceptWord(doc, first!, 'Blue')).toBe('gone');
    expect(acceptWord(doc, second!, 'Blue')).toBe('gone');
    const [hazy] = reviewQueue(PAGES, ['p:4']);
    PdfChange.apply(doc, PdfChange.deletePage('p:4', null, 'someone')!);
    expect(acceptWord(doc, hazy!, 'Hazy')).toBe('gone');
    expect(acceptWord(PdfLiveChanges.load(), hazy!, 'Hazy')).toBe('gone');
    expect(debugLog).toHaveBeenCalledWith('[pdf] recognised-word-gone page=1');
  });
});

describe('wordTile', () => {
  it('draws the box and its margin at three times, through the page’s matrix', () => {
    // A Letter page unturned: y runs down from the top.
    expect(wordTile([1, 0, 0, -1, 0, 792], [72, 700, 112, 714])).toEqual({
      scale: 3,
      rect: { x: 210, y: 228, width: 132, height: 54 },
    });
  });
});
