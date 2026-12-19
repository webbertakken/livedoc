// Pages extracted as new PDF documents (docs/specs/035-pdf-documents/organising-pages.md "Deleting, extracting and
// replacing"): as one document or one a page, each named for this one and its pages, made as pdf-pages-documents.ts
// makes them.
import { PDF_SPLIT_MAX_PARTS } from '@livedoc/pdf-documents';
import { truncateName } from '@livedoc/document';
import { debugLog } from '@/lib/debug-log';
import { track } from '@/lib/telemetry';
import { UNTITLED_PDF } from './open-pdf-file';
import { makePdfDocuments, type PdfDocumentsMade, type PdfPagesDeps } from './pdf-pages-documents';

/** How the pages leave: as one PDF document, or one a page. */
export type PdfExtractAs = 'one' | 'each';

/** What Extract pages says `(default)` (organising-pages.md "Deleting, extracting and replacing", "Errors"). */
export const PdfPageExtractsCopy = {
  title: (count: number, first: number) =>
    count === 1 ? `Extract page ${first + 1}` : `Extract ${count} pages`,
  extractAs: 'Extract as',
  one: 'One PDF document',
  each: 'One PDF document a page',
  deleteAfter: 'Delete pages after extracting',
  lastPage: 'A PDF needs at least one page.',
  action: 'Extract',
  busy: 'Extracting…',
  tooMany: `Extract makes at most ${PDF_SPLIT_MAX_PARTS} PDF documents at once.`,
} as const;

/** The pages at `indexes` as they are numbered, in runs: "2-4, 7". */
export function pdfPageRuns(indexes: readonly number[]): string {
  const runs: [number, number][] = [];
  for (const index of [...new Set(indexes)].sort((a, b) => a - b)) {
    const last = runs.at(-1);
    if (last && index === last[1] + 1) last[1] = index;
    else runs.push([index, index]);
  }
  return runs
    .map(([from, to]) => (from === to ? `${from + 1}` : `${from + 1}-${to + 1}`))
    .join(', ');
}

/** An extracted document's name: this one's and its pages', "Contract, pages 2-4, 7", within a name's length. */
export function pdfExtractName(documentName: string, indexes: readonly number[]): string {
  const pages = `${indexes.length === 1 ? 'page' : 'pages'} ${pdfPageRuns(indexes)}`;
  return truncateName(`${documentName.trim() || UNTITLED_PDF}, ${pages}`);
}

/** The documents an extract makes, each by its pages' indexes, in the live order. */
export function pdfExtractParts(indexes: readonly number[], as: PdfExtractAs): number[][] {
  const sorted = [...new Set(indexes)].sort((a, b) => a - b);
  if (sorted.length === 0) return [];
  return as === 'one' ? [sorted] : sorted.map((index) => [index]);
}

/** Extracts the pages at `indexes` (in the live order) of the PDF named `documentName`, as asked. */
export async function extractPdfPages(
  request: {
    readonly indexes: readonly number[];
    readonly as: PdfExtractAs;
    readonly documentName: string;
    /** Whether the pages are deleted here afterwards: told in the fingerprint. */
    readonly deleting: boolean;
  },
  deps: PdfPagesDeps,
): Promise<PdfDocumentsMade> {
  const started = Date.now();
  const parts = pdfExtractParts(request.indexes, request.as).map((indexes) => ({
    indexes,
    name: pdfExtractName(request.documentName, indexes),
  }));
  const made = await makePdfDocuments(parts, deps, {
    what: 'extract',
    tooMany: PdfPageExtractsCopy.tooMany,
  });
  if (!made.ok || parts.length === 0) return made;
  debugLog(
    `[pdf] extract pages=${parts.flatMap(({ indexes }) => indexes).length} made=${made.made.length} deleted=${request.deleting} ms=${Date.now() - started}`,
  );
  track('Pdf', 'Created', 'Extract');
  return made;
}
