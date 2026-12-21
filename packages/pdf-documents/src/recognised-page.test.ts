// scans.md "What recognition gives"; live-editing-and-storage.md "The layout": `recognised`.
import { describe, expect, it } from 'vitest';
import { PDF_OCR_MAX_LANGUAGES, PDF_OCR_MAX_WORDS, PDF_OCR_WORD_MAX_CHARS } from './limits';
import { PageText } from './page-text';
import * as Y from 'yjs';
import { PdfLiveChanges } from './live-changes';
import { PdfChange, PdfChangeset } from './pdf-change';
import { RecognisedPage, type RecognisedWord } from './recognised-page';

const word = (text: string, left: number, line = false, confidence = 0.9): RecognisedWord => ({
  text,
  box: [left, 700, left + text.length * 6, 712],
  confidence,
  line,
});

const page = RecognisedPage.of(
  [word('Dear', 72, true), word('reader,', 104), word('Thanks', 72, true, 0.42)],
  ['eng'],
  300,
)!;

describe('a recognised page', () => {
  it('keeps its words with their lines, boxes and confidences through its entry', () => {
    const entry = RecognisedPage.entry(page);
    expect(entry).toEqual({
      text: 'Dear reader,\nThanks',
      boxes: [720, 7000, 960, 7120, 1040, 7000, 1460, 7120, 720, 7000, 1080, 7120],
      confidence: [90, 90, 42],
      languages: ['eng'],
      dpi: 300,
    });
    expect(RecognisedPage.read(entry)).toEqual(page);
  });

  it('drops words with nothing left, cuts long ones, and keeps a dropped word’s line start', () => {
    const long = 'x'.repeat(PDF_OCR_WORD_MAX_CHARS + 5);
    const read = RecognisedPage.of(
      [word(' ', 72, true), word('one', 72), word('', 72, true), word(`t w${long}`, 100)],
      ['eng', 'nld'],
      149.6,
    );
    expect(read?.words.map(({ text, line }) => [text, line])).toEqual([
      ['one', true],
      [`tw${long}`.slice(0, PDF_OCR_WORD_MAX_CHARS), true],
    ]);
    expect(read?.dpi).toBe(150);
    expect(RecognisedPage.of([word(' ', 72)], ['eng'], 300)).toBeNull();
  });

  it('keeps at most the words a page may hold, and confidences within 0 to 1', () => {
    const many = Array.from({ length: PDF_OCR_MAX_WORDS + 3 }, (_, at) =>
      word('a', at % 500, false, at === 0 ? 2 : -1),
    );
    const read = RecognisedPage.of(many, ['eng'], 300)!;
    expect(read.words).toHaveLength(PDF_OCR_MAX_WORDS);
    expect(read.words[0]!.confidence).toBe(1);
    expect(read.words[1]!.confidence).toBe(0);
  });

  it.each([
    ['nothing', null],
    ['a string', 'Dear'],
    ['no text', { ...RecognisedPage.entry(page), text: 1 }],
    ['no boxes', { ...RecognisedPage.entry(page), boxes: 'x' }],
    ['no confidences', { ...RecognisedPage.entry(page), confidence: [] }],
    ['a box short', { ...RecognisedPage.entry(page), boxes: [1, 2, 3] }],
    ['a confidence over 100', { ...RecognisedPage.entry(page), confidence: [90, 90, 101] }],
    ['a box no whole number', { ...RecognisedPage.entry(page), boxes: Array(12).fill(0.5) }],
    ['no languages', { ...RecognisedPage.entry(page), languages: [] }],
    ['languages no list', { ...RecognisedPage.entry(page), languages: 'eng' }],
    ['a language no code', { ...RecognisedPage.entry(page), languages: ['English'] }],
    [
      'too many languages',
      { ...RecognisedPage.entry(page), languages: Array(PDF_OCR_MAX_LANGUAGES + 1).fill('eng') },
    ],
    ['no resolution', { ...RecognisedPage.entry(page), dpi: 0 }],
    ['fewer words than confidences', { ...RecognisedPage.entry(page), text: 'Dear reader,' }],
    ['more words than confidences', { ...RecognisedPage.entry(page), text: 'a b c d' }],
    ['two breaks in a row', { ...RecognisedPage.entry(page), text: 'Dear  reader,\nThanks' }],
    ['a break first', { ...RecognisedPage.entry(page), text: ' Dear reader,\nThanks' }],
    ['a break last', { ...RecognisedPage.entry(page), text: 'Dear reader,\nThanks ' }],
  ])('reads %s as no recognised page', (_name, value) => {
    expect(RecognisedPage.read(value)).toBeNull();
  });

  it('reads as page text: each character a share of its word’s box, breaks between words', () => {
    const text = RecognisedPage.pageText(page);
    expect(text.text).toBe('Dear reader,\nThanks');
    expect(PageText.boxAt(text, 1)).toEqual({ left: 78, bottom: 700, right: 84, top: 712 });
    expect(PageText.boxAt(text, 4)).toEqual({ left: 0, bottom: 0, right: 0, top: 0 });
    expect(PageText.within(text, [70, 690, 200, 720])).toBe('Dear reader, Thanks');
  });

  it('is the page’s text only where the file has no words of its own', () => {
    const blank = PageText.of([0x20, 0x0a], [0, 0, 0, 0, 0, 0, 0, 0]);
    const own = PageText.of([0x41], [0, 0, 1, 1]);
    expect(RecognisedPage.textOf(null, page)?.text).toBe('Dear reader,\nThanks');
    expect(RecognisedPage.textOf(blank, page)?.text).toBe('Dear reader,\nThanks');
    expect(RecognisedPage.textOf(own, page)).toBe(own);
    expect(RecognisedPage.textOf(blank, null)).toBe(blank);
    expect(RecognisedPage.textOf(null, null)).toBeNull();
  });
});

