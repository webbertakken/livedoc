// A time stamp authority for tests (docs/specs/035-pdf-documents/signing.md "A time stamp"): made at run time,
// its key and its self-signed certificate ("Test Time Stamps", its key usage time stamping alone) never written to a
// file, trusted by nothing. It answers an RFC 3161 query with a granted reply: a token over the query's imprint, at the
// time given, signed as an authority signs.
import * as asn1js from 'asn1js';
import * as pkijs from 'pkijs';

/** The common name of the test authority's certificate, as the panel names it. */
export const TEST_TIME_STAMP_AUTHORITY = 'Test Time Stamps';

const COMMON_NAME = '2.5.4.3';
const TIME_STAMPING = '1.3.6.1.5.5.7.3.8';
const EXTENDED_KEY_USAGE = '2.5.29.37';
const TST_INFO = '1.2.840.113549.1.9.16.1.4';
const SIGNED_DATA = '1.2.840.113549.1.7.2';
const CONTENT_TYPE = '1.2.840.113549.1.9.3';
const MESSAGE_DIGEST = '1.2.840.113549.1.9.4';
const POLICY = '1.3.6.1.4.1.99999.1';
const ALGORITHM = { name: 'RSASSA-PKCS1-v1_5', hash: 'SHA-256' } as const;

export type TestTimeStampAuthority = {
  /** The reply to a time stamp query, made at `at`; the imprint may be spoilt to make a token that does not check. */
  readonly answer: (
    query: Uint8Array,
    options?: { at?: Date; spoilImprint?: boolean },
  ) => Promise<Uint8Array<ArrayBuffer>>;
  /** A `fetch` that answers every POST as the authority does, as a relay would hand it on. */
  readonly fetch: typeof globalThis.fetch;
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

/** What an authority's certificate says of it: anybody may write any of it. */
export type TestAuthorityCertificate = {
  readonly name?: string;
  /** What its key is for; null for a certificate that does not say. */
  readonly purposes?: readonly string[] | null;
  readonly validTo?: Date;
};

/** An authority whose certificate, made here and issued by itself, says of it what is given. */
export async function makeTimeStampAuthority({
  name = TEST_TIME_STAMP_AUTHORITY,
  purposes = [TIME_STAMPING],
  validTo = new Date(Date.UTC(2076, 0, 1)),
}: TestAuthorityCertificate = {}): Promise<TestTimeStampAuthority> {
  const keys = await crypto.subtle.generateKey(
    { ...ALGORITHM, modulusLength: 2048, publicExponent: new Uint8Array([1, 0, 1]) },
    true,
    ['sign', 'verify'],
  );
  // Some libraries' types answer a key or a pair: an RSA key is always a pair.
  if (!('privateKey' in keys)) throw new Error('no key pair');
  const certificate = new pkijs.Certificate();
  certificate.version = 2;
  certificate.serialNumber = new asn1js.Integer({ value: 4242 });
  certificate.issuer = named(name);
  certificate.subject = named(name);
  certificate.notBefore.value = new Date(Date.UTC(2026, 0, 1));
  certificate.notAfter = new pkijs.Time({ type: 1, value: validTo });
  if (purposes) {
    const usage = new pkijs.ExtKeyUsage({ keyPurposes: [...purposes] });
    certificate.extensions = [
      new pkijs.Extension({
        extnID: EXTENDED_KEY_USAGE,
        critical: true,
        extnValue: usage.toSchema().toBER(false),
        parsedValue: usage,
      }),
    ];
  }
  await certificate.subjectPublicKeyInfo.importKey(keys.publicKey);
  await certificate.sign(keys.privateKey, 'SHA-256');
  return answeringAuthority(certificate, keys.privateKey);
}

/** An authority answering as `certificate`, its key `privateKey`: the test one, or one a test PKI issued. */
export function answeringAuthority(
  certificate: pkijs.Certificate,
  privateKey: CryptoKey,
  chain: readonly pkijs.Certificate[] = [],
): TestTimeStampAuthority {
  let serial = 1;
  const answer: TestTimeStampAuthority['answer'] = async (query, options = {}) => {
    const request = new pkijs.TimeStampReq({
      schema: asn1js.fromBER(query.slice().buffer).result,
    });
    const imprint = request.messageImprint;
    if (options.spoilImprint) {
      const hashed = new Uint8Array(imprint.hashedMessage.valueBlock.valueHexView);
      hashed[0] = hashed[0]! ^ 0xff;
      imprint.hashedMessage = new asn1js.OctetString({ valueHex: hashed.buffer });
    }
    const info = new pkijs.TSTInfo({
      version: 1,
      policy: POLICY,
      messageImprint: imprint,
      serialNumber: new asn1js.Integer({ value: serial++ }),
      genTime: options.at ?? new Date(),
      ...(request.nonce ? { nonce: request.nonce } : {}),
    });
    const content = info.toSchema().toBER(false);
    const data = new pkijs.SignedData({
      version: 3,
      encapContentInfo: new pkijs.EncapsulatedContentInfo({
        eContentType: TST_INFO,
        eContent: new asn1js.OctetString({ valueHex: content }),
      }),
      signerInfos: [
        new pkijs.SignerInfo({
          version: 1,
          sid: new pkijs.IssuerAndSerialNumber({
            issuer: certificate.issuer,
            serialNumber: certificate.serialNumber,
          }),
          signedAttrs: new pkijs.SignedAndUnsignedAttributes({
            type: 0,
            attributes: [
              new pkijs.Attribute({
                type: CONTENT_TYPE,
                values: [new asn1js.ObjectIdentifier({ value: TST_INFO })],
              }),
              new pkijs.Attribute({
                type: MESSAGE_DIGEST,
                values: [
                  new asn1js.OctetString({
                    valueHex: await crypto.subtle.digest('SHA-256', content),
                  }),
                ],
              }),
            ],
          }),
        }),
      ],
      certificates: [certificate, ...chain],
    });
    await data.sign(privateKey, 0, 'SHA-256');
    const reply = new pkijs.TimeStampResp({
      status: new pkijs.PKIStatusInfo({ status: pkijs.PKIStatus.granted }),
      timeStampToken: new pkijs.ContentInfo({
        contentType: SIGNED_DATA,
        content: data.toSchema(true),
      }),
    });
    return new Uint8Array(reply.toSchema().toBER(false));
  };

  const answering: typeof globalThis.fetch = async (_input, init) => {
    const body = new Uint8Array(await new Response(init?.body ?? null).arrayBuffer());
    return new Response(await answer(body), {
      status: 200,
      headers: { 'Content-Type': 'application/timestamp-reply' },
    });
  };
  return { answer, fetch: answering };
}

let made: Promise<TestTimeStampAuthority> | null = null;

/** The test authority, made once a process. */
export const testTimeStampAuthority = (): Promise<TestTimeStampAuthority> =>
  (made ??= makeTimeStampAuthority());

/** A well-formed time stamp query over a SHA-256 digest of `fill` bytes, as the engine's relay client sends one. */
export function testTimeStampQuery(fill = 7): Uint8Array<ArrayBuffer> {
  const request = new pkijs.TimeStampReq({
    version: 1,
    messageImprint: new pkijs.MessageImprint({
      hashAlgorithm: new pkijs.AlgorithmIdentifier({ algorithmId: '2.16.840.1.101.3.4.2.1' }),
      hashedMessage: new asn1js.OctetString({ valueHex: new Uint8Array(32).fill(fill).buffer }),
    }),
    certReq: true,
  });
  return new Uint8Array(request.toSchema().toBER(false));
}
