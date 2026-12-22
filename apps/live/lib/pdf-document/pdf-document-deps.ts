// What a PDF's surface reads its document through (docs/specs/035-pdf-documents/opening.md "While it opens"): the live
// changes, the bytes a blob key names, an engine, and the stored file read and ready to be opened in an engine of its
// own. The last is one step for whoever opens the PDF, so a file already open can be handed over as if it had just
// been read (pdf-early-open.ts).
import type { BlobKey } from '@livedoc/document';
import type { PdfOpened } from '@livedoc/pdf-documents';
import type { PdfDocumentScope } from '@/lib/api/pdf-documents';
import type { PdfEngineClient, PdfEngineStop } from './pdf-engine-client';
import type { PdfReads } from './pdf-room-reads';

/** A stored file, read whole. */
export type PdfFileRead = {
  readonly bytes: number;
  /** Opens it in an engine of its own, once: the engine takes the bytes. `onStopped`: that engine stopped by itself. */
  readonly open: (onStopped: (reason: PdfEngineStop) => void) => {
    readonly engine: PdfEngineClient;
    readonly opened: Promise<PdfOpened>;
  };
};

export type PdfStartEngine = (onStopped: (reason: PdfEngineStop) => void) => PdfEngineClient;

export type PdfDocumentDeps = PdfReads & {
  readonly startEngine: PdfStartEngine;
  readonly readFile: (scope: PdfDocumentScope, key: BlobKey) => Promise<PdfFileRead>;
};

export function pdfDocumentDeps(reads: PdfReads, startEngine: PdfStartEngine): PdfDocumentDeps {
  return {
    ...reads,
    startEngine,
    readFile: async (scope, key) => {
      const bytes = await reads.readBlob(scope, key);
      return {
        bytes: bytes.byteLength,
        open: (onStopped) => {
          const engine = startEngine(onStopped);
          return { engine, opened: engine.open(bytes) };
        },
      };
    },
  };
}
