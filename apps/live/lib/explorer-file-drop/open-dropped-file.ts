// One dropped file made into a document where it was dropped (docs/specs/013-workspace/explorer-file-drop.md "What a
// drop takes"), by its kind's own opener; a PDF's preview is drawn after. A refusal is worded for the upload list.
import { isOfflineLocation, type SaveLocationId } from '@/lib/save-locations';
import { debugLog } from '@/lib/debug-log';
import { track } from '@/lib/telemetry';
import type { UploadFile } from './upload-queue';

export const NOT_OPENABLE = "LiveDoc can't open this kind of file";
export const SIGN_IN_FOR_KIND = 'Sign in to add this kind of file';
export const NOT_A_PDF = "This file isn't a PDF LiveDoc can read";
/** (default) Said where an opener failed without words of its own. */
export const OPEN_FAILED = "This file couldn't be added. Try again.";

export type DroppedFileOutcome =
  | {
      ok: true;
      documentId: string;
      /** Draws and sends its preview where LiveDoc doesn't; settles whatever happens. */
      preview?: () => Promise<void>;
    }
  | { ok: false; reason: string };

export type DropContext = { ownerId: string; where: SaveLocationId };

const refused = (file: UploadFile, reason: string, name: string): DroppedFileOutcome => {
  debugLog(`[explorer-file-drop] refused kind=${file.kind ?? 'none'} reason=${name}`);
  return { ok: false, reason };
};

async function openPdf(
  file: UploadFile,
  bytes: File,
  { ownerId, where }: DropContext,
  onProgress: (share: number) => void,
): Promise<DroppedFileOutcome> {
  const { openPdfFile, PDF_ARRIVAL_COPY } = await import('@/lib/pdf-document/open-pdf-file');
  const opened = await openPdfFile(ownerId, bytes, file.place.folderId, where, onProgress);
  if (!opened.ok) {
    const words = opened.refusal === 'not_a_pdf' ? NOT_A_PDF : PDF_ARRIVAL_COPY[opened.refusal];
    return refused(file, words, opened.refusal);
  }
  track('Pdf', 'Imported', 'Explorer');
  // A document only this browser holds is listed by no server, so no thumbnail is sent for it.
  if (isOfflineLocation(where)) return { ok: true, documentId: opened.documentId };
  const scope = { ownerId, documentId: opened.documentId, tabId: opened.tabId, shareCode: null };
  return {
    ok: true,
    documentId: opened.documentId,
    preview: async () => {
      const { sendDroppedPdfPreview } = await import('./pdf-preview');
      await sendDroppedPdfPreview(scope, opened.bytes);
    },
  };
}

async function openTextDocument(
  file: UploadFile,
  bytes: File,
  { ownerId, where }: DropContext,
  onProgress: (share: number) => void,
): Promise<DroppedFileOutcome> {
  const { openTextDocumentFile } = await import('@/lib/text-document/open-text-document-file');
  // One request: its progress is its start and its end.
  onProgress(0.1);
  const opened = await openTextDocumentFile(ownerId, bytes, where, undefined, file.place);
  if (!opened.ok) return refused(file, opened.message, 'opener');
  return { ok: true, documentId: opened.documentId };
}

async function openSpreadsheet(
  file: UploadFile,
  bytes: File,
  { ownerId, where }: DropContext,
  onProgress: (share: number) => void,
): Promise<DroppedFileOutcome> {
  const { openSpreadsheetFile } = await import('@/lib/spreadsheet/open-spreadsheet-file');
  const opened = await openSpreadsheetFile(ownerId, bytes, where, onProgress, file.place);
  if (!opened.ok) return refused(file, opened.message, 'opener');
  // The kind's own pair, as File > Open counts it (spreadsheet.md "Making a spreadsheet").
  track('Spreadsheet', 'Created', 'Import');
  track('Spreadsheet', 'Imported', opened.imported[0]!.toUpperCase() + opened.imported.slice(1));
  return { ok: true, documentId: opened.documentId };
}

const OPENERS = {
  pdf: openPdf,
  spreadsheet: openSpreadsheet,
  'text-document': openTextDocument,
} as const;

/** Makes `bytes`, listed as `file`, into a document where it was dropped. Never throws. */
export async function openDroppedFile(
  file: UploadFile,
  bytes: File,
  context: DropContext,
  onProgress: (share: number) => void,
): Promise<DroppedFileOutcome> {
  if (!file.kind) return refused(file, NOT_OPENABLE, 'kind');
  if (file.kind !== 'pdf' && isOfflineLocation(context.where))
    return refused(file, SIGN_IN_FOR_KIND, 'this_browser');
  const started = Date.now();
  try {
    const outcome = await OPENERS[file.kind](file, bytes, context, onProgress);
    if (outcome.ok) {
      track('Document', 'Created', isOfflineLocation(context.where) ? 'Offline' : 'Cloud');
      debugLog(`[explorer-file-drop] added kind=${file.kind} ms=${Date.now() - started}`);
    }
    return outcome;
  } catch (error) {
    console.warn(
      `[explorer-file-drop] refused kind=${file.kind} reason=thrown`,
      String(error).slice(0, 200),
    );
    return { ok: false, reason: OPEN_FAILED };
  }
}
