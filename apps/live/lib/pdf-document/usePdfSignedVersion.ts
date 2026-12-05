'use client';

// View signed version (docs/specs/035-pdf-documents/signing.md "The signatures panel"): the stored file read again in
// this browser, its first bytes, as many as the signature covers, shown as a version over the whole window; nothing is
// sent. One that can't be read says so in the title row.
import { useCallback, useState } from 'react';
import type { FileSignature } from '@livedoc/pdf-documents';
import { debugLog } from '@/lib/debug-log';
import { track } from '@/lib/telemetry';
import { PDF_SIGNATURES_COPY, signedVersionLine } from './pdf-signatures';
import { pdfVersionOf, signedVersionBytes, type PdfVersion } from './pdf-version';

/** A signed version shown: what its surface reads, and its bar's line. */
export type PdfSignedVersionShown = { readonly version: PdfVersion; readonly line: string };

export type PdfSignedVersion = {
  /** The version over the window; null while none is. */
  readonly shown: PdfSignedVersionShown | null;
  readonly open: (signature: FileSignature) => Promise<void>;
  /** Back to now. */
  readonly close: () => void;
};

export function usePdfSignedVersion({
  readStored,
  onProblem,
}: {
  /** The stored file's bytes, read again; null until one is known. */
  readStored: (() => Promise<Uint8Array<ArrayBuffer>>) | null;
  onProblem: (text: string) => void;
}): PdfSignedVersion {
  const [shown, setShown] = useState<PdfSignedVersionShown | null>(null);
  const open = useCallback(
    async (signature: FileSignature) => {
      if (!readStored) return;
      const failed = (reason: string) => {
        debugLog(`[pdf] signed-version-failed reason=${reason}`);
        onProblem(PDF_SIGNATURES_COPY.versionFailed);
      };
      let stored: Uint8Array;
      try {
        stored = await readStored();
      } catch (error) {
        return failed(String(error));
      }
      const bytes = signedVersionBytes(stored, signature);
      if (!bytes) return failed('no_range');
      debugLog(`[pdf] signed-version-opened bytes=${bytes.byteLength}`);
      track('Pdf', 'Opened', 'SignedVersion');
      setShown({ version: pdfVersionOf(bytes), line: signedVersionLine(signature) });
    },
    [readStored, onProblem],
  );
  const close = useCallback(() => setShown(null), []);
  return { shown, open, close };
}
