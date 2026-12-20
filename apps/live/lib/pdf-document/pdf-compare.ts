// Tools > Compare's reading and naming (docs/specs/035-pdf-documents/document-tools.md "Comparing", "Choosing what to
// compare", "The compare view"): each side opened in an engine of its own, its password asked where it asks one, its
// pages' texts read up to PDF_COMPARE_MAX_PAGES, and the comparison made in the right side's worker. Then what the
// view says: the bar's line, the summary, and each difference's name in the list.
import {
  compareCounts,
  PDF_COMPARE_MAX_PAGES,
  PDF_COMPARE_QUOTE_MAX_CHARS,
  type CompareDifference,
  type CompareDifferenceKind,
  type PageInfo,
  type PageText,
  type PdfComparison,
  type PdfEngine,
} from '@livedoc/pdf-documents';
import { debugLog } from '@/lib/debug-log';

export const PDF_COMPARE_COPY = {
  title: 'Compare',
  with: 'Compare this PDF with',
  file: 'A PDF file…',
  document: 'A PDF document…',
  documentTitle: 'Compare with a PDF document',
  nothingToCompare: 'This document has no PDF to compare.',
  comparing: 'Comparing…',
  locked: 'Protected. Enter its password to compare it.',
  unreadable: "That PDF couldn't be read.",
  tooDifferent: 'These PDFs share too little to compare page by page.',
  now: 'this PDF now',
  previous: 'Previous',
  next: 'Next',
  close: 'Close',
  differences: 'Differences',
  none: 'No differences in the text.',
  added: 'Page added',
  removed: 'Page removed',
  movedFrom: (page: number) => `Moved from page ${page}`,
  cut: `Pages after ${PDF_COMPARE_MAX_PAGES.toLocaleString('en-GB')} are not compared.`,
  line: (other: string) => `${other} with this PDF now`,
} as const;

/** One side opened: its engine, its pages, and the texts read of the first PDF_COMPARE_MAX_PAGES. */
export type CompareSide = {
  readonly name: string;
  readonly engine: CompareEngine;
  readonly pages: readonly PageInfo[];
  /** Each page's text, as the reader reads it; null where a page's could not be read. */
  readonly texts: readonly (PageText | null)[];
};

export type CompareEngine = Pick<
  PdfEngine,
  'open' | 'unlock' | 'pageText' | 'compareTexts' | 'drawPage' | 'drawTile' | 'close'
>;

/** A side being opened: open, waiting for its password (`wrong` where the last one given did not open it), or not. */
export type SideOpened =
  | { readonly outcome: 'open'; readonly pages: readonly PageInfo[] }
  | { readonly outcome: 'password'; readonly wrong: boolean }
  | { readonly outcome: 'unreadable' };

const sideOpened = (opened: Awaited<ReturnType<PdfEngine['open']>>): SideOpened => {
  if (opened.ok) return { outcome: 'open', pages: opened.pages };
  if (opened.needsPassword) return { outcome: 'password', wrong: opened.wrong === true };
  return { outcome: 'unreadable' };
};

/** A side's bytes opened in its engine. */
export const openSide = async (
  engine: CompareEngine,
  bytes: Uint8Array<ArrayBuffer>,
): Promise<SideOpened> => sideOpened(await engine.open(bytes));

/** A side waiting for its password, given one. */
export const unlockSide = async (engine: CompareEngine, password: string): Promise<SideOpened> =>
  sideOpened(await engine.unlock(password));

/** The texts of a side's first PDF_COMPARE_MAX_PAGES pages. */
export async function readSideTexts(
  engine: CompareEngine,
  pages: number,
): Promise<readonly (PageText | null)[]> {
  const count = Math.min(pages, PDF_COMPARE_MAX_PAGES);
  return Promise.all(Array.from({ length: count }, (_, index) => engine.pageText(index)));
}

/** The comparison of two sides read, made in the right side's worker; null where it stopped. */
export async function compareSides(
  left: CompareSide,
  right: CompareSide,
): Promise<PdfComparison | null> {
  const textsOf = (side: CompareSide) => side.texts.map((text) => text?.text ?? '');
  const compared = await right.engine.compareTexts(textsOf(left), textsOf(right));
  if (!compared) debugLog('[pdf] compare-failed side=right reason=stopped');
  return compared;
}

/** Whether either side had pages past PDF_COMPARE_MAX_PAGES, which the summary says were not compared. */
export const compareCut = (left: CompareSide, right: CompareSide): boolean =>
  left.pages.length > PDF_COMPARE_MAX_PAGES || right.pages.length > PDF_COMPARE_MAX_PAGES;

/** Words quoted in the list, cut at PDF_COMPARE_QUOTE_MAX_CHARS characters with "…". */
export function quoted(words: string): string {
  const characters = Array.from(words);
  const shown =
    characters.length > PDF_COMPARE_QUOTE_MAX_CHARS
      ? `${characters.slice(0, PDF_COMPARE_QUOTE_MAX_CHARS).join('')}…`
      : words;
  return `‘${shown}’`;
}

/** A difference as the list names it: "Page 4: ‘thirty days’ replaced by ‘sixty days’". */
export function differenceName(difference: CompareDifference): string {
  switch (difference.kind) {
    case 'replaced':
      return `Page ${difference.right + 1}: ${quoted(difference.leftWords)} replaced by ${quoted(difference.rightWords)}`;
    case 'inserted':
      return `Page ${difference.right + 1}: ${quoted(difference.rightWords)} inserted`;
    case 'deleted':
      return `Page ${difference.right + 1}: ${quoted(difference.leftWords)} deleted`;
    case 'throughout':
      return `Page ${difference.right + 1}: changed throughout`;
    case 'added':
      return `Page ${difference.right + 1} added`;
    case 'removed':
      return `Page ${difference.left + 1} removed`;
    case 'moved':
      return `Page ${difference.left + 1} moved to page ${difference.right + 1}`;
  }
}

// The summary's kinds in order, each counted with its own words.
const SUMMARY: readonly (readonly [CompareDifferenceKind, (n: number) => string])[] = [
  ['replaced', (n) => `${n} replaced`],
  ['inserted', (n) => `${n} inserted`],
  ['deleted', (n) => `${n} deleted`],
  ['throughout', (n) => `${n} ${n === 1 ? 'page' : 'pages'} changed throughout`],
  ['added', (n) => `${n} ${n === 1 ? 'page' : 'pages'} added`],
  ['removed', (n) => `${n} ${n === 1 ? 'page' : 'pages'} removed`],
  ['moved', (n) => `${n} ${n === 1 ? 'page' : 'pages'} moved`],
];

/** The summary: each kind found counted, "3 replaced · 2 inserted · 1 page added"; none found, said so. */
export function compareSummary(differences: readonly CompareDifference[]): string {
  const counts = compareCounts(differences);
  const parts = SUMMARY.flatMap(([kind, words]) => (counts[kind] > 0 ? [words(counts[kind])] : []));
  return parts.length > 0 ? parts.join(' · ') : PDF_COMPARE_COPY.none;
}
