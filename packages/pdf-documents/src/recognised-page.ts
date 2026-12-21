// A scanned page's recognised words (docs/specs/035-pdf-documents/scans.md "What recognition gives";
// live-editing-and-storage.md "The layout": `recognised`): each word with its box on the page and how sure recognition
// was, as one entry of the live changes by page name. The entry is compact, as a dense page holds a thousand words:
// the words as one text, a space between two on a line and a line break where a line ends, their boxes in tenths of a
// point and their confidences in percent. Value objects: read and written here, never a reference into the live
// changes.
import type { Box } from './mark';
import { PageText } from './page-text';
import {
  PDF_OCR_LOW_CONFIDENCE,
  PDF_OCR_MAX_LANGUAGES,
  PDF_OCR_MAX_WORDS,
  PDF_OCR_WORD_MAX_CHARS,
} from './limits';

/** One word read off a scan: its characters, its box in page points, and confidence from 0 to 1. */
export type RecognisedWord = {
  readonly text: string;
  readonly box: Box;
  readonly confidence: number;
  /** Whether it starts a line: the first word of a page always does. */
  readonly line: boolean;
};

/** A page's recognised words in reading order, the languages they were read in, and the resolution read at. */
export type RecognisedPage = {
  readonly words: readonly RecognisedWord[];
  readonly languages: readonly string[];
  readonly dpi: number;
};

/** The entry as the live changes hold it. */
type RecognisedEntry = {
  readonly text: string;
  readonly boxes: readonly number[];
  readonly confidence: readonly number[];
  readonly languages: readonly string[];
  readonly dpi: number;
};

// A language as Tesseract names its data: `eng`, `chi_sim`.
const LANGUAGE = /^[a-z]{3}(_[a-z]{3,4})?$/;
const BREAKS = /[\s]/u;
const MAX_DPI = 10_000;
const MAX_TENTHS = 144_000;

const tenths = (points: number): number => Math.round(points * 10);
const percent = (confidence: number): number =>
  Math.round(Math.min(1, Math.max(0, confidence)) * 100);

const isWholeIn = (value: unknown, least: number, most: number): value is number =>
  Number.isInteger(value) && (value as number) >= least && (value as number) <= most;

/** A word as it may be kept: its breaks taken out, cut to the longest a word may be; empty where nothing is left. */
const keptWord = (text: string): string =>
  Array.from(text.replace(/\s+/gu, '')).slice(0, PDF_OCR_WORD_MAX_CHARS).join('');

function wordsOf(entry: RecognisedEntry): RecognisedWord[] | null {
  const { text, boxes, confidence } = entry;
  const words: RecognisedWord[] = [];
  let line = true;
  let word = '';
  const close = (): boolean => {
    const at = words.length;
    if (word === '' || at >= confidence.length) return false;
    const box = boxes.slice(at * 4, at * 4 + 4).map((tenth) => tenth / 10);
    words.push({ text: word, box: box as unknown as Box, confidence: confidence[at]! / 100, line });
    word = '';
    return true;
  };
  for (const character of text) {
    if (!BREAKS.test(character)) {
      word += character;
      continue;
    }
    if (!close()) return null;
    line = character === '\n';
  }
  return close() ? words : null;
}

function entryOf(value: unknown): RecognisedEntry | null {
  if (typeof value !== 'object' || value === null) return null;
  const { text, boxes, confidence, languages, dpi } = value as Record<string, unknown>;
  if (typeof text !== 'string' || !Array.isArray(boxes) || !Array.isArray(confidence)) return null;
  if (!Array.isArray(languages) || languages.length === 0) return null;
  if (languages.length > PDF_OCR_MAX_LANGUAGES) return null;
  if (!languages.every((code) => typeof code === 'string' && LANGUAGE.test(code))) return null;
  if (!isWholeIn(dpi, 1, MAX_DPI)) return null;
  if (confidence.length === 0 || confidence.length > PDF_OCR_MAX_WORDS) return null;
  if (boxes.length !== confidence.length * 4) return null;
  if (!confidence.every((sure) => isWholeIn(sure, 0, 100))) return null;
  if (!boxes.every((tenth) => isWholeIn(tenth, -MAX_TENTHS, MAX_TENTHS))) return null;
  return { text, boxes, confidence, languages, dpi };
}

