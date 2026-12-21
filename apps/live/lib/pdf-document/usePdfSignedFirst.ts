'use client';

// A rewrite of a signed file asks first (docs/specs/035-pdf-documents/signing.md "Changes after a signature", fork
// F8): what it invalidates, with Edit anyway, kept for the stored file, and Cancel, which changes nothing. Where the
// file holds no signature, or Edit anyway was chosen for it here, the rewrite's own dialog opens straight away.
import { useCallback, useState } from 'react';
import type * as Y from 'yjs';
import type { BlobKey } from '@livedoc/document';
import { debugLog } from '@/lib/debug-log';
import { track } from '@/lib/telemetry';
import { PdfEditAnyway } from './pdf-edit-anyway';

export type PdfSignedFirst<T> = {
  /** Asks for `what`: the question first on a signed file, else `open(what)`. */
  readonly ask: (what: T) => void;
  /** The question's sentence; null when it is not asked. */
  readonly invalidating: string | null;
  /** Edit anyway: kept for the stored file, and on to the rewrite's dialog. */
  readonly editAnyway: () => void;
  /** Cancel on the question: nothing changes. */
  readonly keepSigned: () => void;
};

export function usePdfSignedFirst<T>(
  file: { readonly doc: Y.Doc; readonly storedFile: BlobKey } | null,
  open: (what: T) => void,
): PdfSignedFirst<T> {
  const [invalidating, setInvalidating] = useState<{ what: T; sentence: string } | null>(null);
  const ask = useCallback(
    (what: T) => {
      const sentence = file ? PdfEditAnyway.asks(file.doc, file.storedFile) : null;
      if (sentence) setInvalidating({ what, sentence });
      else open(what);
    },
    [file, open],
  );
  return {
    ask,
    invalidating: invalidating?.sentence ?? null,
    editAnyway: () => {
      if (!invalidating || !file) return;
      PdfEditAnyway.keep(file.storedFile);
      debugLog('[pdf] invalidate-signatures choice=edit');
      track('Pdf', 'Selected', 'InvalidateSignatures.Edit');
      setInvalidating(null);
      open(invalidating.what);
    },
    keepSigned: () => {
      if (!invalidating) return;
      debugLog('[pdf] invalidate-signatures choice=cancel');
      track('Pdf', 'Selected', 'InvalidateSignatures.Cancel');
      setInvalidating(null);
    },
  };
}
