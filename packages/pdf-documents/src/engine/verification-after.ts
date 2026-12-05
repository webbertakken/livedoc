// Verification information after signing (docs/specs/035-pdf-documents/signing.md "Verification information after
// signing", "Its button"): the revocation data of one signature (the one whose byte range ends where the row says) and
// of its time stamp, asked through the revocation relay, appended as a DSS in one revision; issuer certificates are
// never fetched. Where no issuer gives anything, nothing is added. A file that cannot take an addition is refused.
import { PDF, PdfArray } from '@libpdf/core';
import type { Signed } from './certificate-signing';
import { gatheredAny, relayRevocation, type RevocationRelay } from './revocation-relay';

/** The name of the signed field whose byte range ends at `signedBytes`; null where none does. */
function fieldEndingAt(pdf: PDF, signedBytes: number): string | null {
  for (const field of pdf.getForm()?.getSignatureFields() ?? []) {
    if (!field.isSigned()) continue;
    const range = field.getSignatureDict()?.get('ByteRange');
    if (!(range instanceof PdfArray) || range.length !== 4) continue;
    const [, , start, length] = range
      .toArray()
      .map((item) => (item.type === 'number' ? item.value : NaN));
    if ((start ?? NaN) + (length ?? NaN) === signedBytes) return field.name;
  }
  return null;
}

/** `bytes` with the verification information of the signature signed at `signedBytes` appended. */
export async function addVerificationInformation(
  bytes: Uint8Array,
  signedBytes: number,
  relay: RevocationRelay,
): Promise<Signed> {
  let pdf: PDF;
  try {
    pdf = await PDF.load(bytes);
  } catch {
    return { ok: false, reason: 'failed' };
  }
  if (pdf.canSaveIncrementally() !== null) return { ok: false, reason: 'damaged' };
  const name = fieldEndingAt(pdf, signedBytes);
  if (!name) return { ok: false, reason: 'failed' };
  const relayed = relayRevocation(relay);
  try {
    const added = await pdf.addValidationData({
      revocationProvider: relayed.provider,
      fetch: relayed.refusingFetch,
      fieldNames: [name],
    });
    const gathered = relayed.gathered();
    if (!gatheredAny(gathered))
      return { ok: false, reason: 'no_revocation', missing: gathered.missing };
    return {
      ok: true,
      bytes: added.bytes as Uint8Array<ArrayBuffer>,
      level: 'verification',
      verification: gathered,
    };
  } catch {
    return { ok: false, reason: 'failed' };
  }
}
