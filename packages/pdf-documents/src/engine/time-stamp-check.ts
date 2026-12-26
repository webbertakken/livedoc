// Time stamps (docs/specs/035-pdf-documents/signing.md "The signatures panel": A time stamp is read from
// the signature's own bytes, A document time stamp's row): a signature's token in its unsigned time stamp
// attribute (RFC 3161 appendix A), or a document time stamp's contents, the token itself. Its time shows only where
// the token's imprint is the digest of what it stamped (the signature's value, or the bytes the range covers) and its
// signature verifies against the authority's certificate it carries, one made for time stamps and valid at that time.
// Who issued that certificate is not checked: whoever makes one may give it any name, so it is never called trusted.
import * as asn1js from 'asn1js';
import * as pkijs from 'pkijs';
import { DOCUMENT_TIME_STAMP, type SignatureTimeStamp } from '../file-signature';

export { DOCUMENT_TIME_STAMP } from '../file-signature';
import { certificateFacts, signedDataOf, signerCertificateOf } from './signer';
import { sameBytes } from './syntax-values';

// id-aa-signatureTimeStampToken.
const SIGNATURE_TIME_STAMP = '1.2.840.113549.1.9.16.2.14';
// What a certificate says it is for, and that it is for time stamps (RFC 3161 2.3).
const EXTENDED_KEY_USAGE = '2.5.29.37';
const TIME_STAMPING = '1.3.6.1.5.5.7.3.8';

/** Whether the certificate says it is for time stamps, and `time` lies inside its validity. */
function stampsAt(certificate: pkijs.Certificate, time: Date): boolean {
  const usage = certificate.extensions?.find(({ extnID }) => extnID === EXTENDED_KEY_USAGE)
    ?.parsedValue as unknown;
  return (
    usage instanceof pkijs.ExtKeyUsage &&
    usage.keyPurposes.includes(TIME_STAMPING) &&
    certificate.notBefore.value <= time &&
    time <= certificate.notAfter.value
  );
}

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
    if (
      !sameBytes(
        new Uint8Array(digested),
        info.messageImprint.hashedMessage.valueBlock.valueHexView,
      )
    )
      return { state: 'changed' };
    const certificate = signerCertificateOf(token);
    if (!certificate || !stampsAt(certificate, info.genTime)) return { state: 'unchecked' };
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
