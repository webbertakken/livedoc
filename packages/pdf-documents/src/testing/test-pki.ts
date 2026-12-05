// A small PKI for tests (docs/specs/035-pdf-documents/signing.md "Verification information when signing"): made at
// run time, no key ever written to a file, trusted by nothing. A root ("Test Root CA") issues a signer ("Test PKI
// Signer") and a time stamp authority ("Test PKI Time Stamps"), each naming an OCSP responder and a CRL distribution
// point; the root answers both, "good" and an empty list. Its `relay` answers the page's revocation relay as the api
// would, counting what it was asked.
import { CryptoKeySigner, type Signer } from '@libpdf/core';
import * as asn1js from 'asn1js';
import * as pkijs from 'pkijs';
import { answeringAuthority, type TestTimeStampAuthority } from './time-stamps';

export const TEST_PKI_SIGNER = 'Test PKI Signer';
export const TEST_PKI_TIME_STAMPS = 'Test PKI Time Stamps';
/** The addresses the issued certificates name: never fetched, only answered by the relay's stand-in. */
export const TEST_PKI_OCSP = 'http://ocsp.pki.test/';
export const TEST_PKI_CRL = 'http://crl.pki.test/root.crl';

const COMMON_NAME = '2.5.4.3';
const ALGORITHM = { name: 'RSASSA-PKCS1-v1_5', hash: 'SHA-256' } as const;
const FROM = new Date(Date.UTC(2025, 0, 1));
const TO = new pkijs.Time({ type: 1, value: new Date(Date.UTC(2076, 0, 1)) });
const OCSP_BASIC = '1.3.6.1.5.5.7.48.1.1';

export type TestPki = {
  /** The root's certificate, and the issued ones', in DER. */
  readonly root: Uint8Array<ArrayBuffer>;
  readonly signerCertificate: Uint8Array<ArrayBuffer>;
  /** The issued signer, its chain the root. */
  readonly signer: Signer;
  /** The issued time stamp authority, its token carrying its own certificate and the root's. */
  readonly authority: TestTimeStampAuthority;
  /** The OCSP reply for a certificate the root issued: "good". */
  readonly ocsp: (certificate: Uint8Array) => Promise<Uint8Array<ArrayBuffer>>;
  /** The root's CRL: nothing revoked. */
  readonly crl: () => Promise<Uint8Array<ArrayBuffer>>;
  /** A certificate the root issues naming the addresses given (any text), in DER: for the relay's refusals. */
  readonly issue: (addresses: { ocsp?: string; crl?: string }) => Promise<Uint8Array<ArrayBuffer>>;
  /**
   * A `fetch` answering the revocation relay as the api does: `answer` says which kinds are answered (both at first);
   * one not answered is a 502. Every ask is counted by kind.
   */
  readonly relay: (answer?: { ocsp?: boolean; crl?: boolean }) => {
    fetch: typeof globalThis.fetch;
    asked: { ocsp: number; crl: number };
  };
};

const named = (name: string) =>
  new pkijs.RelativeDistinguishedNames({
    typesAndValues: [
      new pkijs.AttributeTypeAndValue({
        type: COMMON_NAME,
        value: new asn1js.Utf8String({ value: name }),
      }),
    ],
  });

const extension = (extnID: string, value: { toSchema: () => asn1js.AsnType }, critical = false) =>
  new pkijs.Extension({
    extnID,
    critical,
    extnValue: value.toSchema().toBER(false),
    parsedValue: value,
  });

const bits = (byte: number, unused: number) =>
  new asn1js.BitString({ valueHex: new Uint8Array([byte]).buffer, unusedBits: unused });

const der = (certificate: pkijs.Certificate) =>
  new Uint8Array(certificate.toSchema(true).toBER(false));

async function keyPair(): Promise<CryptoKeyPair> {
  const keys = await crypto.subtle.generateKey(
    { ...ALGORITHM, modulusLength: 2048, publicExponent: new Uint8Array([1, 0, 1]) },
    true,
    ['sign', 'verify'],
  );
  if (!('privateKey' in keys)) throw new Error('no key pair');
  return keys;
}

/** The extensions an issued certificate names its revocation services by. */
function revocationExtensions(
  addresses: { ocsp?: string; crl?: string } = { ocsp: TEST_PKI_OCSP, crl: TEST_PKI_CRL },
): pkijs.Extension[] {
  const made: pkijs.Extension[] = [];
  if (addresses.ocsp) {
    const access = new pkijs.InfoAccess({
      accessDescriptions: [
        new pkijs.AccessDescription({
          accessMethod: '1.3.6.1.5.5.7.48.1',
          accessLocation: new pkijs.GeneralName({ type: 6, value: addresses.ocsp }),
        }),
      ],
    });
    made.push(extension('1.3.6.1.5.5.7.1.1', access));
  }
  if (addresses.crl) {
    const points = new pkijs.CRLDistributionPoints({
      distributionPoints: [
        new pkijs.DistributionPoint({
          distributionPoint: [new pkijs.GeneralName({ type: 6, value: addresses.crl })],
        }),
      ],
    });
    made.push(extension('2.5.29.31', points));
  }
  return made;
}