describe('the live changes’ recognised pages', () => {
  it('reads each page’s words by its name, skipping an entry that is none or a name that is no page', () => {
    const doc = PdfLiveChanges.load();
    expect(PdfChangeset.apply(doc, [PdfChange.recognise('p:4', page)]).ok).toBe(true);
    doc.transact(() => {
      const bad = new Y.Map<unknown>();
      doc.getMap('recognised').set('p:5', bad);
      bad.set('text', 7);
      doc.getMap('recognised').set('nowhere', new Y.Map());
      doc.getMap('recognised').set('p:6', 'words');
    });
    expect([...PdfLiveChanges.recognised(doc)]).toEqual([['p:4', page]]);
  });
});

// scans.md "Reviewing recognised text": the words below PDF_OCR_LOW_CONFIDENCE are offered, in reading order; Accept
// sets one as read, its spaces out and cut, and makes it sure.
describe('reviewing a page’s recognised words', () => {
  const reviewed = RecognisedPage.of(
    [
      { text: 'Sure', box: [72, 700, 110, 714], confidence: 0.9, line: true },
      { text: 'Unsure', box: [116, 700, 160, 714], confidence: 0.4, line: false },
      { text: 'Edge', box: [72, 680, 110, 694], confidence: 0.6, line: true },
      { text: 'Low', box: [116, 680, 160, 694], confidence: 0.59, line: false },
    ],
    ['eng'],
    300,
  )!;

  it('offers the words below the threshold', () => {
    expect(RecognisedPage.unsure(reviewed)).toEqual([1, 3]);
  });

  it('sets a word as read and makes it sure, keeping the rest', () => {
    const accepted = RecognisedPage.accept(reviewed, 1, ' In sure ')!;
    expect(accepted.words[1]).toEqual({ ...reviewed.words[1], text: 'Insure', confidence: 1 });
    expect(accepted.words.filter((_, at) => at !== 1)).toEqual(
      reviewed.words.filter((_, at) => at !== 1),
    );
    expect(RecognisedPage.unsure(accepted)).toEqual([3]);
    expect(RecognisedPage.read(RecognisedPage.entry(accepted))).toEqual(accepted);
    expect(RecognisedPage.accept(reviewed, 0, 'x'.repeat(80))!.words[0]!.text).toHaveLength(64);
  });

  it('refuses a word that is not there, or nothing to set it as', () => {
    expect(RecognisedPage.accept(reviewed, 9, 'Word')).toBeNull();
    expect(RecognisedPage.accept(reviewed, 1, '  ')).toBeNull();
  });
});
