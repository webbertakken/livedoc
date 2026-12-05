// The file's signatures as its pages' visible signature buttons read them (docs/specs/035-pdf-documents/signing.md
// "The page button"): the signatures read, and what a button opens. Provided by the surface; none in a file with no
// certificate signature.
import { createContext, useMemo } from 'react';
import type { FileSignature } from '@livedoc/pdf-documents';
import type { PdfSignatures } from './usePdfSignatures';

export type PdfSignedFields = {
  readonly signatures: readonly FileSignature[];
  /** Opens the Signatures panel, focus on the signature at `at`; null where no signature is the field's. */
  readonly open: (at: number | null) => void;
};

export const PdfSignedFieldsContext = createContext<PdfSignedFields | null>(null);

/** What the pages' buttons read: the signatures read, opening the panel on one's row; none while there are none. */
export function usePdfSignedFields(
  { read, focusRow }: Pick<PdfSignatures, 'read' | 'focusRow'>,
  revealPanel: () => void,
): PdfSignedFields | null {
  const signatures = read.phase === 'ready' ? read.signatures : null;
  return useMemo(
    () =>
      signatures && signatures.length > 0
        ? {
            signatures,
            open: (at) => {
              if (at !== null) focusRow(at);
              revealPanel();
            },
          }
        : null,
    [signatures, focusRow, revealPanel],
  );
}
