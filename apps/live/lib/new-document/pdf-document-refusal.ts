// Whether New Document offers PDF document (docs/specs/013-workspace/new-document-menu.md "PDF document without file
// storage", D852): not where the document would be kept on LiveDoc and the host says it stores no files. Offered
// while either is not known: a file refused then is said by the upload's own answer.
import { NO_FILE_STORAGE_COPY } from '@/lib/blob-store/no-file-storage';
import { isOfflineLocation, type SaveLocationId } from '@/lib/save-locations';

/** The reason PDF document is dimmed, or null where it is offered. `filesEnabled` null: the host has not answered. */
export function pdfDocumentRefusal(
  filesEnabled: boolean | null,
  kept: SaveLocationId | null,
): string | null {
  if (filesEnabled !== false || kept === null || isOfflineLocation(kept)) return null;
  return NO_FILE_STORAGE_COPY;
}
