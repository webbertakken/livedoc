// The Explorer row menu's Download of a PDF document (docs/specs/035-pdf-documents/starting-and-finding.md "Finding
// it"; files-print-and-sync.md "Downloading"): the PDF as File > Download > PDF writes it, made in this browser from the
// stored file, by an engine of its own, as Combine files writes another document (pdf-combine-documents.ts). A
// protected PDF someone changed waits for its password, which only its open document asks for.
import type { TabSummary } from '@livedoc/api-schema';
import { downloadFileName } from '@livedoc/office-packages';
import { tabKindOf } from '@livedoc/document';
import { UNTITLED_PDF } from '@livedoc/pdf-documents';
import { debugLog } from '@/lib/debug-log';
import type {
  CombineDocumentDeps,
  CombineDocumentSource,
  CombineDocumentWritten,
} from './pdf-combine-documents';
import { BAKE_FAILED_COPY } from './download-pdf';

/** (default) Said when a protected PDF holds changes: its bake needs the password the open document asks for. */
export const ROW_DOWNLOAD_PROTECTED_COPY =
  'This PDF is protected with a password. Open it to download it with its changes.';

export type PdfRowDownload =
  | { readonly ok: true; readonly bytes: Uint8Array<ArrayBuffer>; readonly fileName: string }
  | { readonly ok: false; readonly say: string };

export type PdfRowDownloadDeps = {
  /** The document's tabs, or null where it cannot be read. */
  readonly loadTabs: (ownerId: string, documentId: string) => Promise<readonly TabSummary[] | null>;
  /** The tab written as PDF: its stored file, or its bake (pdf-combine-documents.ts `writeCombineDocument`). */
  readonly write: (source: CombineDocumentSource) => Promise<CombineDocumentWritten>;
};

/** The PDF a row's Download saves: its first PDF tab's file, every live change in it, named as the document is. */
export async function pdfRowDownload(
  document: { readonly id: string; readonly name: string },
  ownerId: string,
  deps: PdfRowDownloadDeps,
): Promise<PdfRowDownload> {
  const started = Date.now();
  const failed = (why: string): PdfRowDownload => {
    debugLog(`[pdf] download failed as=pdf where=row reason=${why}`);
    return { ok: false, say: BAKE_FAILED_COPY };
  };
  const tabs = await deps.loadTabs(ownerId, document.id).catch(() => null);
  const tab = tabs?.find((t) => tabKindOf(t) === 'pdf');
  if (!tab) return failed(tabs ? 'no-pdf-tab' : 'unread');
  const written = await deps.write({ ownerId, documentId: document.id, tab });
  if (!written.ok) return failed(written.reason);
  if (written.waiting) {
    debugLog('[pdf] download failed as=pdf where=row reason=password');
    return { ok: false, say: ROW_DOWNLOAD_PROTECTED_COPY };
  }
  debugLog(`[pdf] download as=pdf ms=${Date.now() - started} where=row`);
  return {
    ok: true,
    bytes: written.bytes,
    fileName: downloadFileName(document.name, 'pdf', UNTITLED_PDF),
  };
}

/** The browser's reads: the document from its room or This Browser's record, and Combine files' writer. */
export async function browserPdfRowDownloadDeps(): Promise<PdfRowDownloadDeps> {
  const combine = await import('./pdf-combine-documents');
  const { apiLoadDocument } = await import('@/lib/api/documents');
  const deps: CombineDocumentDeps = combine.browserCombineDocuments();
  return {
    loadTabs: async (ownerId, documentId) =>
      (await apiLoadDocument(ownerId, documentId))?.tabs ?? null,
    write: (source) => combine.writeCombineDocument(source, deps),
  };
}
