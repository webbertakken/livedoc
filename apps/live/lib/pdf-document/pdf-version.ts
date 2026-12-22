// A version of a PDF shown read-only in place of the live one (docs/specs/035-pdf-documents/signing.md "The
// signatures panel": View signed version). A surface reads it as it reads its tab: a state naming a stored file, and
// that file's bytes; but the state is empty, the bytes are held here, and the changes are bound to nothing, so
// nothing of now reaches it and nothing is sent.
import { blobKeyOf, type BlobKey } from '@livedoc/document';
import { PdfLiveChanges, PdfVersions, type FileSignature } from '@livedoc/pdf-documents';
import { startPdfEngineWorker } from './pdf-engine-client';
import { unboundPdfLiveChanges, type BindPdfLiveChanges } from './pdf-live-binding';
import { pdfDocumentDeps, type PdfDocumentDeps } from './pdf-document-deps';

/** What a surface reads in place of its tab's state and stored file. */
export type PdfVersion = {
  readonly bind: BindPdfLiveChanges;
  readonly deps: PdfDocumentDeps;
};

/**
 * The file as it stood when the signature was made: the stored file's first bytes, as many as it covers, copied; none
 * where its covering cannot be said or passes the stored file.
 */
export function signedVersionBytes(
  stored: Uint8Array,
  { signedBytes }: Pick<FileSignature, 'signedBytes'>,
): Uint8Array<ArrayBuffer> | null {
  if (signedBytes === null || signedBytes <= 0 || signedBytes > stored.byteLength) return null;
  return stored.slice(0, signedBytes);
}

/** The bytes as a version a surface reads: each read a fresh copy, since the engine's worker takes the buffer. */
export function pdfVersionOf(bytes: Uint8Array): PdfVersion {
  const update = PdfLiveChanges.encode(PdfLiveChanges.load());
  return {
    bind: unboundPdfLiveChanges,
    deps: pdfDocumentDeps(
      {
        loadState: async () => ({
          update,
          stateVector: PdfLiveChanges.stateVectorOf(update),
          storedFile: await blobKeyOf(bytes.slice()),
        }),
        readBlob: async () => bytes.slice(),
      },
      startPdfEngineWorker,
    ),
  };
}

/**
 * A version from the document's history (version-history.md "The mode"): the live changes as they read at it, drawn
 * from its term's state (the tab's own now, or an earlier term's kept changes), on the stored file it stood on, read
 * from the document as any previous version's bytes. Each read a fresh copy, since the engine's worker takes it.
 */
export function pdfHistoryVersionOf({
  term,
  snapshot,
  blob,
  readBlob,
}: {
  /** The term's live changes, one update. */
  term: Uint8Array;
  /** The version's encoded Yjs snapshot. */
  snapshot: Uint8Array;
  blob: BlobKey;
  readBlob: (key: BlobKey) => Promise<Uint8Array<ArrayBuffer>>;
}): PdfVersion {
  const read = PdfVersions.versionDocument([term], snapshot);
  const update = PdfLiveChanges.encode(read);
  read.destroy();
  return pdfStateVersionOf({ update, blob, readBlob });
}

/** The live changes as they are now, on the stored file they are on, read-only: Current version in the mode. */
export function pdfStateVersionOf({
  update,
  blob,
  readBlob,
}: {
  update: Uint8Array;
  blob: BlobKey;
  readBlob: (key: BlobKey) => Promise<Uint8Array<ArrayBuffer>>;
}): PdfVersion {
  return {
    bind: unboundPdfLiveChanges,
    deps: pdfDocumentDeps(
      {
        loadState: async () => ({
          update,
          stateVector: PdfLiveChanges.stateVectorOf(update),
          storedFile: blob,
        }),
        readBlob: (_scope, key) => readBlob(key),
      },
      startPdfEngineWorker,
    ),
  };
}
