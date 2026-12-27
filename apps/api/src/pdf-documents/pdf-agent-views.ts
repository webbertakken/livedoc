// What an agent reads of a PDF tab (docs/specs/035-pdf-documents/agents.md "What a view reads"): the stored file and
// the live changes the room holds, baked as Download bakes them where the reader can, with LiveDoc's own marks,
// threads, field values and recognised words from the live changes. The PDF reader does the reading (pdf-reader/).
import type { BlobKey } from '@livedoc/document';
import { PDF_SERVER_READ_MAX_BYTES, type PdfAgentReading } from '@livedoc/pdf-documents';
import { documentOwnerBlob } from '../db/blobs';
import { readLiveTabStateAt } from '../live-tabs/live-tab-store';
import { askPdfReader, objectOfBlob, type ReaderRefusal } from '../pdf-reader/ask-reader';
import type { PdfReadRefusal, PdfTabFiles } from '../pdf-reader/pdf-reader';
import type { PdfAsker } from '../pdf-reader/reader-time';
import type { DocumentEnv } from '../types';
import { storedPdfTab } from './pdf-document-store';
import { PDF_LIVE_TAB } from './pdf-live-tab';

/** Why an agent's view of a PDF tab was not read, each answered by name. */
export type PdfAgentReadRefusal =
  'pdf_not_found' | 'pdf_too_large_for_server' | PdfReadRefusal | ReaderRefusal;

export type PdfAgentReadAnswer =
  | {
      readonly ok: true;
      readonly reading: PdfAgentReading;
      /** Why the live changes are not in the text; null where the bake was read. */
      readonly notBaked: string | null;
      readonly rev: number;
    }
  | { readonly ok: false; readonly refusal: PdfAgentReadRefusal };

/** A PDF tab as the reader is handed it, and the revision its live changes stand at. */
export type PdfTabToRead = {
  readonly ok: true;
  /** The stored file's key, as the tab's row names it. */
  readonly blob: BlobKey;
  readonly files: PdfTabFiles;
  readonly rev: number;
};

/** Logs a refusal of an agent's read, by name, with what was found. */
export function refusedRead<T extends string>(
  refusal: T,
  found: string,
): { readonly ok: false; readonly refusal: T } {
  console.warn(`[pdf] view-refused name=${refusal} found=${found}`);
  return { ok: false, refusal };
}

/** The PDF tab's stored file and live changes, held to the server's cap; or why not. No byte of the file is read. */
export async function pdfTabToRead(
  env: DocumentEnv,
  documentId: string,
  tabId: string,
  most = PDF_SERVER_READ_MAX_BYTES,
): Promise<PdfTabToRead | { readonly ok: false; readonly refusal: PdfAgentReadRefusal }> {
  const tab = await storedPdfTab(env, documentId, tabId);
  if (!tab) return refusedRead('pdf_not_found', 'tab');
  if (tab.size > most) return refusedRead('pdf_too_large_for_server', `bytes-${tab.size}`);
  const held = await documentOwnerBlob(env, documentId, tab.blob);
  if (!held) return refusedRead('pdf_unreadable', 'stored-file-missing');
  const { state, rev } = await readLiveTabStateAt(env, PDF_LIVE_TAB, tabId);
  const stored = { blob: tab.blob, object: held.object };
  return {
    ok: true,
    blob: tab.blob,
    files: { stored, state, objectOf: objectOfBlob(env, documentId) },
    rev,
  };
}

/** The PDF tab as an agent reads it, or why not. */
export async function readPdfTabForAgent(
  env: DocumentEnv,
  documentId: string,
  tabId: string,
  asker: PdfAsker,
  most = PDF_SERVER_READ_MAX_BYTES,
): Promise<PdfAgentReadAnswer> {
  const tab = await pdfTabToRead(env, documentId, tabId, most);
  if (!tab.ok) return tab;
  const read = await askPdfReader(env, { blob: tab.blob, asker, work: 'read' }, (reader) =>
    reader.view(tab.files),
  );
  if (!read.ok) return refusedRead(read.refusal, read.found);
  return { ok: true, reading: read.reading, notBaked: read.notBaked, rev: tab.rev };
}

export type PdfPreviewAnswer =
  | {
      readonly ok: true;
      readonly png: Uint8Array<ArrayBuffer>;
      readonly pages: number;
      readonly rev: number;
    }
  | {
      readonly ok: false;
      readonly refusal: PdfAgentReadRefusal | 'page_not_found';
      readonly pages?: number;
    };

/** One page of the PDF tab as an agent sees it: drawn from the file as Download writes it, at `width` pixels. */
export async function previewPdfTabPage(
  env: DocumentEnv,
  documentId: string,
  tabId: string,
  asker: PdfAsker,
  { page, width }: { readonly page: number; readonly width: number },
  most = PDF_SERVER_READ_MAX_BYTES,
): Promise<PdfPreviewAnswer> {
  const tab = await pdfTabToRead(env, documentId, tabId, most);
  if (!tab.ok) return tab;
  const drawn = await askPdfReader(env, { blob: tab.blob, asker, work: 'draw' }, (reader) =>
    reader.page(tab.files, page, width),
  );
  if (drawn.ok) return { ok: true, png: drawn.png, pages: drawn.pages, rev: tab.rev };
  const refused = refusedRead(drawn.refusal, drawn.found);
  return 'pages' in drawn && drawn.pages !== undefined
    ? { ...refused, pages: drawn.pages }
    : refused;
}
