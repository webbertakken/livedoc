// Tools > Compare's reading and naming (docs/specs/035-pdf-documents/document-tools.md "Comparing", "Choosing what to
// compare", "The compare view"): each side opened in an engine of its own, its password asked where it asks one, its
// pages' texts read up to PDF_COMPARE_MAX_PAGES, and the comparison made in the right side's worker. Then what the
// view says: the bar's line, the summary, and each difference's name in the list.
import {
  compareCounts,
  PDF_COMPARE_MAX_PAGES,
  PDF_COMPARE_QUOTE_MAX_CHARS,
  comparedText,
  compareMarks,
  comparePictures,
  type ComparedPages,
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
  options: 'Options',
  ignoreMarks: 'Ignore marks',
  ignoreHeaders: 'Ignore headers and footers',
  textOnly: 'Compare text only',
  textOnlySummary: (summary: string) => `Text only · ${summary}`,
  noPage: 'No page',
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
  | 'open'
  | 'unlock'
  | 'pageText'
  | 'compareTexts'
  | 'compareWholeTexts'
  | 'comparedObjects'
  | 'drawPage'
  | 'drawTile'
  | 'close'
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

/** What the dialog's Options ask (document-tools.md "Options"). */
export type CompareOptions = {
  readonly ignoreMarks: boolean;
  readonly ignoreHeaders: boolean;
  readonly textOnly: boolean;
};

export const COMPARE_OPTIONS_NONE: CompareOptions = {
  ignoreMarks: false,
  ignoreHeaders: false,
  textOnly: false,
};

/** Where this browser remembers the Options for the next compare. */
export const PDF_COMPARE_OPTIONS_KEY = 'livedoc:v2:pdf-compare-options';

/** The Options remembered, each unticked unless it was ticked; what cannot be read is none ticked. */
export function compareOptionsOf(stored: string | null): CompareOptions {
  try {
    const read: unknown = JSON.parse(stored ?? '{}');
    if (typeof read !== 'object' || read === null) return COMPARE_OPTIONS_NONE;
    const ticked = (name: string) => (read as Record<string, unknown>)[name] === true;
    return {
      ignoreMarks: ticked('ignoreMarks'),
      ignoreHeaders: ticked('ignoreHeaders'),
      textOnly: ticked('textOnly'),
    };
  } catch {
    return COMPARE_OPTIONS_NONE;
  }
}

/** The height of a page's own space, in points: its shown height, or its width where the file turns it a quarter. */
const spaceHeight = ({ width, height, rotation }: PageInfo): number =>
  rotation === 90 || rotation === 270 ? width : height;

/** The comparison of two sides read, made in the right side's worker, as text only where asked; null where it stopped. */
export async function compareSides(
  left: CompareSide,
  right: CompareSide,
  options: CompareOptions = COMPARE_OPTIONS_NONE,
): Promise<PdfComparison | null> {
  const textsOf = (side: CompareSide) =>
    side.texts.map((text, index) =>
      text ? comparedText(text, spaceHeight(side.pages[index]!), options.ignoreHeaders) : '',
    );
  const [before, after] = [textsOf(left), textsOf(right)];
  const compared = options.textOnly
    ? await right.engine.compareWholeTexts(before, after)
    : await right.engine.compareTexts(before, after);
  if (!compared) debugLog('[pdf] compare-failed side=right reason=stopped');
  return compared;
}

/**
 * The differences with each matched pair's pictures and marks among them, each after its pair's words: read of both
 * sides' engines, marks left out where asked. A page whose objects cannot be read adds none.
 */
export async function withObjects(
  left: CompareSide,
  right: CompareSide,
  compared: Extract<PdfComparison, { ok: true }>,
  options: CompareOptions = COMPARE_OPTIONS_NONE,
): Promise<readonly CompareDifference[]> {
  const byRow = await Promise.all(
    compared.rows.map(async (row): Promise<readonly CompareDifference[]> => {
      if (row.kind === 'added' || row.kind === 'removed') return [];
      const [before, after] = await Promise.all([
        left.engine.comparedObjects(row.left),
        right.engine.comparedObjects(row.right),
      ]).catch((error: unknown) => {
        debugLog(
          `[pdf] compare-failed side=both reason=objects page=${row.right + 1}`,
          String(error),
        );
        return [null, null];
      });
      if (!before || !after) return [];
      const pages = { left: row.left, right: row.right };
      return [
        ...comparePictures(before.pictures, after.pictures, pages),
        ...(options.ignoreMarks ? [] : compareMarks(before.marks, after.marks, pages)),
      ];
    }),
  );
  const ofRow = (row: ComparedPages) => (difference: CompareDifference) =>
    row.kind === 'removed'
      ? difference.kind === 'removed' && difference.left === row.left
      : 'right' in difference && difference.right === row.right;
  return compared.rows.flatMap((row, at) => [
    ...compared.differences.filter(ofRow(row)),
    ...byRow[at]!,
  ]);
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
    case 'picture-changed':
      return `Page ${difference.right + 1}: picture changed`;
    case 'picture-added':
      return `Page ${difference.right + 1}: picture added`;
    case 'picture-removed':
      return `Page ${difference.right + 1}: picture removed`;
    case 'mark-added':
      return `Page ${difference.right + 1}: ${difference.mark} added`;
    case 'mark-removed':
      return `Page ${difference.right + 1}: ${difference.mark} removed`;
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
  ['picture-changed', (n) => `${n} ${n === 1 ? 'picture' : 'pictures'} changed`],
  ['picture-added', (n) => `${n} ${n === 1 ? 'picture' : 'pictures'} added`],
  ['picture-removed', (n) => `${n} ${n === 1 ? 'picture' : 'pictures'} removed`],
  ['mark-added', (n) => `${n} ${n === 1 ? 'mark' : 'marks'} added`],
  ['mark-removed', (n) => `${n} ${n === 1 ? 'mark' : 'marks'} removed`],
];

/** The summary: each kind found counted, "3 replaced · 2 inserted · 1 page added"; none found, said so. */
export function compareSummary(differences: readonly CompareDifference[]): string {
  const counts = compareCounts(differences);
  const parts = SUMMARY.flatMap(([kind, words]) => (counts[kind] > 0 ? [words(counts[kind])] : []));
  return parts.length > 0 ? parts.join(' · ') : PDF_COMPARE_COPY.none;
}
