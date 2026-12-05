// A time stamp query as the relay takes it (docs/specs/035-pdf-documents/signing.md "The relay"): a well-formed RFC
// 3161 TimeStampReq, version 1, its imprint a SHA-256, SHA-384 or SHA-512 digest of that digest's own length, and
// nothing after it. Read only, never answered here: the api hands what passes to the authority the host names.
import * as asn1js from 'asn1js';
import * as pkijs from 'pkijs';

/** The digests a query may carry, by their identifiers, and their lengths in bytes. */
const DIGEST_BYTES: ReadonlyMap<string, number> = new Map([
  ['2.16.840.1.101.3.4.2.1', 32],
  ['2.16.840.1.101.3.4.2.2', 48],
  ['2.16.840.1.101.3.4.2.3', 64],
]);

/** Whether `bytes` are one well-formed time stamp query and nothing else. */
export function isTimeStampQuery(bytes: Uint8Array): boolean {
  try {
    const parsed = asn1js.fromBER(bytes.slice().buffer);
    if (parsed.offset !== bytes.length) return false;
    const request = new pkijs.TimeStampReq({ schema: parsed.result });
    const { hashAlgorithm, hashedMessage } = request.messageImprint;
    return (
      request.version === 1 &&
      DIGEST_BYTES.get(hashAlgorithm.algorithmId) === hashedMessage.valueBlock.valueHexView.length
    );
  } catch {
    return false;
  }
}

export {
  looksDer,
  ocspRequestOf,
  revocationAddresses,
  type RevocationAddresses,
  type RevocationKind,
} from './revocation-addresses';
