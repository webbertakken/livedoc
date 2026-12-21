// A PDF split into new PDF documents (docs/specs/035-pdf-documents/organising-pages.md "Splitting"): every page, in
// the live order, by number of pages, by top-level bookmarks, or after pages typed; each part made as an extract is
// (pdf-pages-documents.ts), named "<name> part n" or for its bookmark. This PDF stays as it is.
import { PDF_SPLIT_MAX_PARTS, type OutlineItem, type PageName } from '@livedoc/pdf-documents';
import { FILE_TAB_MAX_BYTES, truncateName } from '@livedoc/document';
import { debugLog } from '@/lib/debug-log';
import { track } from '@/lib/telemetry';
import { UNTITLED_PDF } from './open-pdf-file';
import { parsePageRange, pageRangeProblem } from './pdf-page-range';
import {
  makePdfDocuments,
  type PdfDocumentsMade,
  type PdfPagesDeps,
  type PdfPagesPart,
} from './pdf-pages-documents';

/** How a split parts the pages. */
export type PdfSplitBy = 'pages' | 'bookmarks' | 'size' | 'after';

/** A MB as LiveDoc counts a file's size ("larger than 100 MB"): a million bytes. */
const BYTES_A_MB = 1_000_000;

/** (default) Most MB a document, as Split pages opens. Safe range: `PDF_SPLIT_MIN_MB` to `PDF_SPLIT_MAX_MB`. */
export const PDF_SPLIT_MB_FIRST = 10;
/** (default) The least Most MB a document takes: a tenth of a MB, below which most pages stand alone. */
export const PDF_SPLIT_MIN_MB = 0.1;
/** The most it takes: what LiveDoc holds for one file, in MB (`FILE_TAB_MAX_BYTES`). */
export const PDF_SPLIT_MAX_MB = FILE_TAB_MAX_BYTES / BYTES_A_MB;

/** (default) Pages a document, as Split pages opens. Safe range: 1 to `PDF_SPLIT_MAX_PARTS`. */
export const PDF_SPLIT_PAGES_FIRST = 2;

/** What Split pages says `(default)` (organising-pages.md "Splitting", "Errors"). */
export const PdfPageSplitsCopy = {
  title: 'Split pages',
  splitBy: 'Split by',
  by: {
    pages: 'Number of pages',
    bookmarks: 'Top-level bookmarks',
    size: 'File size',
    after: 'After pages',
  },
  pagesField: 'Pages a document',
  sizeField: 'Most MB a document',
  sizeMakes: 'How many it makes is known once they are made.',
  notASize: `Most MB a document is a number from ${PDF_SPLIT_MIN_MB} to ${PDF_SPLIT_MAX_MB}.`,
  afterField: 'Split after pages',
  noBookmarks: 'This PDF has no bookmarks.',
  makes: (count: number) =>
    count === 1 ? 'Makes 1 PDF document.' : `Makes ${count} PDF documents.`,
  unchanged: 'This PDF stays as it is.',
  action: 'Split',
  busy: 'Splitting…',
  one: 'This makes one PDF document. Choose fewer pages a document, or more places to split.',
  notANumber: 'Pages a document is a whole number, 1 or more.',
  tooMany: `Split makes at most ${PDF_SPLIT_MAX_PARTS} PDF documents at once. Choose more pages a document.`,
} as const;

/** A top-level bookmark leading to a page here: the page's index in the live order, and its title. */
export type PdfSplitBookmark = { readonly page: number; readonly title: string };

/**
 * The top-level bookmarks that lead to a page here, in page order, one a page (the first of those leading to it).
 */
export function pdfSplitBookmarks(
  items: readonly OutlineItem[],
  pages: readonly { readonly name: PageName }[],
): PdfSplitBookmark[] {
  const at = new Map(pages.map(({ name }, index) => [name, index]));
  const marks = items.flatMap((item) => {
    const page =
      item.depth === 0 && item.target?.kind === 'place' ? at.get(item.target.page) : undefined;
    return page === undefined ? [] : [{ page, title: item.title.trim() }];
  });
  const firsts = new Map<number, PdfSplitBookmark>();
  for (const mark of marks) if (!firsts.has(mark.page)) firsts.set(mark.page, mark);
  return [...firsts.values()].sort((a, b) => a.page - b.page);
}

/** What a split asks: how, and what its field holds. */
export type PdfSplitAsk = { readonly by: PdfSplitBy; readonly typed: string };

/** Most MB a document as typed, in bytes; null where it is no number in bounds. */
export function pdfSplitMostBytes(typed: string): number | null {
  const mb = /^\s*\d+(?:[.,]\d)?\s*$/.test(typed)
    ? Number(typed.trim().replace(',', '.'))
    : Number.NaN;
  return mb >= PDF_SPLIT_MIN_MB && mb <= PDF_SPLIT_MAX_MB ? Math.round(mb * BYTES_A_MB) : null;
}

/**
 * The parts a split makes, each its pages' indexes, or what refuses the field; for `count` pages. By file size the
 * parts are known only once the bake is weighed: null.
 */
export function pdfSplitParts(
  { by, typed }: PdfSplitAsk,
  count: number,
  bookmarks: readonly PdfSplitBookmark[],
): { ok: true; parts: number[][] | null } | { ok: false; problem: string; reason: string } {
  if (by === 'size')
    return pdfSplitMostBytes(typed) === null
      ? { ok: false, problem: PdfPageSplitsCopy.notASize, reason: 'not-a-size' }
      : { ok: true, parts: null };
  const ends = splitEnds({ by, typed }, count, bookmarks);
  if (!Array.isArray(ends)) return ends;
  const parts: number[][] = [];
  let from = 0;
  for (const end of [...new Set([...ends, count - 1])].sort((a, b) => a - b)) {
    if (end < from || end >= count) continue;
    parts.push(Array.from({ length: end - from + 1 }, (_, at) => from + at));
    from = end + 1;
  }
  return { ok: true, parts };
}

