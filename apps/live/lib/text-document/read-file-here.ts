// A text document's file read in this browser (docs/specs/034-text-documents/files-and-print.md "Opening"), for a
// document kept in This Browser: under the same guards, into the same state, as the api's create reads one
// (seed-text-documents.ts). Its pictures stay in the state (objects.md "Where the bytes live"). Loaded with the first
// file read here.
import {
  DrawingPictures,
  importRecordOf,
  readTextDocumentFile,
  readTextDocumentImport,
  TextDocumentState,
  type TextDocumentImportType,
} from '@livedoc/text-documents';
import { ApiError } from '@/lib/api/core';
import { debugLog } from '@/lib/debug-log';

/** The state a file opens as; `type` for a file of another kind, imported. A refusal throws by the guard's name. */
export async function textDocumentStateOfFile(
  file: Uint8Array<ArrayBuffer>,
  type?: TextDocumentImportType,
): Promise<Uint8Array> {
  const started = performance.now();
  const read = type ? await readTextDocumentImport(file, type) : await readTextDocumentFile(file);
  if (!read.ok) {
    debugLog('[text-document] refused here', { rejection: read.rejection, entry: read.entry });
    throw new ApiError('text document file', 400, read.rejection);
  }
  debugLog('[text-document] file read here', {
    type: type ?? read.fileType,
    blocks: read.document.body.length,
    ms: Math.round(performance.now() - started),
  });
  // A new document has no drawing tabs, so no picture of the file is one of its drawings.
  return TextDocumentState.fromDocument(
    DrawingPictures.keepOwn(read.document, () => false),
    importRecordOf(type ?? read.fileType, read.report),
  );
}
