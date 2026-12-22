// Files combined into a new PDF document (docs/specs/035-pdf-documents/organising-pages.md "Combining files"): the
// list Combine files keeps, this PDF first, each file a row with its pages and its range; the files that may join it,
// and why the others may not; and the combine itself: this PDF baked with every live change, each file's pages
// chosen, bookmarked by file, stored beside this one as a new PDF document. Every file stays as it is.
import {
  PDF_COMBINE_MAX_BYTES,
  PDF_COMBINE_MAX_FILES,
  PDF_MAX_PAGES,
  type CombineSource,
  type PdfFileFacts,
  type PdfsCombined,
  UNTITLED_PDF,
} from '@livedoc/pdf-documents';
import { FILE_TAB_MAX_BYTES, truncateName } from '@livedoc/document';
import { debugLog } from '@/lib/debug-log';
import { track } from '@/lib/telemetry';
import { bakeProblemOf, type PdfDownload } from './download-pdf';
import { PDF_ARRIVAL_COPY, type PdfArrivalRefusal } from './open-pdf-file';
import { pageRangeProblem, parsePageRange } from './pdf-page-range';
import { PdfPagesDocumentsCopy, type PdfPagesDeps } from './pdf-pages-documents';

/** A MB as LiveDoc counts a file's size: a million bytes. */
const BYTES_A_MB = 1_000_000;

/** What Combine files says `(default)` (organising-pages.md "Combining files", "Errors"). */
export const PdfCombineFilesCopy = {
  title: 'Combine files',
  addFiles: 'Add PDF files…',
  addDocument: 'Add a LiveDoc document…',
  documentTitle: 'Add a LiveDoc document',
  reading: 'Reading…',
  back: 'Back',
  documentTabs: (name: string) => `Tabs in ${name}`,
  loadingTabs: 'Reading its tabs…',
  nothingToCombine: 'Nothing in this document can be combined.',
  textDocument:
    'A text document joins as a PDF copy. Open it, choose File > Keep a PDF copy in LiveDoc, then add the copy here.',
  documentUnread: "This document couldn't be read.",
  tryAgain: 'Try again',
  unwritten: (name: string) => `${name} couldn't be written as a PDF.`,
  pages: (count: number) => (count === 1 ? '1 page' : `${count} pages`),
  rangeField: 'Pages',
  rangeAll: 'All',
  moveUp: (name: string) => `Move ${name} up`,
  moveDown: (name: string) => `Move ${name} down`,
  remove: (name: string) => `Remove ${name}`,
  makes: (pages: number) => `Makes a PDF document of ${pages === 1 ? '1 page' : `${pages} pages`}.`,
  unchanged: 'These files stay as they are.',
  fewer: 'Add another file to combine.',
  action: 'Combine',
  busy: 'Combining…',
  locked: 'Protected. Enter its password to combine it.',
  limited:
    'This PDF asks not to have its pages organised. Enter its permissions password to combine it.',
  password: 'Password',
  unlock: 'Unlock',
  wrongOpen: (name: string) => `That password didn't open ${name}.`,
  wrongPermissions: (name: string) => `That password didn't lift ${name}'s limits.`,
  notAPdf: (file: string) => `${file} is not a PDF.`,
  tooLarge: (file: string) =>
    `${file} is larger than ${FILE_TAB_MAX_BYTES / BYTES_A_MB} MB, the most LiveDoc holds for one file.`,
  unreadable: (file: string) => `${file} couldn't be read.`,
  tooMany: `Combine takes at most ${PDF_COMBINE_MAX_FILES} files.`,
  tooMuch: `Combine takes at most ${PDF_COMBINE_MAX_BYTES / BYTES_A_MB} MB of files at once.`,
  tooManyPages: `A PDF holds at most ${PDF_MAX_PAGES.toLocaleString('en-GB')} pages.`,
  tooLargeMade: (bytes: number) =>
    `These pages would make a file of ${Math.ceil(bytes / BYTES_A_MB)} MB, more than LiveDoc holds for one file.`,
  notCombined: (name: string) => `${name} couldn't be combined. Remove it, or try again.`,
  added: (count: number) => (count === 1 ? '1 file added.' : `${count} files added.`),
  moved: (name: string, by: -1 | 1) => `${name} moved ${by < 0 ? 'up' : 'down'}.`,
  removed: (name: string) => `${name} removed.`,
} as const;

