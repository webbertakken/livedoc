// Where a certificate says its revocation data is published (docs/specs/035-pdf-documents/signing.md "The revocation
// relay"): its OCSP responders (authority information access) and its CRL distribution points, http or https alone,
// in the order it names them; and the OCSP request for it, as responders expect one (a SHA-1 CertID). Read only: the
// api fetches what passes, through its own guards, and the page asks only for a certificate that names an address.
import * as asn1js from 'asn1js';
import * as pkijs from 'pkijs';

const AUTHORITY_INFORMATION_ACCESS = '1.3.6.1.5.5.7.1.1';
const OCSP_METHOD = '1.3.6.1.5.5.7.48.1';
const CRL_DISTRIBUTION_POINTS = '2.5.29.31';
/** A general name's tag for an address (uniformResourceIdentifier). */
const URI = 6;

/** The kind of revocation data asked for. */
export type RevocationKind = 'ocsp' | 'crl';

/** The addresses a certificate names, http or https alone. */
export type RevocationAddresses = {
  readonly ocsp: readonly string[];
  readonly crl: readonly string[];
};

/** A certificate read from DER, or null where the bytes are not one certificate and nothing else. */
export function certificateOf(der: Uint8Array): pkijs.Certificate | null {
  try {
    const parsed = asn1js.fromBER(der.slice().buffer);
    if (parsed.offset !== der.length) return null;
    return new pkijs.Certificate({ schema: parsed.result });
  } catch {
    return null;
  }
}

const isWebAddress = (value: unknown): value is string => {
  if (typeof value !== 'string') return false;
  try {
    const url = new URL(value);
    return url.protocol === 'http:' || url.protocol === 'https:';
  } catch {
    return false;
  }
};

const addressesOf = (names: readonly pkijs.GeneralName[] | undefined): string[] =>
  (names ?? []).flatMap((name) =>
    name.type === URI && isWebAddress(name.value) ? [name.value] : [],
  );

/** The extension's value as its own schema reads it; null where it does not read. */
function parsedExtension<T>(
  certificate: pkijs.Certificate,
  id: string,
  read: (schema: asn1js.AsnType) => T,
): T | null {
  const extension = certificate.extensions?.find((each) => each.extnID === id);
  if (!extension) return null;
  try {
    const parsed = asn1js.fromBER(extension.extnValue.valueBlock.valueHexView.slice().buffer);
    return parsed.offset === -1 ? null : read(parsed.result);
  } catch {
    return null;
  }
}

/** The OCSP responders and CRL distribution points `der` names; null where it is not a certificate. */
export function revocationAddresses(der: Uint8Array): RevocationAddresses | null {
  const certificate = certificateOf(der);
  if (!certificate) return null;
  const access = parsedExtension(
    certificate,
    AUTHORITY_INFORMATION_ACCESS,
    (schema) => new pkijs.InfoAccess({ schema }),
  );
  const points = parsedExtension(
    certificate,
    CRL_DISTRIBUTION_POINTS,
    (schema) => new pkijs.CRLDistributionPoints({ schema }),
  );
  return {
    ocsp: addressesOf(
      access?.accessDescriptions
        .filter((each) => each.accessMethod === OCSP_METHOD)
        .map((each) => each.accessLocation),
    ),
    crl: (points?.distributionPoints ?? []).flatMap((point) =>
      Array.isArray(point.distributionPoint) ? addressesOf(point.distributionPoint) : [],
    ),
  };
}

/** The OCSP request for `certificate`, issued by `issuer`, in DER; null where either is not a certificate. */
export async function ocspRequestOf(
  certificate: Uint8Array,
  issuer: Uint8Array,
): Promise<Uint8Array<ArrayBuffer> | null> {
  const held = certificateOf(certificate);
  const issuing = certificateOf(issuer);
  if (!held || !issuing) return null;
  const request = new pkijs.OCSPRequest();
  await request.createForCertificate(held, { hashAlgorithm: 'SHA-1', issuerCertificate: issuing });
  return new Uint8Array(request.toSchema(true).toBER(false));
}

/** Whether `bytes` begin as DER's SEQUENCE does: an OCSP reply and a CRL both do. */
export const looksDer = (bytes: Uint8Array): boolean => bytes.length > 1 && bytes[0] === 0x30;
