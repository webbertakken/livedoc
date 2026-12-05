// Verification information written with a signing or a time stamp alone (docs/specs/035-pdf-documents/signing.md
// "Verification information when signing"): LibPDF writes the DSS as the revision after the signature's, whatever it
// gathered. Where no issuer gave revocation data, that revision is dropped, so the file ends where the newest
// signature's own revision does (its byte range's end) and is said to have no verification information.
import { PdfArray, type PDF } from '@libpdf/core';
import {
  gatheredAny,
  relayRevocation,
  type RevocationRelay,
  type VerificationGathered,
} from './revocation-relay';

/** Where the newest signature's own revision ends: the end of the byte range that reaches furthest. */
function newestSignatureEnd(pdf: PDF): number | null {
  let end: number | null = null;
  for (const field of pdf.getForm()?.getSignatureFields() ?? []) {
    const range = field.getSignatureDict()?.get('ByteRange');
    if (!(range instanceof PdfArray) || range.length !== 4) continue;
    const [, , start, length] = range
      .toArray()
      .map((item) => (item.type === 'number' ? item.value : NaN));
    const reach = (start ?? NaN) + (length ?? NaN);
    if (Number.isSafeInteger(reach) && (end === null || reach > end)) end = reach;
  }
  return end;
}

/** The options LibPDF gathers verification information with, where it is asked for; and what then to keep. */
export function verificationFor(relay: RevocationRelay | undefined) {
  if (!relay) return null;
  const relayed = relayRevocation(relay);
  return {
    options: {
      longTermValidation: true,
      revocationProvider: relayed.provider,
      fetch: relayed.refusingFetch,
    },
    /** The bytes to keep and what was gathered: without revocation data, the file as the signature left it. */
    kept: (pdf: PDF, bytes: Uint8Array): { bytes: Uint8Array; gathered: VerificationGathered } => {
      const gathered = relayed.gathered();
      if (gatheredAny(gathered)) return { bytes, gathered };
      const end = newestSignatureEnd(pdf);
      return { bytes: end !== null && end < bytes.length ? bytes.slice(0, end) : bytes, gathered };
    },
  };
}