async function certificate(
  serial: number,
  subject: string,
  issuer: string,
  publicKey: CryptoKey,
  issuerKey: CryptoKey,
  extensions: pkijs.Extension[],
): Promise<pkijs.Certificate> {
  const made = new pkijs.Certificate();
  made.version = 2;
  made.serialNumber = new asn1js.Integer({ value: serial });
  made.issuer = named(issuer);
  made.subject = named(subject);
  made.notBefore.value = FROM;
  made.notAfter = TO;
  made.extensions = extensions;
  await made.subjectPublicKeyInfo.importKey(publicKey);
  await made.sign(issuerKey, 'SHA-256');
  return made;
}

async function makePki(): Promise<TestPki> {
  const [rootKeys, signerKeys, authorityKeys] = await Promise.all([
    keyPair(),
    keyPair(),
    keyPair(),
  ]);
  const ROOT = 'Test Root CA';
  const root = await certificate(1, ROOT, ROOT, rootKeys.publicKey, rootKeys.privateKey, [
    extension('2.5.29.19', new pkijs.BasicConstraints({ cA: true }), true),
    extension('2.5.29.15', { toSchema: () => bits(0x06, 1) }, true),
  ]);
  const signerCertificate = await certificate(
    2,
    TEST_PKI_SIGNER,
    ROOT,
    signerKeys.publicKey,
    rootKeys.privateKey,
    [extension('2.5.29.15', { toSchema: () => bits(0xc0, 6) }, true), ...revocationExtensions()],
  );
  const usage = new pkijs.ExtKeyUsage({ keyPurposes: ['1.3.6.1.5.5.7.3.8'] });
  const authorityCertificate = await certificate(
    3,
    TEST_PKI_TIME_STAMPS,
    ROOT,
    authorityKeys.publicKey,
    rootKeys.privateKey,
    [extension('2.5.29.37', usage, true), ...revocationExtensions()],
  );
  const signer = new CryptoKeySigner(
    signerKeys.privateKey,
    der(signerCertificate),
    'RSA',
    'RSASSA-PKCS1-v1_5',
    [der(root)],
  );

  const ocsp = async (held: Uint8Array) => {
    const read = new pkijs.Certificate({ schema: asn1js.fromBER(held.slice().buffer).result });
    const certID = new pkijs.CertID();
    await certID.createForCertificate(read, { hashAlgorithm: 'SHA-1', issuerCertificate: root });
    const now = new Date();
    const basic = new pkijs.BasicOCSPResponse({
      tbsResponseData: new pkijs.ResponseData({
        responderID: root.subject,
        producedAt: now,
        responses: [
          new pkijs.SingleResponse({
            certID,
            certStatus: new asn1js.Primitive({ idBlock: { tagClass: 3, tagNumber: 0 } }),
            thisUpdate: now,
          }),
        ],
      }),
      certs: [root],
    });
    await basic.sign(rootKeys.privateKey, 'SHA-256');
    const reply = new pkijs.OCSPResponse({
      responseStatus: new asn1js.Enumerated({ value: 0 }),
      responseBytes: new pkijs.ResponseBytes({
        responseType: OCSP_BASIC,
        response: new asn1js.OctetString({ valueHex: basic.toSchema().toBER(false) }),
      }),
    });
    return new Uint8Array(reply.toSchema().toBER(false));
  };

  const crl = async () => {
    const list = new pkijs.CertificateRevocationList({
      version: 1,
      issuer: root.subject,
      thisUpdate: new pkijs.Time({ type: 0, value: new Date() }),
      nextUpdate: TO,
    });
    await list.sign(rootKeys.privateKey, 'SHA-256');
    const schema: unknown = list.toSchema(true);
    if (!(schema instanceof asn1js.Sequence)) throw new Error('no CRL');
    return new Uint8Array(schema.toBER(false));
  };

  const relay: TestPki['relay'] = (answer = {}) => {
    const asked = { ocsp: 0, crl: 0 };
    const fetch: typeof globalThis.fetch = async (_input, init) => {
      const body = JSON.parse(await new Response(init?.body ?? null).text()) as {
        kind: 'ocsp' | 'crl';
        certificate: string;
      };
      asked[body.kind] += 1;
      if (answer[body.kind] === false)
        return Response.json({ error: 'no_answer' }, { status: 502 });
      const held = Uint8Array.from(atob(body.certificate), (c) => c.charCodeAt(0));
      const bytes = body.kind === 'ocsp' ? await ocsp(held) : await crl();
      return new Response(bytes, { status: 200 });
    };
    return { fetch, asked };
  };

  let serial = 100;
  const issue: TestPki['issue'] = async (addresses) =>
    der(
      await certificate(
        (serial += 1),
        TEST_PKI_SIGNER,
        ROOT,
        signerKeys.publicKey,
        rootKeys.privateKey,
        revocationExtensions(addresses),
      ),
    );

  const authority = answeringAuthority(authorityCertificate, authorityKeys.privateKey, [root]);
  return {
    root: der(root),
    signerCertificate: der(signerCertificate),
    signer,
    authority,
    ocsp,
    crl,
    issue,
    relay,
  };
}

let made: Promise<TestPki> | null = null;

/** The test PKI, made once a process. */
export const testPki = (): Promise<TestPki> => (made ??= makePki());
