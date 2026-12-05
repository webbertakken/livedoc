// Trusted time stamps (docs/specs/035-pdf-documents/signing.md "The signatures panel": A trusted time stamp is read
// from the signature's own bytes, A document time stamp's row): a signature's token in its unsigned time stamp
// attribute (RFC 3161 appendix A), or a document time stamp's contents, the token itself. Its time shows only where
// the token's imprint is the digest of what it stamped (the signature's value, or the bytes the range covers) and its
// signature verifies against the authority's certificate it carries. Who issued that certificate is not checked.
import * as asn1js from 'asn1js';
import * as pkijs from 'pkijs';
import { DOCUMENT_TIME_STAMP, type SignatureTimeStamp } from '../file-signature';

export { DOCUMENT_TIME_STAMP } from '../file-signature';
import { certificateFacts, signedDataOf, signerCertificateOf } from './signer';

// id-aa-signatureTimeStampToken.
const SIGNATURE_TIME_STAMP = '1.2.840.113549.1.9.16.2.14';

const sameBytes = (a: ArrayBuffer, b: Uint8Array): boolean => {
  const x = new Uint8Array(a);
  return x.length === b.length && x.every((byte, at) => byte === b[at]);
};

/** A token read against what it stamped: its time and authority, a stamp of other bytes, or nothing checkable. */
export type TokenRead =
  | { readonly state: 'checked'; readonly time: number; readonly authority: string }
  | { readonly state: 'changed' }
  | { readonly state: 'unchecked' };

/** A time stamp token read against `stamped`, the bytes its imprint is the digest of. */
export async function readToken(token: pkijs.SignedData, stamped: Uint8Array): Promise<TokenRead> {
  try {
    const content = token.encapContentInfo.eContent;
    if (!content) return { state: 'unchecked' };
    const info = new pkijs.TSTInfo({ schema: asn1js.fromBER(content.getValue()).result });
    const crypto = pkijs.getCrypto(true);
    const digest = crypto.getAlgorithmByOID(info.messageImprint.hashAlgorithm.algorithmId);
    if (!('name' in digest)) return { state: 'unchecked' };
    const digested = await crypto.digest(digest.name, stamped.slice());
    if (!sameBytes(digested, info.messageImprint.hashedMessage.valueBlock.valueHexView))
      return { state: 'changed' };
    const certificate = signerCertificateOf(token);
    if (!certificate) return { state: 'unchecked' };
    // For a token pkijs checks the imprint against `data` itself: what was time-stamped.
    const verified = await token.verify({
      signer: 0,
      data: stamped.slice().buffer,
      checkChain: false,
      extendedMode: true,
    });
    if (!verified.signatureVerified) return { state: 'unchecked' };
    return {
      state: 'checked',
      time: info.genTime.getTime(),
      authority: certificateFacts(certificate).name,
    };
  } catch {
    // A structure that is no token, or an algorithm Web Crypto lacks: nothing is guessed.
    return { state: 'unchecked' };
  }
}

const said = (read: TokenRead): SignatureTimeStamp =>
  read.state === 'checked'
    ? { checked: true, time: read.time, authority: read.authority }
    : { checked: false };

/**
 * A signature's time stamp: checked, with its time and authority; not checked; or null where it has none. For a
 * document time stamp (`encoding` ETSI.RFC3161) the token is the contents, read against `covered`, the bytes its range
 * covers.
 */
export async function timeStampOf(
  contents: Uint8Array,
  encoding = '',
  covered: Uint8Array | null = null,
): Promise<SignatureTimeStamp | null> {
  const data = signedDataOf(contents);
  if (encoding === DOCUMENT_TIME_STAMP) {
    if (!data || !covered) return { checked: false };
    return said(await readToken(data, covered));
  }
  const signer = data?.signerInfos[0];
  const attribute = signer?.unsignedAttrs?.attributes.find(
    (each) => each.type === SIGNATURE_TIME_STAMP,
  );
  if (!signer || !attribute) return null;
  try {
    const token = new pkijs.SignedData({
      schema: new pkijs.ContentInfo({ schema: attribute.values[0] }).content,
    });
    return said(await readToken(token, signer.signature.valueBlock.valueHexView));
  } catch {
    return { checked: false };
  }
}
