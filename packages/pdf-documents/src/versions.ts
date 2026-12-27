// A PDF document's versions read and restored (docs/specs/035-pdf-documents/version-history.md "What a version is",
// "Restoring a version"): a version is a point in a term's live changes, an encoded Yjs snapshot of them. Read, it is
// the live changes as they stood; restored in its term, it is one change that undoes everything since, the comment
// threads untouched.
import * as Y from 'yjs';
import type { BlobKey } from '@livedoc/document';
import { UndoSteps } from '@livedoc/live-updates';
import { pdfDigest } from './digest';
import { PdfLiveChanges } from './live-changes';

/** The roots a restore never changes: the comment threads stay as they are. */
const OUTSIDE_A_RESTORE = ['threads'];

export const PdfVersions = {
  /** The live changes as they read at a version, drawn from a term's state that holds it; read-only. */
  versionDocument: (stored: readonly Uint8Array[], snapshot: Uint8Array): Y.Doc =>
    Y.createDocFromSnapshot(PdfLiveChanges.load(stored), Y.decodeSnapshot(snapshot)),

  /** The blobs the live changes name at a version (blob-store.md "Holds and retention"). */
  blobKeysAt: (stored: readonly Uint8Array[], snapshot: Uint8Array): readonly BlobKey[] => {
    const doc = PdfVersions.versionDocument(stored, snapshot);
    try {
      return pdfDigest(doc).blobKeys;
    } finally {
      doc.destroy();
    }
  },

  /**
   * The one update that makes the live changes read as the version, written by a client of its own; null when they
   * already do. Concurrent changes the state lacks stay on top of it when they arrive.
   */
  restoreUpdate: (stored: readonly Uint8Array[], snapshot: Uint8Array): Uint8Array | null => {
    const doc = PdfLiveChanges.load(stored);
    const update = UndoSteps.undoUpdate(
      doc,
      UndoSteps.between(Y.decodeSnapshot(snapshot), Y.snapshot(doc)),
      OUTSIDE_A_RESTORE,
    );
    doc.destroy();
    return update;
  },
} as const;
