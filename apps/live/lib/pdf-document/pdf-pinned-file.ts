// A Pinned file (docs/specs/035-pdf-documents/marks.md "Making a mark": A Pinned file; "Errors"): a chosen file of any
// type, at most PDF_PINNED_FILE_MAX_BYTES, sent to the blob store as the person's own before any mark names it; then
// its paperclip placed by a press, PDF_NOTE_SIZE_PT square, its top left at the press, held on the page, in one change,
// one step of the person's undo. Saved again by its key, under its name.
import type * as Y from 'yjs';
import type { BlobKey } from '@livedoc/document';
import {
  Mark,
  PDF_PINNED_FILE_MAX_BYTES,
  PdfLiveChanges,
  type PageReading,
  type PageName,
  type PagePoint,
  type PdfLimitRefusal,
  type PinnedFile,
} from '@livedoc/pdf-documents';
import { debugLog } from '@/lib/debug-log';
import { downloadBlob } from '@/lib/download-blob';
import { sendChosenFile, type ChosenFile } from './chosen-file';
import { NOTE_LOOK, placeNote } from './pdf-note';
import { PDF_LOCAL_ORIGIN } from './pdf-undo';

/** What a person is told where a file could not be pinned (marks.md "Errors"). */
export const PINNED_FILE_COPY = {
  too_large: 'Files of up to 25 MB can be pinned.',
  files_full: 'Your files are full. Free some space, then try again.',
  failed: 'That file couldn’t be pinned. Check your connection, then try again.',
  not_saved: 'That file couldn’t be saved. Check your connection, then try again.',
} as const;

export type PinnedFileRefusal = Exclude<keyof typeof PINNED_FILE_COPY, 'not_saved'>;

/** (default) A Pinned file's first look: a Note's, the comment colour at full opacity. */
export const PINNED_FILE_LOOK = NOTE_LOOK;

export type { ChosenFile } from './chosen-file';

export type PinnedFileSent =
  | { readonly ok: true; readonly file: PinnedFile }
  | { readonly ok: false; readonly reason: PinnedFileRefusal };

/** The chosen file sent to the blob store by `send`, as the file a Pinned file holds; or why it was not. */
export const sendPinnedFile = (
  chosen: ChosenFile,
  send: (key: BlobKey, bytes: Uint8Array<ArrayBuffer>) => Promise<void>,
): Promise<PinnedFileSent> =>
  sendChosenFile(chosen, send, {
    most: PDF_PINNED_FILE_MAX_BYTES,
    failed: '[pdf] pinned-file-send-failed',
  });

export type PinnedFileMade =
  | { readonly ok: true; readonly mark: Mark }
  | { readonly ok: false; readonly reason: PdfLimitRefusal | 'no_pinned_file' };

/** The Pinned file placed where its tool was pressed, or why it was not. */
export function addPinnedFile(
  doc: Y.Doc,
  where: { page: PageName; stored: { blob: BlobKey; pages: number }; reading: PageReading },
  at: PagePoint,
  by: { author: string; authorKey: string | null; now: number; id: string },
  file: PinnedFile,
): PinnedFileMade {
  const mark = Mark.pinned({
    id: by.id,
    page: where.page,
    ...placeNote(at, where.reading),
    ...PINNED_FILE_LOOK,
    author: by.author,
    ...Mark.keyed(by.authorKey),
    createdAt: by.now,
    file,
  });
  if (!mark) return { ok: false, reason: 'no_pinned_file' };
  let refusal: PdfLimitRefusal | null = null;
  doc.transact(() => {
    if (!PdfLiveChanges.stored(doc)) PdfLiveChanges.setStored(doc, where.stored, PDF_LOCAL_ORIGIN);
    refusal = PdfLiveChanges.addMark(doc, mark, PDF_LOCAL_ORIGIN);
  }, PDF_LOCAL_ORIGIN);
  return refusal ? { ok: false, reason: refusal } : { ok: true, mark };
}

/** Saves a Pinned file's bytes, read by its key, under its name (marks.md "Making a mark": Save file). */
export async function savePinnedFile(
  file: PinnedFile,
  read: (key: BlobKey) => Promise<Uint8Array<ArrayBuffer>>,
  save: (blob: Blob, name: string) => void = downloadBlob,
): Promise<boolean> {
  try {
    const bytes = await read(file.key);
    save(new Blob([bytes], { type: file.type || 'application/octet-stream' }), file.name);
    debugLog('[pdf] pinned-file-saved');
    return true;
  } catch (error) {
    debugLog('[pdf] pinned-file-save-failed', String(error));
    return false;
  }
}
