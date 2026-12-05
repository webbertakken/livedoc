// A change refused for a file's certification (docs/specs/035-pdf-documents/signing.md "Certified files"): the page
// holds the file's certification on its live changes once its signatures are read, and says the reason once a
// refusal, whatever way the change came; a refused mark is said with the locked marks' refusals, one hook for both.
import { useEffect } from 'react';
import type * as Y from 'yjs';
import { fileCertification, PdfCertifiedChanges, type Certification } from '@livedoc/pdf-documents';
import { debugLog } from '@/lib/debug-log';
import { usePdfLockedRefusals } from './pdf-locked-refusals';
import type { PdfSignaturesRead } from './usePdfSignatures';

/** What a person is told of a change the certification forbids (signing.md "Certified files", "Errors"). */
export const PDF_CERTIFIED_COPY: Readonly<Record<Certification, string>> = {
  'no-changes': 'The person who certified this PDF doesn’t allow changes.',
  fields: 'The person who certified this PDF doesn’t allow marks.',
  'fields-and-marks': 'The person who certified this PDF doesn’t allow changes to its pages.',
};

/**
 * Holds the file's certification on `doc` once its signatures are `read`, with whether it may be certified, and says by `onProblem` why a change was refused: for the
 * certification, or for a locked mark.
 */
export function usePdfChangeRefusals(
  doc: Y.Doc | null,
  read: PdfSignaturesRead,
  onProblem: (problem: string) => void,
): void {
  usePdfLockedRefusals(doc, onProblem);
  const signatures = read.phase === 'ready' ? read.signatures : null;
  const certification = signatures ? fileCertification(signatures) : null;
  const count = signatures?.length ?? null;
  // Held for the file, not for this surface: another surface on the same live changes reads the same file.
  useEffect(() => {
    if (doc) PdfCertifiedChanges.hold(doc, certification, count);
  }, [doc, certification, count]);
  useEffect(
    () =>
      doc
        ? PdfCertifiedChanges.on(doc, (held) => {
            debugLog(`[pdf] change-refused reason=pdf_certified allows=${held}`);
            onProblem(PDF_CERTIFIED_COPY[held]);
          })
        : undefined,
    [doc, onProblem],
  );
}
