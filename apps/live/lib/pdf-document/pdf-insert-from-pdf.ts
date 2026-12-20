// Pages of a PDF file inserted into a PDF document (docs/specs/035-pdf-documents/organising-pages.md "Inserting"):
// the file chosen or dropped, read as Combine files reads a file, its password asked in its row; its pages chosen by a
// range as Print takes; and the file kept as a blob of the document, its protection lifted, before its pages are
// inserted, each an entry naming the blob and its place in it.
import { FILE_TAB_MAX_BYTES, blobKeyOf, truncateName, type BlobKey } from '@livedoc/document';
import { isPdfBytes, type PdfEngine, type PdfFileFacts } from '@livedoc/pdf-documents';
import { debugLog } from '@/lib/debug-log';
import type {
  CombineBakeWaiting,
  CombineDocumentDeps,
  CombineDocumentWritten,
} from './pdf-combine-documents';
import { PdfCombineFilesCopy, type CombineLock } from './pdf-combine-files';
import { pictureSendRefusal, type FieldPictureSend } from './pdf-field-picture';
import { pdfNameFromFile, UNTITLED_PDF } from './open-pdf-file';
import { pageRangeProblem, parsePageRange } from './pdf-page-range';
import type { BlankPagePlace } from './pdf-page-insert';

/** What Insert from a PDF says `(default)` (organising-pages.md "Inserting", "Errors"). */
export const PdfInsertFromPdfCopy = {
  title: 'Insert pages from a PDF',
  documentTitle: 'Insert pages from a LiveDoc document',
  chooseDocument: 'Choose another document…',
  nothingToInsert: 'Nothing in this document can be inserted.',
  unwritten: PdfCombineFilesCopy.unwritten,
  choose: 'Choose a PDF…',
  chooseAnother: 'Choose another PDF…',
  drop: 'Or drop a PDF here.',
  reading: 'Reading…',
  file: (name: string, pages: number) => `${name}, ${PdfCombineFilesCopy.pages(pages)}`,
  rangeField: 'Pages',
  rangeAll: 'All',
  where: 'Where',
  includeBookmarks: 'Include bookmarks',
  action: 'Insert',
  busy: 'Inserting…',
  locked: 'Protected. Enter its password to insert it.',
  limited:
    'This PDF asks not to have its pages organised. Enter its permissions password to insert it.',
  password: 'Password',
  unlock: 'Unlock',
  wrongOpen: PdfCombineFilesCopy.wrongOpen,
  wrongPermissions: PdfCombineFilesCopy.wrongPermissions,
  notAPdf: 'Choose a PDF file, or a LiveDoc document.',
  tooLarge: PdfCombineFilesCopy.tooLarge,
  unreadable: PdfCombineFilesCopy.unreadable,
  filesFull: 'Your files are full. Free some space, then try again.',
  notKept: "The PDF couldn't be kept. Try again.",
  inserted: (count: number, where: BlankPagePlace, page: number) => {
    const pages = count === 1 ? '1 page' : `${count} pages`;
    return {
      after: `${pages} inserted after page ${page + 1}.`,
      before: `${pages} inserted before page ${page + 1}.`,
      start: `${pages} inserted at the start.`,
      end: `${pages} inserted at the end.`,
    }[where];
  },
} as const;

/** The file chosen, as the dialog holds it: its pages once read, or the password it asks. */
export type InsertFile = {
  /** Its name, as the computer gave it. */
  readonly name: string;
  readonly bytes: Uint8Array<ArrayBuffer>;
  /** Its pages; null while it waits for a password. */
  readonly pages: number | null;
  readonly password: string | null;
  readonly lock: CombineLock | null;
  /** A LiveDoc document's: where it came from, and its bake waiting for its stored file's password. */
  readonly document?: { readonly waiting: CombineBakeWaiting | null };
};

/** Why a file chosen is not taken, logged as `insert-file-refused`. */
export type InsertFileRefusal =
  | 'not-a-pdf'
  | 'file-too-large'
  | 'unreadable'
  | 'unwritten'
  | 'wrong-password'
  | 'files-full'
  | 'failed';

const refused = (reason: InsertFileRefusal, said: string) => {
  debugLog(`[pdf] insert-file-refused reason=${reason}`);
  return { refused: said } as const;
};

/** Whether a file of `size` bytes may be read at all; what is said where not. */
export const insertFileTooLarge = (name: string, size: number): { refused: string } | null =>
  size > FILE_TAB_MAX_BYTES ? refused('file-too-large', PdfInsertFromPdfCopy.tooLarge(name)) : null;

/** What is said of a file whose bytes could not be read from the computer. */
export const insertFileUnread = (name: string): { readonly refused: string } =>
  refused('unreadable', PdfInsertFromPdfCopy.unreadable(name));

/**
 * A LiveDoc document's tab written as PDF, as the dialog holds it once read: its pages, or its stored file's password
 * where its bake waits for it; or what is said where it could not be read or written.
 */
export async function insertDocumentOf(
  name: string,
  written: CombineDocumentWritten,
  engine: Pick<PdfEngine, 'fileFacts'>,
): Promise<InsertFile | { readonly refused: string }> {
  if (!written.ok)
    return written.reason === 'unwritten'
      ? refused('unwritten', PdfInsertFromPdfCopy.unwritten(name))
      : refused('unreadable', PdfInsertFromPdfCopy.unreadable(name));
  const large = insertFileTooLarge(name, written.bytes.byteLength);
  if (large) return large;
  const read = await insertFileOf({ name, bytes: written.bytes }, engine);
  if ('refused' in read) return read;
  // A bake waiting for a password asks it of the stored file, which is what was read.
  return { ...read, document: { waiting: written.waiting } };
}

