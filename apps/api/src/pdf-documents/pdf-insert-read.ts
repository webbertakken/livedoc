// A PDF document's pages as another document's changeset inserts them (docs/specs/035-pdf-documents/agents.md "How a
// changeset is written": pages insert-from): its first PDF tab baked in its own room as Download bakes it, with the
// bake's key and pages, held to what one room call carries. Asked through the room's RPC, never an API path; whose the
// document is was checked by the asker.
import type { BlobKey } from '@livedoc/document';
import { askPdfReader, type ReaderRefusal } from '../pdf-reader/ask-reader';
import type { PdfReadRefusal } from '../pdf-reader/pdf-reader';
import type { PdfAsker } from '../pdf-reader/reader-time';
import type { DocumentEnv } from '../types';
import { pdfTabToRead } from './pdf-agent-views';
import { pdfTabIdsOf } from './pdf-document-store';

/** Why a PDF document's pages could not be read for an insert, each answered by name. */
export type PdfInsertReadRefusal =
  'not_a_pdf_document' | 'pdf_too_large_for_server' | PdfReadRefusal | ReaderRefusal;

export type PdfInsertRead =
  | {
      readonly ok: true;
      readonly bytes: Uint8Array<ArrayBuffer>;
      readonly key: BlobKey;
      readonly pages: number;
    }
  | { readonly ok: false; readonly refusal: PdfInsertReadRefusal };

/** Logs a refusal of an insert's read, by name, with what was found. */
function refusedRead(
  refusal: PdfInsertReadRefusal,
  found: string,
): { readonly ok: false; readonly refusal: PdfInsertReadRefusal } {
  console.warn(`[pdf] insert-read-refused name=${refusal} found=${found}`);
  return { ok: false, refusal };
}

/** The bake of the document's first PDF tab, its key and its pages; or why not. */
export async function readPdfForInsert(
  env: DocumentEnv,
  documentId: string,
  asker: PdfAsker,
): Promise<PdfInsertRead> {
  const [tabId] = await pdfTabIdsOf(env, documentId);
  if (!tabId) return refusedRead('not_a_pdf_document', 'no-pdf-tab');
  const tab = await pdfTabToRead(env, documentId, tabId);
  if (!tab.ok)
    return refusedRead(
      tab.refusal === 'pdf_not_found' ? 'not_a_pdf_document' : tab.refusal,
      'load',
    );
  const taken = await askPdfReader(env, { blob: tab.blob, asker, work: 'read' }, (reader) =>
    reader.pages(tab.files),
  );
  if (!taken.ok) return refusedRead(taken.refusal, taken.found);
  console.info(
    `[pdf] insert-read document=${documentId} tab=${tabId} pages=${taken.pages} bytes=${taken.bytes.byteLength}`,
  );
  return { ok: true, bytes: taken.bytes, key: taken.key, pages: taken.pages };
}
