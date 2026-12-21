// Review recognised text (docs/specs/035-pdf-documents/scans.md "Reviewing recognised text"): the words below
// `PDF_OCR_LOW_CONFIDENCE` on the pages standing, in page order then reading order, and Accept, which sets one as read
// and makes it sure by the person's own origin, so it is a step of their Undo.
import type * as Y from 'yjs';
import {
  PdfChange,
  PdfChangeset,
  PdfLiveChanges,
  RecognisedPage,
  type Box,
  type PageMatrix,
  type PageName,
  type TileRect,
} from '@livedoc/pdf-documents';
import { debugLog } from '@/lib/debug-log';
import { PDF_LOCAL_ORIGIN } from './pdf-undo';

/** A word offered for review: its page, by name and place, its place on the page, what was read, and its box. */
export type ReviewWord = {
  readonly page: PageName;
  readonly index: number;
  readonly at: number;
  readonly text: string;
  readonly box: Box;
};

/** The words offered, the pages in `pages`' order (those standing). */
export function reviewQueue(
  recognised: ReadonlyMap<PageName, RecognisedPage>,
  pages: readonly PageName[],
): ReviewWord[] {
  return pages.flatMap((page, index) => {
    const read = recognised.get(page);
    if (!read) return [];
    return RecognisedPage.unsure(read).map((at) => {
      const { text, box } = read.words[at]!;
      return { page, index, at, text, box };
    });
  });
}

/** Accept's outcome: the word set otherwise than read, or as read; gone from its page; or nothing to set. */
export type AcceptOutcome = 'corrected' | 'confirmed' | 'gone' | 'refused';

/**
 * Sets the word as `text` reads, made sure: 'corrected' where that differs from what was read; 'gone' where its page no longer holds it as offered (recognised again,
 * or deleted), 'refused' where nothing of `text` is left.
 */
export function acceptWord(doc: Y.Doc, word: ReviewWord, text: string): AcceptOutcome {
  const page = PdfLiveChanges.recognised(doc).get(word.page);
  const held = page?.words[word.at];
  const deleted = PdfLiveChanges.pagePlaces(doc).get(word.page)?.deleted;
  if (!page || !held || deleted || held.text !== word.text || held.box.join() !== word.box.join()) {
    debugLog(`[pdf] recognised-word-gone page=${word.index + 1}`);
    return 'gone';
  }
  const accepted = RecognisedPage.accept(page, word.at, text);
  if (!accepted) return 'refused';
  const changed = accepted.words[word.at]!.text !== held.text;
  if (!PdfChangeset.apply(doc, [PdfChange.recognise(word.page, accepted)], PDF_LOCAL_ORIGIN).ok)
    return 'refused';
  debugLog(`[pdf] recognised-word-accepted page=${word.index + 1} changed=${changed}`);
  return changed ? 'corrected' : 'confirmed';
}

/** How much larger than the page a word's picture is drawn, and the margin round its box, in points (default). */
export const WORD_PICTURE_SCALE = 3;
export const WORD_PICTURE_MARGIN = 2;

/**
 * The tile a word's picture is drawn as: its box and the margin round it, through the page's matrix at scale 1, in
 * the pixels of the page drawn at `WORD_PICTURE_SCALE`.
 */
export function wordTile(
  [a, b, c, d, e, f]: PageMatrix,
  [left, bottom, right, top]: Box,
): { scale: number; rect: TileRect } {
  const [x0, y0, x1, y1] = [
    left - WORD_PICTURE_MARGIN,
    bottom - WORD_PICTURE_MARGIN,
    right + WORD_PICTURE_MARGIN,
    top + WORD_PICTURE_MARGIN,
  ];
  const points = [
    [x0, y0],
    [x1, y0],
    [x0, y1],
    [x1, y1],
  ].map(([x, y]) => [a * x! + c * y! + e, b * x! + d * y! + f]);
  const xs = points.map(([x]) => x! * WORD_PICTURE_SCALE);
  const ys = points.map(([, y]) => y! * WORD_PICTURE_SCALE);
  const x = Math.min(...xs);
  const y = Math.min(...ys);
  return {
    scale: WORD_PICTURE_SCALE,
    rect: { x, y, width: Math.max(...xs) - x, height: Math.max(...ys) - y },
  };
}
