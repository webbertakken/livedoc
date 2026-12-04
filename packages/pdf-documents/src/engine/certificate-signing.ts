// Signing with a certificate (docs/specs/035-pdf-documents/signing.md "Certificate signatures"): a person's `.p12` or
// `.pfx` read in the browser, its key imported again as non-extractable, the certificate refused where it is not
// valid now or not meant for signing; then a file signed at PAdES B-B as an addition, the time the signer's clock's.
// Nothing here leaves the page: no file, password or key is stored, sent or logged.
import { CryptoKeySigner, P12Signer, PDF, type Signer } from '@libpdf/core';
import * as asn1js from 'asn1js';
import * as pkijs from 'pkijs';
import type { SignerCertificate } from '../file-signature';
import {
  PDF_CERTIFICATE_FILE_MAX_BYTES,
  PDF_SIGNATURE_FIELD_MAX_CHARS,
  PDF_SIGNATURE_RESERVED_BYTES,
} from '../limits';
import { certificateFacts } from './signer';

/** A certificate file read: whom it names, and the signer holding its key; or why it is refused. */
export type CertificateRead =
  | { readonly ok: true; readonly certificate: SignerCertificate; readonly signer: Signer }
  | CertificateRefused;

/** Why a certificate file is not signed with (signing.md "Errors"); one read but not usable names its certificate. */
export type CertificateRefused =
  | { readonly ok: false; readonly reason: 'not_a_certificate_file' | 'wrong_password' }
  | {
      readonly ok: false;
      readonly reason: 'expired' | 'not_yet_valid' | 'not_for_signing';
      readonly certificate: SignerCertificate;
    };

/** Why a file is not signed. */
export type SignRefusal = 'damaged' | 'failed';

export type Signed =
  | { readonly ok: true; readonly bytes: Uint8Array<ArrayBuffer> }
  | { readonly ok: false; readonly reason: SignRefusal };

/** What a signature says besides the signer: each trimmed and held to `PDF_SIGNATURE_FIELD_MAX_CHARS`. */
export type SigningDetails = {
  readonly reason?: string;
  readonly place?: string;
  readonly contact?: string;
  /** When it is signed, by the signer's own clock. */
  readonly now: Date;
};

// Key usage's bits as a BIT STRING's first byte has them: digitalSignature (0) and nonRepudiation (1).
const KEY_USAGE = '2.5.29.15';
const SIGNS = 0b1100_0000;

/** Whether the certificate's key usage, where it names one, allows signing documents. */
function signsDocuments(certificate: pkijs.Certificate): boolean {
  const usage = certificate.extensions?.find((extension) => extension.extnID === KEY_USAGE);
  if (!usage) return true;
  const bits = asn1js.fromBER(usage.extnValue.valueBlock.valueHexView.slice().buffer).result;
  if (!(bits instanceof asn1js.BitString)) return false;
  const first = bits.valueBlock.valueHexView[0] ?? 0;
  return (first & SIGNS) !== 0;
}

/** The signer's key imported again as non-extractable, so its bytes cannot be read back out of the page. */
async function sealed(signer: P12Signer): Promise<Signer> {
  const key = (signer as unknown as { privateKey: CryptoKey }).privateKey;
  const pkcs8 = await crypto.subtle.exportKey('pkcs8', key);
  const again = await crypto.subtle.importKey('pkcs8', pkcs8, key.algorithm, false, ['sign']);
  return new CryptoKeySigner(
    again,
    signer.certificate,
    signer.keyType,
    signer.signatureAlgorithm,
    signer.certificateChain,
  );
}

/** Reads a certificate file with its password, judged on the signer's clock at `now`. */
export async function readCertificateFile(
  bytes: Uint8Array,
  password: string,
  now: Date,
): Promise<CertificateRead> {
  if (bytes.byteLength === 0 || bytes.byteLength > PDF_CERTIFICATE_FILE_MAX_BYTES)
    return { ok: false, reason: 'not_a_certificate_file' };
  let signer: P12Signer;
  try {
    signer = await P12Signer.create(bytes, password);
  } catch (error) {
    const message = error instanceof Error ? error.message : String(error);
    return {
      ok: false,
      reason: /password|integrity|MAC/i.test(message) ? 'wrong_password' : 'not_a_certificate_file',
    };
  }
  const parsed = asn1js.fromBER(signer.certificate.slice().buffer);
  const held = new pkijs.Certificate({ schema: parsed.result });
  const certificate = certificateFacts(held);
  const at = now.getTime();
  if (at > certificate.validTo) return { ok: false, reason: 'expired', certificate };
  if (at < certificate.validFrom) return { ok: false, reason: 'not_yet_valid', certificate };
  if (!signsDocuments(held)) return { ok: false, reason: 'not_for_signing', certificate };
  return { ok: true, certificate, signer: await sealed(signer) };
}

const held = (text: string | undefined): string | undefined => {
  const trimmed = text?.trim().slice(0, PDF_SIGNATURE_FIELD_MAX_CHARS);
  return trimmed ? trimmed : undefined;
};

/** Signs `bytes` at PAdES B-B as an addition; a file that cannot take one is refused, never rewritten. */
export async function signWithCertificate(
  bytes: Uint8Array,
  signer: Signer,
  details: SigningDetails,
): Promise<Signed> {
  let pdf: PDF;
  try {
    pdf = await PDF.load(bytes);
  } catch {
    return { ok: false, reason: 'failed' };
  }
  if (pdf.canSaveIncrementally() !== null) return { ok: false, reason: 'damaged' };
  const reason = held(details.reason);
  const location = held(details.place);
  const contactInfo = held(details.contact);
  try {
    const signed = await pdf.sign({
      signer,
      level: 'B-B',
      signingTime: details.now,
      estimatedSize: PDF_SIGNATURE_RESERVED_BYTES,
      ...(reason ? { reason } : {}),
      ...(location ? { location } : {}),
      ...(contactInfo ? { contactInfo } : {}),
    });
    return { ok: true, bytes: signed.bytes as Uint8Array<ArrayBuffer> };
  } catch {
    return { ok: false, reason: 'failed' };
  }
}