export const RecognisedPage = {
  /**
   * The page as recognition hands it over: words with no characters left are dropped, each cut to
   * `PDF_OCR_WORD_MAX_CHARS`, and at most `PDF_OCR_MAX_WORDS` kept; null where no word is left.
   */
  of: (
    words: readonly RecognisedWord[],
    languages: readonly string[],
    dpi: number,
  ): RecognisedPage | null => {
    const kept: RecognisedWord[] = [];
    let line = true;
    for (const word of words) {
      line ||= word.line;
      const text = keptWord(word.text);
      if (text === '') continue;
      if (kept.length === PDF_OCR_MAX_WORDS) break;
      kept.push({ ...word, text, confidence: percent(word.confidence) / 100, line });
      line = false;
    }
    if (kept.length === 0) return null;
    return { words: kept, languages: [...languages], dpi: Math.round(dpi) };
  },

  /** The entry the live changes keep for the page. */
  entry: (page: RecognisedPage): Readonly<Record<string, unknown>> => ({
    text: page.words
      .map((word, at) => (at === 0 ? word.text : `${word.line ? '\n' : ' '}${word.text}`))
      .join(''),
    boxes: page.words.flatMap((word) => word.box.map(tenths)),
    confidence: page.words.map((word) => percent(word.confidence)),
    languages: [...page.languages],
    dpi: page.dpi,
  }),

  /** The page an entry holds; null for one that is not a recognised page, which is read as none. */
  read: (value: unknown): RecognisedPage | null => {
    const entry = entryOf(value);
    if (!entry) return null;
    const words = wordsOf(entry);
    if (!words || words.length !== entry.confidence.length) return null;
    return { words, languages: entry.languages, dpi: entry.dpi };
  },

  /**
   * The page's words as page text: each character's box a share of its word's, a space or a line break between two
   * words with an empty box, as a reader adds its own.
   */
  pageText: (page: RecognisedPage): PageText => {
    const codes: number[] = [];
    const boxes: number[] = [];
    for (const [at, word] of page.words.entries()) {
      if (at > 0) {
        codes.push(word.line ? 0x0a : 0x20);
        boxes.push(0, 0, 0, 0);
      }
      const characters = Array.from(word.text);
      const [left, bottom, right, top] = word.box;
      const step = (right - left) / characters.length;
      for (const [nth, character] of characters.entries()) {
        codes.push(character.codePointAt(0)!);
        boxes.push(left + step * nth, bottom, left + step * (nth + 1), top);
      }
    }
    return PageText.of(codes, boxes);
  },

  /** The places of the words below `PDF_OCR_LOW_CONFIDENCE`, in reading order (scans.md "Reviewing recognised text"). */
  unsure: (page: RecognisedPage): number[] =>
    page.words.flatMap((word, at) => (word.confidence < PDF_OCR_LOW_CONFIDENCE ? [at] : [])),

  /**
   * The page with the word at `at` set as `text` reads, its spaces taken out and cut, and made sure; null where there
   * is no such word or nothing of `text` is left (scans.md "Reviewing recognised text").
   */
  accept: (page: RecognisedPage, at: number, text: string): RecognisedPage | null => {
    const word = page.words[at];
    const kept = keptWord(text);
    if (!word || kept === '') return null;
    const words = page.words.map((each, nth) =>
      nth === at ? { ...each, text: kept, confidence: 1 } : each,
    );
    return { ...page, words };
  },

  /**
   * The text a page is read as (scans.md "What recognition gives"): its file's own where it holds any word, else its
   * recognised words where there are some, else the file's.
   */
  textOf: (file: PageText | null, recognised: RecognisedPage | null): PageText | null =>
    recognised && !(file && /\S/u.test(file.text)) ? RecognisedPage.pageText(recognised) : file,
} as const;
