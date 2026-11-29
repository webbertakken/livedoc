// A dropped PDF's preview (docs/specs/013-workspace/explorer-file-drop.md "After the drop"): its first page drawn in
// this browser with the PDF engine and sent as the document's thumbnail through the open surface's own picture and
// call (live-editing-and-storage.md "A browser's thumbnail"). A failure changes nothing: it is logged, and the
// document's surface sends one when it is opened.
import { PDF_THUMBNAIL_MAX_BYTES } from '@livedoc/pdf-documents';
import type { PdfDocumentScope } from '@/lib/api/pdf-documents';
import type { PdfEngineClient } from '@/lib/pdf-document/pdf-engine-client';
import { firstPageJpeg, type PdfThumbnailDeps } from '@/lib/pdf-document/pdf-thumbnail';

export type PdfPreviewDeps = {
  start: () => Promise<PdfEngineClient>;
  encode: PdfThumbnailDeps['encode'];
  send: (scope: PdfDocumentScope, jpeg: Uint8Array<ArrayBuffer>) => Promise<void>;
  /** What this browser kept of the document's earlier thumbnail, forgotten. */
  forget: (documentId: string) => void;
};

const failed = (reason: string) => {
  console.warn('[explorer-file-drop] preview-failed kind=pdf', { reason });
  return false;
};

// The engine, the picture and the call load with the first preview, never with the Explorer.
const browserDeps = async (): Promise<PdfPreviewDeps> => {
  const [engine, canvas, api, cache] = await Promise.all([
    import('@/lib/pdf-document/pdf-engine-client'),
    import('@/lib/pdf-document/pdf-thumbnail-canvas'),
    import('@/lib/api/pdf-documents'),
    import('@/lib/thumbnail-cache'),
  ]);
  return {
    start: async () => engine.startPdfEngineWorker(),
    encode: canvas.encodePdfThumbnail,
    send: api.apiSendPdfThumbnail,
    forget: cache.forgetThumbnailsOf,
  };
};

/** Sends the first page of `bytes` as the PDF tab's thumbnail; whether one was sent. */
export async function sendDroppedPdfPreview(
  scope: PdfDocumentScope,
  bytes: Uint8Array<ArrayBuffer>,
  given?: PdfPreviewDeps,
): Promise<boolean> {
  let engine: PdfEngineClient | null = null;
  try {
    const deps = given ?? (await browserDeps());
    engine = await deps.start();
    const opened = await engine.open(bytes);
    const page = opened.ok ? opened.pages[0] : undefined;
    if (!page) return failed('unopened');
    let skipped = '';
    const jpeg = await firstPageJpeg(
      {
        engine,
        page,
        marks: [],
        encode: deps.encode,
        maxBytes: PDF_THUMBNAIL_MAX_BYTES,
        tabId: scope.tabId,
      },
      (reason) => (skipped = reason),
    );
    if (!jpeg) return failed(skipped);
    await deps.send(scope, jpeg);
    deps.forget(scope.documentId);
    return true;
  } catch (error) {
    return failed(String(error).slice(0, 200));
  } finally {
    engine?.terminate();
  }
}
