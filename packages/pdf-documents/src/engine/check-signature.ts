// Checking a certificate signature (docs/specs/035-pdf-documents/signing.md "The signatures panel"): the digest of
// the bytes its range covers against the digest it signed, and the signature against the certificate its signer
// names. Web Crypto alone, in the engine's worker; no server is asked and no issuer is checked, so a signature is
// intact, changed, or can't be checked: never trusted.
import * as asn1js from 'asn1js';
import * as pkijs from 'pkijs';
import { byteRangeRuns, type SignatureCheck } from '../file-signature';
import type { SignatureHeld } from './read-signatures';
import { signedDataOf, signerCertificateOf } from './signer';
import { DOCUMENT_TIME_STAMP, readToken } from './time-stamp-check';

// The encodings LiveDoc checks: a detached CMS signature over the byte range (ISO 32000-2 12.8.3.3).
const CHECKED_ENCODINGS: ReadonlySet<string> = new Set([
  'adbe.pkcs7.detached',
  'ETSI.CAdES.detached',
]);
// The signed attribute holding the digest that was signed (RFC 5652 11.2).
const MESSAGE_DIGEST = '1.2.840.113549.1.9.4';

/**
 * The bytes a byte range covers: its two runs, the signature between them left out; null where the range is not two
 * runs from the file's start, in order and inside the file.
 */
export function signedContent(
  range: readonly number[],
  file: Uint8Array,
): Uint8Array<ArrayBuffer> | null {
  const runs = byteRangeRuns(range, file.length);
  if (!runs) return null;
  const { first, second, last } = runs;
  const content = new Uint8Array(first + last);
  content.set(file.subarray(0, first));
  content.set(file.subarray(second, second + last), first);
  return content;
}

const sameBytes = (a: ArrayBuffer, b: ArrayBuffer): boolean => {
  if (a.byteLength !== b.byteLength) return false;
  const x = new Uint8Array(a);
  const y = new Uint8Array(b);
  return x.every((byte, at) => byte === y[at]);
};

/**
 * Whether one signature's `contents` still sign `content`, the bytes its range covers, for a file that says it is
 * encoded as `encoding`.
 */
export async function checkSignature(
  contents: Uint8Array,
  content: Uint8Array<ArrayBuffer>,
  encoding: string,
): Promise<SignatureCheck> {
  // A document time stamp is the token itself, its imprint the digest of the bytes it covers.
  if (encoding === DOCUMENT_TIME_STAMP) {
    const token = signedDataOf(contents);
    if (!token) return 'unchecked';
    const read = await readToken(token, content);
    return read.state === 'checked' ? 'intact' : read.state;
  }
  if (!CHECKED_ENCODINGS.has(encoding)) return 'unchecked';
  const data = signedDataOf(contents);
  const signer = data?.signerInfos[0];
  // One signer, its certificate carried, and nothing encapsulated: the detached form, and only it.
  if (!data || !signer || data.encapContentInfo.eContent || !signerCertificateOf(data))
    return 'unchecked';
  const crypto = pkijs.getCrypto(true);
  const digest = crypto.getAlgorithmByOID(signer.digestAlgorithm.algorithmId);
  if (!('name' in digest)) return 'unchecked';
  if (signer.signedAttrs) {
    const signedDigest = signer.signedAttrs.attributes.find(
      (attribute) => attribute.type === MESSAGE_DIGEST,
    )?.values[0] as unknown;
    if (!(signedDigest instanceof asn1js.OctetString)) return 'unchecked';
    const digested = await crypto.digest(digest.name, content);
    if (!sameBytes(digested, signedDigest.valueBlock.valueHexView.slice().buffer)) return 'changed';
  }
  try {
    const verified = await data.verify({
      signer: 0,
      data: content.slice().buffer,
      checkChain: false,
      extendedMode: true,
    });
    return verified.signatureVerified ? 'intact' : 'changed';
  } catch {
    // An algorithm Web Crypto lacks, or a structure it can't take: nothing is guessed.
    return 'unchecked';
  }
}

/**
 * Each held signature checked against the file, in order: the first `most`; the rest not yet, checked one at a time
 * when asked.
 */
export async function checkSignatures(
  held: readonly SignatureHeld[],
  file: Uint8Array,
  most: number,
): Promise<SignatureCheck[]> {
  const checks: SignatureCheck[] = [];
  for (const [at, { read, contents }] of held.entries()) {
    if (at >= most) {
      checks.push('not-yet');
      continue;
    }
    const content = signedContent(read.byteRange, file);
    checks.push(
      contents && content ? await checkSignature(contents, content, read.encoding) : 'unchecked',
    );
  }
  return checks;
}