/** What a protected row asks before it can be combined, and whether the last password given was refused. */
export type CombineLock = { readonly asks: 'open' | 'permissions'; readonly wrong: boolean };

/** One file of the list: this PDF (`own`, baked as it is combined) or a file from the computer, held in memory. */
export type CombineRow = {
  readonly id: string;
  /** Its name, as the row and its bookmark show it. */
  readonly name: string;
  readonly own: boolean;
  /** A file's bytes; null for this PDF. */
  readonly bytes: Uint8Array<ArrayBuffer> | null;
  /** Its bytes counted against `PDF_COMBINE_MAX_BYTES`. */
  readonly size: number;
  /** Its pages; null while it waits for a password. */
  readonly pages: number | null;
  /** Its range as typed, '' for every page. */
  readonly range: string;
  readonly password: string | null;
  readonly lock: CombineLock | null;
};

/** A file chosen or dropped, as the list weighs it before reading it. */
export type CombineFileOffered = Pick<File, 'name' | 'size'>;

/**
 * Which of the files offered may join `rows`, in order, and what is said of the others: past the most files, past
 * the most bytes together, or larger than LiveDoc holds for one file. Each file left out is logged.
 */
export function combineFilesAdmitted(
  rows: readonly CombineRow[],
  offered: readonly CombineFileOffered[],
): { readonly admitted: readonly number[]; readonly refusals: readonly string[] } {
  let count = rows.length;
  let bytes = rows.reduce((sum, row) => sum + row.size, 0);
  const admitted: number[] = [];
  const refusals = new Set<string>();
  const refuse = (reason: string, said: string) => {
    debugLog(`[pdf] combine-file-refused reason=${reason}`);
    refusals.add(said);
  };
  offered.forEach((file, at) => {
    if (file.size > FILE_TAB_MAX_BYTES)
      return refuse('file-too-large', PdfCombineFilesCopy.tooLarge(file.name));
    if (count >= PDF_COMBINE_MAX_FILES) return refuse('too-many', PdfCombineFilesCopy.tooMany);
    if (bytes + file.size > PDF_COMBINE_MAX_BYTES)
      return refuse('too-much', PdfCombineFilesCopy.tooMuch);
    count += 1;
    bytes += file.size;
    admitted.push(at);
  });
  return { admitted, refusals: [...refusals] };
}

/** A file's row once read: its pages, or the password it asks; null where it cannot join, said by `refused`. */
export function combineRowOf(
  id: string,
  file: { readonly name: string; readonly bytes: Uint8Array<ArrayBuffer> },
  facts: PdfFileFacts,
  name: string,
): CombineRow | { readonly refused: string } {
  if (facts.kind === 'unreadable') {
    debugLog('[pdf] combine-file-refused reason=unreadable');
    return { refused: PdfCombineFilesCopy.unreadable(file.name) };
  }
  return {
    id,
    name,
    own: false,
    bytes: file.bytes,
    size: file.bytes.byteLength,
    pages: facts.kind === 'read' ? facts.pages : null,
    range: '',
    password: null,
    lock: facts.kind === 'locked' ? { asks: facts.asks, wrong: false } : null,
  };
}

/** The row once a password is tried: read with it, or still asking, wrong where it asks what it asked before. */
export function combineRowUnlocked(
  row: CombineRow,
  password: string,
  facts: PdfFileFacts,
): CombineRow {
  if (facts.kind === 'read') return { ...row, pages: facts.pages, password, lock: null };
  const asks = facts.kind === 'locked' ? facts.asks : (row.lock?.asks ?? 'open');
  const wrong = row.lock?.asks === asks;
  if (wrong) debugLog('[pdf] combine-file-refused reason=wrong-password');
  return { ...row, lock: { asks, wrong } };
}

/** The rows with the row `id` moved one place up (-1) or down (1); as they were where it cannot move. */
export function combineMoved(rows: readonly CombineRow[], id: string, by: -1 | 1): CombineRow[] {
  const at = rows.findIndex((row) => row.id === id);
  const to = at + by;
  if (at < 0 || to < 0 || to >= rows.length) return [...rows];
  const moved = [...rows];
  [moved[at], moved[to]] = [moved[to]!, moved[at]!];
  return moved;
}

/** A row's pages chosen, by index: its range's, each once in their own order, or every page where it is empty. */
export function combineRowPages(row: CombineRow): number[] | null {
  if (row.pages === null) return null;
  if (row.range.trim() === '') return Array.from({ length: row.pages }, (_, at) => at);
  return parsePageRange(row.range, row.pages);
}

