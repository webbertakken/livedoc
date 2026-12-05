// Editing's question before a rewrite of a signed file (docs/specs/035-pdf-documents/signing.md "Changes after a
// signature", fork F8): what it says, and Edit anyway kept for the stored file in this browser, under its key, so it
// is asked once per stored file per person. A browser that keeps nothing asks each time.
import { PdfCertifiedChanges } from '@livedoc/pdf-documents';
import type * as Y from 'yjs';
import { invalidatesCopy } from './pdf-signatures';

/** The dialog's title `(default)`, and its primary. */
export const EDIT_ANYWAY_COPY = { title: 'Edit a signed PDF?', action: 'Edit anyway' } as const;

const KEY = 'livedoc:pdf-edit-anyway:';

type Storage = Pick<globalThis.Storage, 'getItem' | 'setItem'>;

const browserStorage = (): Storage | null =>
  typeof localStorage === 'undefined' ? null : localStorage;

export const PdfEditAnyway = {
  /**
   * What the question says before a rewrite of the stored file `storedFile` on `doc`; null where it is not asked: the
   * file carries no signature, its signatures are not read yet, or Edit anyway was chosen for it here.
   */
  asks: (doc: Y.Doc, storedFile: string, storage = browserStorage()): string | null => {
    const signatures = PdfCertifiedChanges.signatures(doc) ?? 0;
    if (signatures === 0 || PdfEditAnyway.kept(storedFile, storage)) return null;
    return invalidatesCopy(signatures, PdfCertifiedChanges.held(doc) !== null);
  },
  /** Whether Edit anyway was chosen for `storedFile` in this browser. */
  kept: (storedFile: string, storage = browserStorage()): boolean => {
    try {
      return storage?.getItem(KEY + storedFile) === '1';
    } catch {
      return false;
    }
  },
  /** Keeps Edit anyway for `storedFile` in this browser; one that cannot keep it asks again next time. */
  keep: (storedFile: string, storage = browserStorage()): void => {
    try {
      storage?.setItem(KEY + storedFile, '1');
    } catch {
      // Storage full or refused: asked again next time, which is the safe side.
    }
  },
} as const;
