// Pages extracted as new PDF documents (docs/specs/035-pdf-documents/organising-pages.md "Deleting, extracting and
// replacing"): the PDF baked once, every live change in it, then each part's pages kept of the bake, the other pages
// gone as a delete takes them, and stored as a PDF document of its own, named for this one and its pages. A bake
// refused makes nothing; a document refused stops the extract, those made staying.
import { PDF_SPLIT_MAX_PARTS } from '@livedoc/pdf-documents';
import { truncateName } from '@livedoc/document';
import { debugLog } from '@/lib/debug-log';
import { track } from '@/lib/telemetry';
import { bakeProblemOf, type PdfDownload } from './download-pdf';
import {
  openPdfFile,
  PDF_ARRIVAL_COPY,
  UNTITLED_PDF,
  type PdfArrivalRefusal,
} from './open-pdf-file';
import type { PdfHome } from './pdf-home';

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
  failed: "These pages couldn't be extracted. Try again.",
  made: (names: readonly string[]) =>
    names.length === 1
      ? `“${names[0]}” made, beside this one.`
      : `${names.length} PDF documents made, beside this one.`,
  stopped: (made: number, of: number) => `${made} of ${of} PDF documents were made.`,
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

/** A PDF document made of a part, or what refused it. */
export type PdfExtractStored =
  | { readonly ok: true; readonly documentId: string }
  | { readonly ok: false; readonly refusal: PdfArrivalRefusal };

export type PdfExtractDeps = {
  /** The bake of this PDF, every live change in it. */
  readonly bake: () => Promise<PdfDownload>;
  /** The pages at the indexes, of the bake, as a new PDF; null where they cannot be kept. */
  readonly keepPages: (
    bytes: Uint8Array,
    indexes: readonly number[],
  ) => Promise<Uint8Array<ArrayBuffer> | null>;
  /** Stores the bytes as a new PDF document of that name, beside this one. */
  readonly store: (name: string, bytes: Uint8Array<ArrayBuffer>) => Promise<PdfExtractStored>;
};

export type PdfExtractMade = { readonly documentId: string; readonly name: string };

export type PdfExtracted =
  | { readonly ok: true; readonly made: readonly PdfExtractMade[] }
  | {
      readonly ok: false;
      readonly reason: 'too-many' | 'bake' | 'cut' | PdfArrivalRefusal;
      /** What a person is told. */
      readonly problem: string;
      readonly made: readonly PdfExtractMade[];
    };

const stopped = (
  reason: Extract<PdfExtracted, { ok: false }>['reason'],
  problem: string,
  made: readonly PdfExtractMade[],
  of: number,
): PdfExtracted => {
  debugLog(`[pdf] extract-refused reason=${reason} made=${made.length}`);
  const said =
    made.length > 0 ? `${PdfPageExtractsCopy.stopped(made.length, of)} ${problem}` : problem;
  return { ok: false, reason, problem: said, made };
};

/** Extracts the pages at `indexes` (in the live order) of the PDF named `documentName`, as asked. */
export async function extractPdfPages(
  request: {
    readonly indexes: readonly number[];
    readonly as: PdfExtractAs;
    readonly documentName: string;
    /** Whether the pages are deleted here afterwards: told in the fingerprint. */
    readonly deleting: boolean;
  },
  deps: PdfExtractDeps,
): Promise<PdfExtracted> {
  const started = Date.now();
  const parts = pdfExtractParts(request.indexes, request.as);
  if (parts.length === 0) return { ok: true, made: [] };
  if (parts.length > PDF_SPLIT_MAX_PARTS)
    return stopped('too-many', PdfPageExtractsCopy.tooMany, [], parts.length);
  const baked = await deps.bake();
  if (!baked.ok) return stopped('bake', bakeProblemOf(baked), [], parts.length);
  const made: PdfExtractMade[] = [];
  for (const part of parts) {
    const bytes = await deps.keepPages(baked.bytes, part);
    if (!bytes) return stopped('cut', PdfPageExtractsCopy.failed, made, parts.length);
    const name = pdfExtractName(request.documentName, part);
    const stored = await deps.store(name, bytes);
    if (!stored.ok)
      return stopped(stored.refusal, PDF_ARRIVAL_COPY[stored.refusal], made, parts.length);
    made.push({ documentId: stored.documentId, name });
  }
  debugLog(
    `[pdf] extract pages=${parts.flat().length} made=${made.length} deleted=${request.deleting} ms=${Date.now() - started}`,
  );
  track('Pdf', 'Created', 'Extract');
  return { ok: true, made };
}

/**
 * Stores an extract as a new PDF document of `ownerId`'s, filed beside the document `beside` and kept where this
 * PDF is: in This Browser where it is.
 */
export const pdfExtractStore =
  (ownerId: string, home: PdfHome, beside: string): PdfExtractDeps['store'] =>
  async (name, bytes) => {
    const opened = await openPdfFile(
      ownerId,
      { name: `${name}.pdf`, size: bytes.byteLength, arrayBuffer: async () => bytes.buffer },
      { beside },
      home === 'this-browser' ? 'browser' : 'livedoc',
    );
    return opened.ok ? { ok: true, documentId: opened.documentId } : opened;
  };