// The last page of each part but the last, by index.
function splitEnds(
  { by, typed }: PdfSplitAsk,
  count: number,
  bookmarks: readonly PdfSplitBookmark[],
): number[] | { ok: false; problem: string; reason: string } {
  if (by === 'bookmarks') return bookmarks.slice(1).map(({ page }) => page - 1);
  if (by === 'after') {
    const named = parsePageRange(typed, count);
    return named ?? { ok: false, problem: pageRangeProblem(count), reason: 'not-a-range' };
  }
  const every = /^\s*\d+\s*$/.test(typed) ? Number(typed) : Number.NaN;
  if (!Number.isInteger(every) || every < 1)
    return { ok: false, problem: PdfPageSplitsCopy.notANumber, reason: 'not-a-number' };
  // Past the most parts, a few more than the most stand for "too many" without counting them all.
  const most = Math.min(Math.ceil(count / every), PDF_SPLIT_MAX_PARTS + 1);
  return Array.from({ length: most }, (_, at) => (at + 1) * every - 1);
}

/**
 * The parts of `count` pages that keep each document within `most` bytes, in order, each the most pages from where
 * the last ended whose kept file fits, found by halving; a page larger alone is a document alone. Each comes with its
 * kept bytes. Stops past the most parts, which the maker refuses; null where pages could not be kept.
 */
export async function pdfSplitBySize(
  count: number,
  most: number,
  keep: (indexes: readonly number[]) => Promise<Uint8Array<ArrayBuffer> | null>,
): Promise<{ indexes: number[]; bytes: Uint8Array<ArrayBuffer> }[] | null> {
  const run = (from: number, to: number) =>
    Array.from({ length: to - from + 1 }, (_, at) => from + at);
  const parts: { indexes: number[]; bytes: Uint8Array<ArrayBuffer> }[] = [];
  for (let from = 0; from < count && parts.length <= PDF_SPLIT_MAX_PARTS;) {
    let fits = await keep(run(from, from));
    if (!fits) return null;
    let low = from;
    let high = count - 1;
    while (low < high) {
      const mid = Math.ceil((low + high) / 2);
      const kept = await keep(run(from, mid));
      if (!kept) return null;
      if (kept.byteLength <= most) {
        low = mid;
        fits = kept;
      } else high = mid - 1;
    }
    parts.push({ indexes: run(from, low), bytes: fits });
    from = low + 1;
  }
  return parts;
}

/** Each part named: "<name> part n", or by bookmarks the title of the bookmark it starts at, where it has one. */
export function pdfSplitNamed(
  parts: readonly number[][],
  documentName: string,
  by: PdfSplitBy,
  bookmarks: readonly PdfSplitBookmark[],
): PdfPagesPart[] {
  const base = documentName.trim() || UNTITLED_PDF;
  return parts.map((indexes, at) => {
    const title = by === 'bookmarks' ? bookmarks[at]?.title : undefined;
    return { indexes, name: truncateName(title || `${base} part ${at + 1}`) };
  });
}

/** Splits the PDF named `documentName` as asked; a field that takes no value, or one part, is refused. */
export async function splitPdfPages(
  request: {
    readonly ask: PdfSplitAsk;
    readonly count: number;
    readonly bookmarks: readonly PdfSplitBookmark[];
    readonly documentName: string;
  },
  deps: PdfPagesDeps,
): Promise<PdfDocumentsMade | { ok: false; reason: 'field'; problem: string; made: [] }> {
  const started = Date.now();
  const { ask, count, bookmarks } = request;
  const parted = pdfSplitParts(ask, count, bookmarks);
  const refused = (reason: string, problem: string) => {
    debugLog(`[pdf] split-refused reason=${reason} made=0`);
    return { ok: false as const, reason: 'field' as const, problem, made: [] as [] };
  };
  if (!parted.ok) return refused(parted.reason, parted.problem);
  if (parted.parts && parted.parts.length < 2) return refused('one', PdfPageSplitsCopy.one);
  const named = (parts: readonly number[][]) =>
    pdfSplitNamed(parts, request.documentName, ask.by, bookmarks);
  const most = pdfSplitMostBytes(ask.typed)!;
  const parts =
    parted.parts !== null
      ? named(parted.parts)
      : async (baked: Uint8Array) => {
          const weighed = await pdfSplitBySize(count, most, (indexes) =>
            deps.keepPages(baked, indexes),
          );
          // One document is no split: none is made, and it is refused below.
          if (!weighed || weighed.length < 2) return weighed && [];
          return named(weighed.map(({ indexes }) => indexes)).map((part, at) => ({
            ...part,
            bytes: weighed[at]!.bytes,
          }));
        };
  const made = await makePdfDocuments(parts, deps, {
    what: 'split',
    tooMany: PdfPageSplitsCopy.tooMany,
  });
  if (!made.ok) return made;
  if (made.made.length === 0) return refused('one', PdfPageSplitsCopy.one);
  debugLog(
    `[pdf] split by=${ask.by} parts=${made.made.length} made=${made.made.length} ms=${Date.now() - started}`,
  );
  track('Pdf', 'Created', 'Split');
  return made;
}
