// The one maker of a document out of something else (docs/specs/006-document/offline-mode.md "What is made from a
// document"): a file opened, a sheet copied out, a board's spreadsheet, a version's copy. Whoever makes one says where it
// is stored (new-document-location.ts answers), and only the word `livedoc` sends it: anything else keeps it in this
// browser. `make-document.guard.test.ts` holds every maker to it.
import type { SheetCreateRequest } from '@livedoc/api-schema';
import { bytesOfBase64 } from '@livedoc/office-packages';
import { ApiError, apiCreateDocument } from '@/lib/api-client';
import { debugLog } from '@/lib/debug-log';
import { offlineCreateDocument, type OfflineTextDocumentState } from '@/lib/offline/offline-store';
import { isOfflineLocation, type SaveLocationId } from '@/lib/save-locations';

type CreateRequest = Parameters<typeof apiCreateDocument>[1];

/** What a maker makes: a create request's parts that either store holds. A placement on LiveDoc means nothing here. */
export type MadeDocument = Pick<
  CreateRequest,
  | 'id'
  | 'name'
  | 'tabs'
  | 'sheets'
  | 'workbook'
  | 'itemTypes'
  | 'textDocuments'
  | 'teamId'
  | 'folderId'
  | 'intent'
  | 'imagesFrom'
>;

/** Makes the document `where` it is stored; a refusal is an ApiError by its name, from either store. */
export async function makeDocument(
  ownerId: string,
  made: MadeDocument,
  where: SaveLocationId,
): Promise<void> {
  if (!isOfflineLocation(where)) {
    await apiCreateDocument(ownerId, made);
    return;
  }
  const now = Date.now();
  await offlineCreateDocument(
    {
      id: made.id,
      name: made.name,
      tabs: made.tabs ?? [],
      ...(made.itemTypes ? { itemTypes: made.itemTypes } : {}),
      ...(made.sheets?.length ? { sheets: await sheetsKept(made.sheets, now) } : {}),
      ...(made.workbook ? { workbook: made.workbook } : {}),
      ...(made.textDocuments?.length
        ? { textDocuments: await textDocumentsKept(made.textDocuments, now) }
        : {}),
    },
    now,
  );
  debugLog('[make-document] kept where=this-browser');
}

const sheetsKept = async (sheets: readonly SheetCreateRequest[], now: number) =>
  (await import('@/lib/spreadsheet/stored-sheets')).storedSheets(sheets, now);

// Each text document tab's whole state: the one it came with, or its file read in this browser as the api reads one.
const textDocumentsKept = (
  textDocuments: NonNullable<MadeDocument['textDocuments']>,
  now: number,
): Promise<OfflineTextDocumentState[]> =>
  Promise.all(
    textDocuments.map(async (from) => {
      if ('file' in from) {
        const { textDocumentStateOfFile } = await import('@/lib/text-document/read-file-here');
        const state = await textDocumentStateOfFile(bytesOf(from.file), from.type);
        return { tabId: from.tabId, state, savedAt: now };
      }
      return { tabId: from.tabId, state: bytesOf(from.state), savedAt: now };
    }),
  );

function bytesOf(base64: string): Uint8Array<ArrayBuffer> {
  const bytes = bytesOfBase64(base64);
  if (!bytes) throw new ApiError('make document', 400, 'text_document_seed_invalid');
  return bytes;
}
