// signing.md "The signatures panel": a trusted time stamp is read from the signature's own bytes, and its time shows
// only where its imprint is the digest of the signature's value and its signature verifies against the authority's
// certificate in it; otherwise it can't be checked. A signature with none has none.
import { readFileSync } from 'node:fs';
import { beforeAll, describe, expect, it } from 'vitest';
import {
  readerWasm,
  TEST_TIME_STAMP_AUTHORITY,
  testTimeStampAuthority,
  textPdf,
} from '../testing/fixtures';
import { readCertificateFile, signWithCertificate } from './certificate-signing';
import { PdfReader, startReader } from './reader';
import { makeTimeStampAuthority, type TestAuthorityCertificate } from '../testing/time-stamps';
import { timeStampOf } from './time-stamp-check';

type Signer = Extract<Awaited<ReturnType<typeof readCertificateFile>>, { ok: true }>['signer'];

const NOW = new Date(Date.UTC(2026, 11, 4, 17, 20));
const STAMPED = new Date(Date.UTC(2026, 11, 4, 17, 21, 5));
let signer: Signer;

beforeAll(async () => {
  const file = new Uint8Array(
    readFileSync(new URL('../testing/certificates/signer.p12', import.meta.url)),
  );
  const read = await readCertificateFile(file, 'livedoc', NOW);
  if (!read.ok) throw new Error(read.reason);
  signer = read.signer;
});

/** The signature's bytes of a file signed with the test authority answering as asked. */
async function contentsSigned(
  spoilImprint?: boolean,
  certificate?: TestAuthorityCertificate,
): Promise<Uint8Array> {
  const authority = certificate
    ? await makeTimeStampAuthority(certificate)
    : await testTimeStampAuthority();
  const answering: typeof fetch = async (_url, init) =>
    new Response(
      await authority.answer(new Uint8Array(await new Response(init!.body).arrayBuffer()), {
        at: STAMPED,
        ...(spoilImprint === undefined ? {} : { spoilImprint }),
      }),
      { headers: { 'Content-Type': 'application/timestamp-reply' } },
    );
  const signed = await signWithCertificate(await textPdf(1), signer, {
    now: NOW,
    ...(spoilImprint === undefined ? {} : { timeStamp: { url: 'https://x/', fetch: answering } }),
  });
  if (!signed.ok) throw new Error(signed.reason);
  const reader = new PdfReader(await startReader(readerWasm()));
  reader.open(signed.bytes);
  const [held] = reader.signatures();
  reader.close();
  return held!.contents!;
}

describe('timeStampOf', () => {
  it('reads a checked time stamp: its time and the authority its certificate names', async () => {
    expect(await timeStampOf(await contentsSigned(false))).toEqual({
      checked: true,
      time: STAMPED.getTime(),
      authority: TEST_TIME_STAMP_AUTHORITY,
    });
  });

  it("says a time stamp whose imprint is not the signature's digest can't be checked", async () => {
    expect(await timeStampOf(await contentsSigned(true))).toEqual({ checked: false });
  });

  // signing.md "No time stamp is called trusted": anybody can make a certificate under any name.
  it('reads whom the certificate claims to be, whoever made it', async () => {
    expect(await timeStampOf(await contentsSigned(false, { name: 'DigiCert' }))).toEqual({
      checked: true,
      time: STAMPED.getTime(),
      authority: 'DigiCert',
    });
  });

  it.each([
    ['is not for time stamps', { purposes: ['1.3.6.1.5.5.7.3.4'] }],
    ['does not say what it is for', { purposes: null }],
    ['had expired by that time', { validTo: new Date(STAMPED.getTime() - 1000) }],
  ])('says a time stamp whose certificate %s can’t be checked', async (_what, certificate) => {
    expect(await timeStampOf(await contentsSigned(false, certificate))).toEqual({ checked: false });
  });

  it('finds none in a signature without one, or in bytes that are no signature', async () => {
    expect(await timeStampOf(await contentsSigned())).toBeNull();
    expect(await timeStampOf(Uint8Array.of(1, 2, 3))).toBeNull();
  });
});