/** The file chosen once its bytes are read: its pages, or what it asks; or what is said where it is no PDF. */
export async function insertFileOf(
  file: { readonly name: string; readonly bytes: Uint8Array<ArrayBuffer> },
  engine: Pick<PdfEngine, 'fileFacts'>,
): Promise<InsertFile | { readonly refused: string }> {
  if (!isPdfBytes(file.bytes)) return refused('not-a-pdf', PdfInsertFromPdfCopy.notAPdf);
  const facts: PdfFileFacts = await engine.fileFacts(file.bytes, null);
  if (facts.kind === 'unreadable')
    return refused('unreadable', PdfInsertFromPdfCopy.unreadable(file.name));
  const base = { name: file.name, bytes: file.bytes, password: null };
  return facts.kind === 'read'
    ? { ...base, pages: facts.pages, lock: null }
    : { ...base, pages: null, lock: { asks: facts.asks, wrong: false } };
}

/**
 * The file read again with `password`: its pages, or the same question marked wrong. A LiveDoc document's bake that
 * waits for its stored file's password is baked with it, and the bake read in its place.
 */
export async function insertFileUnlocked(
  file: InsertFile,
  password: string,
  engine: Pick<PdfEngine, 'fileFacts'>,
  bake: CombineDocumentDeps['bake'] | null = null,
): Promise<InsertFile> {
  const waiting = file.document?.waiting;
  if (waiting && bake) {
    const baked = await bake(waiting, password);
    if (baked.ok) {
      const facts = await engine.fileFacts(baked.bytes, null);
      if (facts.kind === 'read')
        return {
          ...file,
          bytes: baked.bytes,
          pages: facts.pages,
          password: null,
          lock: null,
          document: { waiting: null },
        };
    }
    debugLog(
      `[pdf] insert-file-refused reason=${baked.ok || baked.reason === 'password' ? 'wrong-password' : 'unwritten'}`,
    );
    return { ...file, lock: { asks: 'open', wrong: true } };
  }
  const facts = await engine.fileFacts(file.bytes, password);
  if (facts.kind === 'read') return { ...file, pages: facts.pages, password, lock: null };
  debugLog('[pdf] insert-file-refused reason=wrong-password');
  return { ...file, lock: { asks: file.lock?.asks ?? 'open', wrong: true } };
}

/** The pages chosen by `range`, by index: every page where it is empty; or what is said where it is no range. */
export function insertFilePages(
  file: InsertFile,
  range: string,
):
  | { readonly ok: true; readonly pages: readonly number[] }
  | { readonly ok: false; readonly problem: string }
  | null {
  if (file.pages === null) return null;
  if (range.trim() === '')
    return { ok: true, pages: Array.from({ length: file.pages }, (_, at) => at) };
  const pages = parsePageRange(range, file.pages);
  return pages ? { ok: true, pages } : { ok: false, problem: pageRangeProblem(file.pages) };
}

/**
 * The file kept as a blob of the document, its protection lifted (organising-pages.md "Inserting"): its key and the
 * bytes kept; or what is said where it could not be. Logged as `insert-file` with its size and time.
 */
export async function keepInsertFile(
  file: InsertFile,
  engine: Pick<PdfEngine, 'plainFile'>,
  send: FieldPictureSend,
): Promise<
  | { readonly ok: true; readonly key: BlobKey; readonly bytes: Uint8Array<ArrayBuffer> }
  | { readonly ok: false; readonly said: string }
> {
  const started = Date.now();
  const plain = await engine.plainFile(file.bytes, file.password);
  if (!plain) {
    debugLog('[pdf] insert-file-refused reason=unreadable');
    return { ok: false, said: PdfInsertFromPdfCopy.unreadable(file.name) };
  }
  try {
    const key = await blobKeyOf(plain.bytes);
    await send(key, plain.bytes);
    debugLog(
      `[pdf] insert-file pages=${plain.pages} bytes=${plain.bytes.byteLength} ms=${Date.now() - started}`,
    );
    return { ok: true, key, bytes: plain.bytes };
  } catch (error) {
    const reason = pictureSendRefusal(error);
    if (reason === 'files_full') {
      debugLog('[pdf] insert-file-refused reason=files-full');
      return { ok: false, said: PdfInsertFromPdfCopy.filesFull };
    }
    if (reason === 'too_large') {
      debugLog('[pdf] insert-file-refused reason=file-too-large');
      return { ok: false, said: PdfInsertFromPdfCopy.tooLarge(file.name) };
    }
    debugLog('[pdf] insert-file-refused reason=failed', String(error));
    return { ok: false, said: PdfInsertFromPdfCopy.notKept };
  }
}

/**
 * The title the bookmarks of a file inserted are put under (organising-pages.md "Inserting": Include bookmarks): a PDF
 * file's name without its extension, as Combine files names its row, or a LiveDoc document's name, within a name's most.
 */
export function insertBookmarkTitle(name: string, from: 'pdf' | 'document'): string {
  return from === 'pdf' ? pdfNameFromFile(name) : truncateName(name.trim()) || UNTITLED_PDF;
}
