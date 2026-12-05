// A signature's trusted time stamp (docs/specs/035-pdf-documents/signing.md "The signatures panel": A trusted time
// stamp is read from the signature's own bytes): the token in its unsigned time stamp attribute (RFC 3161 appendix A),
// its time shown only where the token's imprint is the digest of the signature's value and the token's signature
// verifies against the authority's certificate it carries. Who issued that certificate is not checked, as for a
// signer's.
import * as asn1js from 'asn1js';
import * as pkijs from 'pkijs';
import type { SignatureTimeStamp } from '../file-signature';
import { certificateFacts, signedDataOf, signerCertificateOf } from './signer';

// id-aa-signatureTimeStampToken.
const SIGNATURE_TIME_STAMP = '1.2.840.113549.1.9.16.2.14';

const sameBytes = (a: ArrayBuffer, b: Uint8Array): boolean => {
  const x = new Uint8Array(a);
  return x.length === b.length && x.every((byte, at) => byte === b[at]);
};

/** The signature's time stamp: checked, with its time and authority; not checked; or null where it has none. */
export async function timeStampOf(contents: Uint8Array): Promise<SignatureTimeStamp | null> {
  const signer = signedDataOf(contents)?.signerInfos[0];
  const attribute = signer?.unsignedAttrs?.attributes.find(
    (each) => each.type === SIGNATURE_TIME_STAMP,
  );
  if (!signer || !attribute) return null;
  try {
    const token = new pkijs.SignedData({
      schema: new pkijs.ContentInfo({ schema: attribute.values[0] }).content,
    });
    const content = token.encapContentInfo.eContent;
    if (!content) return { checked: false };
    const info = new pkijs.TSTInfo({
      schema: asn1js.fromBER(content.getValue()).result,
    });
    const crypto = pkijs.getCrypto(true);
    const digest = crypto.getAlgorithmByOID(info.messageImprint.hashAlgorithm.algorithmId);
    if (!('name' in digest)) return { checked: false };
    const digested = await crypto.digest(
      digest.name,
      signer.signature.valueBlock.valueHexView.slice(),
    );
    if (!sameBytes(digested, info.messageImprint.hashedMessage.valueBlock.valueHexView))
      return { checked: false };
    const certificate = signerCertificateOf(token);
    if (!certificate) return { checked: false };
    // For a token pkijs checks the imprint against `data` itself: what was time-stamped, the signature's value.
    const verified = await token.verify({
      signer: 0,
      data: signer.signature.valueBlock.valueHexView.slice().buffer,
      checkChain: false,
      extendedMode: true,
    });
    if (!verified.signatureVerified) return { checked: false };
    return {
      checked: true,
      time: info.genTime.getTime(),
      authority: certificateFacts(certificate).name,
    };
  } catch {
    // A structure that is no token, or an algorithm Web Crypto lacks: nothing is guessed.
    return { checked: false };
  }
}
