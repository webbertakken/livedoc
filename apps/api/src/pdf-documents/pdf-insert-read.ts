// A PDF document's pages as another document's changeset inserts them (docs/specs/035-pdf-documents/agents.md "How a
// changeset is written": pages insert-from): its first PDF tab baked in its own room as Download bakes it, with the
// bake's key and pages, held to what one room call carries. Asked through the room's RPC, never an API path; whose the
// document is was checked by the asker.
import { blobKeyOf, type BlobKey } from '@livedoc/document';
import { PDF_INSERT_FROM_MAX_BYTES, PDF_SERVER_READ_MAX_BYTES } from '@livedoc/pdf-documents';
import type { DocumentEnv } from '../types';
import { loadPdfTab, withAgentEngine } from './pdf-agent-views';
import { pdfTabIdsOf } from './pdf-document-store';

/** Why a PDF document's pages could not be read for an insert, each answered by name. */
export type PdfInsertReadRefusal =
  | 'not_a_pdf_document'
  | 'pdf_protected'
  | 'pdf_unreadable'
  | 'pdf_too_large_for_server'
  | 'files_unavailable';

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
): Promise<PdfInsertRead> {
  const [tabId] = await pdfTabIdsOf(env, documentId);
  if (!tabId) return refusedRead('not_a_pdf_document', 'no-pdf-tab');
  const loaded = await loadPdfTab(env, documentId, tabId, PDF_SERVER_READ_MAX_BYTES);
  if (!loaded.ok)
    return refusedRead(
      loaded.refusal === 'pdf_not_found' ? 'not_a_pdf_document' : loaded.refusal,
      'load',
    );
  if (loaded.notBaked)
    return refusedRead(
      loaded.notBaked === 'protected' ? 'pdf_protected' : 'pdf_unreadable',
      `not-baked-${loaded.notBaked}`,
    );
  if (loaded.file.byteLength > PDF_INSERT_FROM_MAX_BYTES)
    return refusedRead('pdf_too_large_for_server', `bake-bytes-${loaded.file.byteLength}`);
  const facts = await withAgentEngine((engine) => engine.fileFacts(loaded.file, null));
  if (facts.kind === 'locked') return refusedRead('pdf_protected', `asks-${facts.asks}`);
  if (facts.kind === 'unreadable') return refusedRead('pdf_unreadable', 'engine');
  const key = await blobKeyOf(loaded.file);
  console.info(
    `[pdf] insert-read document=${documentId} tab=${tabId} pages=${facts.pages} bytes=${loaded.file.byteLength}`,
  );
  return { ok: true, bytes: loaded.file, key, pages: facts.pages };
}