/** Where a combine stands: ready, with its pages; or waiting, and why. */
export type CombinePlan =
  | { readonly ok: true; readonly pages: number; readonly chosen: readonly (readonly number[])[] }
  | {
      readonly ok: false;
      readonly reason: 'fewer' | 'locked' | 'range' | 'too-many-pages';
      /** What is said, under the list or under a row's range; '' where the dialog says it otherwise. */
      readonly problem: string;
      /** The row whose range takes no value. */
      readonly row?: string;
    };

/** Whether the list may be combined as it stands, and what it makes. */
export function combinePlan(rows: readonly CombineRow[]): CombinePlan {
  if (rows.length < 2) return { ok: false, reason: 'fewer', problem: PdfCombineFilesCopy.fewer };
  if (rows.some((row) => row.pages === null)) return { ok: false, reason: 'locked', problem: '' };
  const chosen: number[][] = [];
  for (const row of rows) {
    const pages = combineRowPages(row);
    if (!pages)
      return { ok: false, reason: 'range', problem: pageRangeProblem(row.pages!), row: row.id };
    chosen.push(pages);
  }
  const pages = chosen.reduce((sum, list) => sum + list.length, 0);
  if (pages > PDF_MAX_PAGES)
    return { ok: false, reason: 'too-many-pages', problem: PdfCombineFilesCopy.tooManyPages };
  return { ok: true, pages, chosen };
}

/** The combined document's name: the first file's, "Contract combined", within a name's length. */
export function pdfCombinedName(first: string): string {
  return truncateName(`${first.trim() || UNTITLED_PDF} combined`);
}

export type PdfCombineDeps = {
  /** The bake of this PDF, every live change in it. */
  readonly bake: () => Promise<PdfDownload>;
  readonly combine: (sources: readonly CombineSource[], name: string) => Promise<PdfsCombined>;
  /** Stores the bytes as a new PDF document of that name, beside this one. */
  readonly store: PdfPagesDeps['store'];
};

/** Why a combine stopped: its plan, the bake, a file the engine could not combine, the size, or the store. */
export type CombineRefusal =
  Extract<CombinePlan, { ok: false }>['reason'] | 'bake' | 'file' | 'too-large' | PdfArrivalRefusal;

export type PdfCombineMade =
  | { readonly ok: true; readonly documentId: string; readonly name: string }
  | {
      readonly ok: false;
      readonly reason: CombineRefusal;
      readonly problem: string;
    };

/** Combines the rows into a new PDF document beside this one; refused before anything is made where the plan is. */
export async function combinePdfFiles(
  rows: readonly CombineRow[],
  deps: PdfCombineDeps,
): Promise<PdfCombineMade> {
  const started = Date.now();
  const refused = (reason: CombineRefusal, problem: string): PdfCombineMade => {
    debugLog(`[pdf] combine-refused reason=${reason}`);
    return { ok: false, reason, problem };
  };
  const plan = combinePlan(rows);
  if (!plan.ok) return refused(plan.reason, plan.problem);
  let own: Uint8Array | null = null;
  if (rows.some((row) => row.own)) {
    const baked = await deps.bake();
    if (!baked.ok) return refused('bake', bakeProblemOf(baked));
    own = baked.bytes;
  }
  const name = pdfCombinedName(rows[0]!.name);
  const combined = await deps.combine(
    rows.map((row, at) => ({
      bytes: row.own ? own! : row.bytes!,
      pages: plan.chosen[at]!,
      title: row.name,
      password: row.password,
      own: row.own,
    })),
    name,
  );
  if (!combined.ok) {
    const row = combined.file === null ? undefined : rows[combined.file];
    return refused(
      'file',
      row ? PdfCombineFilesCopy.notCombined(row.name) : PdfPagesDocumentsCopy.failed,
    );
  }
  if (combined.bytes.byteLength > FILE_TAB_MAX_BYTES)
    return refused('too-large', PdfCombineFilesCopy.tooLargeMade(combined.bytes.byteLength));
  const stored = await deps.store(name, combined.bytes);
  if (!stored.ok) return refused(stored.refusal, PDF_ARRIVAL_COPY[stored.refusal]);
  debugLog(
    `[pdf] combine files=${rows.length} pages=${combined.pages} bytes=${combined.bytes.byteLength} ms=${Date.now() - started}`,
  );
  track('Pdf', 'Created', 'Combine');
  return { ok: true, documentId: stored.documentId, name };
}
