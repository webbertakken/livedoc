'use client';

// Verification information after signing (docs/specs/035-pdf-documents/signing.md "Verification information after
// signing", "Its button"): a signature row's Add verification information, for an Editor and a Participant where the
// host names an authority, on a row whose signature is intact while no DSS names it. It appends that signature's
// revocation data to the bake through the revocation relay and makes it the stored file, as signing does
// (pdf-certificate-sign.ts); the panel is then read again. One at a time; a refusal is said under its row.
import { useCallback, useState } from 'react';
import type { FileSignature } from '@livedoc/pdf-documents';
import { debugLog } from '@/lib/debug-log';
import { track } from '@/lib/telemetry';
import { SIGN_REFUSED_COPY } from './certificate-signing-copy';
import { signStoredFile, type PdfSigningDeps, type SignOutcome } from './pdf-certificate-sign';
import { pdfRevocationRelay } from './pdf-time-stamp-relay';

const loadSigning = () => import('@livedoc/pdf-documents/signing');

/** A row's Add verification information: whether it is offered, which is adding, and why the last was refused. */
export type PdfVerificationAdding = {
  readonly offers: (signature: FileSignature) => boolean;
  /** The signature being added to, by where its revision ends; null while none is. */
  readonly adding: number | null;
  /** The last refusal, by the signature it was for. */
  readonly problem: { readonly signedBytes: number; readonly text: string } | null;
  readonly add: (signature: FileSignature) => void;
};

export function usePdfVerificationAdding({
  deps,
  timeStampAuthority,
}: {
  // The room, or This Browser's, and the open file, where this person may sign; null where signing is not offered.
  deps: PdfSigningDeps | null;
  // The time stamp authority the host names; null where none is, and nothing is offered.
  timeStampAuthority: string | null;
}): PdfVerificationAdding {
  const [adding, setAdding] = useState<number | null>(null);
  const [problem, setProblem] = useState<PdfVerificationAdding['problem']>(null);
  const offered = deps !== null && timeStampAuthority !== null;

  const offers = useCallback(
    (signature: FileSignature) =>
      offered &&
      signature.check === 'intact' &&
      signature.signedBytes !== null &&
      !signature.verificationInformation,
    [offered],
  );

  const add = useCallback(
    (signature: FileSignature) => {
      const { signedBytes } = signature;
      if (!deps || !offered || adding !== null || signedBytes === null) return;
      setAdding(signedBytes);
      setProblem(null);
      void signStoredFile(deps, async (baked) => {
        const { addVerificationInformation } = await loadSigning();
        return addVerificationInformation(baked, signedBytes, pdfRevocationRelay());
      })
        .catch((error: unknown): SignOutcome => {
          debugLog(
            '[pdf] sign-refused reason=failed',
            error instanceof Error ? error.name : 'unknown',
          );
          return 'failed';
        })
        .then((outcome) => {
          setAdding(null);
          if (outcome === 'signed') {
            track('Pdf', 'Added', 'VerificationInformation');
            return;
          }
          setProblem({ signedBytes, text: SIGN_REFUSED_COPY[outcome] });
        });
    },
    [deps, offered, adding],
  );

  return { offers, adding, problem, add };
}
