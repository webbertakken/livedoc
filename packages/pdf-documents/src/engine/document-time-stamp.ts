// A time stamp alone (docs/specs/035-pdf-documents/signing.md "A time stamp alone"): a document time stamp with no
// signer over the file as it is, appended as an addition in an invisible field of its own (Timestamp_<n>), the
// authority asked through the api's relay. A file that cannot take an addition is refused, never rewritten.
import { PDF } from '@libpdf/core';
import { PDF_TIME_STAMPED_RESERVED_BYTES } from '../limits';
import type { Signed } from './certificate-signing';
import { relayAuthority, type TimeStampRelay } from './time-stamp-authority';

/** `bytes` time-stamped by the authority the relay reaches; refused as `damaged`, `no_answer` or `failed`. */
export async function timeStampDocument(bytes: Uint8Array, relay: TimeStampRelay): Promise<Signed> {
  let pdf: PDF;
  try {
    pdf = await PDF.load(bytes);
  } catch {
    return { ok: false, reason: 'failed' };
  }
  if (pdf.canSaveIncrementally() !== null) return { ok: false, reason: 'damaged' };
  const relayed = relayAuthority(relay);
  try {
    const stamped = await pdf.addTimestamp({
      timestampAuthority: relayed.authority,
      estimatedSize: PDF_TIME_STAMPED_RESERVED_BYTES,
    });
    return { ok: true, bytes: stamped.bytes as Uint8Array<ArrayBuffer>, level: 'time-stamp' };
  } catch {
    return { ok: false, reason: relayed.unanswered() ? 'no_answer' : 'failed' };
  }
}
