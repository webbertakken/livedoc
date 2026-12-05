// signing.md "Verification information when signing": with the time stamp, the signing asks the revocation relay for
// each certificate that names an address (never fetching an issuer itself) and writes a DSS as the revision after the
// signature's (B-LT), intact, sound to qpdf and poppler, and judged by the room; where no issuer answers, it is B-T and
// no DSS is written. "Its dialog": a time stamp alone takes the authority's verification information alike.
import { execFileSync } from 'node:child_process';
import { mkdtempSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { readerWasm, testPki, testTimeStampAuthority, textPdf } from '../testing/fixtures';
import { signWithCertificate, timeStampDocument } from './certificate-signing';
import { checkSignatures } from './check-signature';
import { PdfReader, startReader } from './reader';
import { judgeSignatureTail } from './signature-tail';

const NOW = new Date(Date.UTC(2026, 11, 4, 17, 20));
const STAMPS = 'https://docs.example/api/pdf/time-stamp';
const REVOCATION = 'https://docs.example/api/pdf/revocation';

afterEach(() => vi.restoreAllMocks());

/** What poppler says of a file, or null where it is not installed. */
function pdfsig(bytes: Uint8Array): string | null {
  const file = join(mkdtempSync(join(tmpdir(), 'pdf-verification-')), 'signed.pdf');
  writeFileSync(file, bytes);
  try {
    execFileSync('qpdf', ['--check', file], { stdio: 'pipe' });
    return execFileSync('pdfsig', ['-nocert', file], { encoding: 'utf8' });
  } catch (error) {
    if ((error as NodeJS.ErrnoException).code === 'ENOENT') return null;
    throw error;
  }
}

const text = (bytes: Uint8Array) => new TextDecoder('latin1').decode(bytes);
const revisions = (bytes: Uint8Array) => text(bytes).match(/%%EOF/g)?.length ?? 0;

async function intact(bytes: Uint8Array<ArrayBuffer>, count: number) {
  const reader = new PdfReader(await startReader(readerWasm()));
  reader.open(bytes);
  const held = reader.signatures();
  reader.close();
  return checkSignatures(held, bytes, count);
}

describe('verification information when signing', () => {
  it('asks the relay for each certificate naming an address and writes a DSS after the signature (B-LT)', async () => {
    const pki = await testPki();
    const relay = pki.relay();
    const web = vi.spyOn(globalThis, 'fetch');
    const stored = await textPdf(1);
    const signed = await signWithCertificate(stored, pki.signer, {
      now: NOW,
      timeStamp: { url: STAMPS, fetch: pki.authority.fetch },
      verification: { url: REVOCATION, headers: { 'X-Owner-Id': 'ada' }, fetch: relay.fetch },
    });
    if (!signed.ok) throw new Error(signed.reason);

    expect(signed.level).toBe('B-LT');
    // The signer's and the authority's: each answered by OCSP, so no CRL is asked for.
    expect(signed.verification).toEqual({ ocsp: 2, crls: 0, missing: 0 });
    expect(relay.asked).toEqual({ ocsp: 2, crl: 0 });
    expect(web).not.toHaveBeenCalled();
    expect(text(signed.bytes)).toContain('/DSS');
    expect(revisions(signed.bytes) - revisions(stored)).toBe(2);
    expect(await intact(signed.bytes, 1)).toEqual(['intact']);
    const said = pdfsig(signed.bytes);
    if (said !== null) expect(said).toContain('Signature Validation: Signature is Valid.');
    expect(await judgeSignatureTail(stored, signed.bytes.subarray(stored.length))).toEqual({
      ok: true,
    });
  });

  it('takes a CRL where the OCSP responder does not answer', async () => {
    const pki = await testPki();
    const relay = pki.relay({ ocsp: false });
    const signed = await signWithCertificate(await textPdf(1), pki.signer, {
      now: NOW,
      timeStamp: { url: STAMPS, fetch: pki.authority.fetch },
      verification: { url: REVOCATION, fetch: relay.fetch },
    });
    if (!signed.ok) throw new Error(signed.reason);
    expect(signed.level).toBe('B-LT');
    expect(signed.verification).toMatchObject({ ocsp: 0, crls: 2 });
  });

  it('signs at B-T with no DSS where no issuer answers', async () => {
    const pki = await testPki();
    const relay = pki.relay({ ocsp: false, crl: false });
    const stored = await textPdf(1);
    const signed = await signWithCertificate(stored, pki.signer, {
      now: NOW,
      timeStamp: { url: STAMPS, fetch: pki.authority.fetch },
      verification: { url: REVOCATION, fetch: relay.fetch },
    });
    if (!signed.ok) throw new Error(signed.reason);
    expect(signed.level).toBe('B-T');
    expect(signed.verification).toEqual({ ocsp: 0, crls: 0, missing: 2 });
    expect(text(signed.bytes)).not.toContain('/DSS');
    expect(revisions(signed.bytes) - revisions(stored)).toBe(1);
    expect(await intact(signed.bytes, 1)).toEqual(['intact']);
    expect(await judgeSignatureTail(stored, signed.bytes.subarray(stored.length))).toEqual({
      ok: true,
    });
  });

  it('asks nothing for certificates that name no address', async () => {
    const pki = await testPki();
    const relay = pki.relay();
    const authority = await testTimeStampAuthority();
    const signed = await signWithCertificate(await textPdf(1), pki.signer, {
      now: NOW,
      timeStamp: { url: STAMPS, fetch: authority.fetch },
      verification: { url: REVOCATION, fetch: relay.fetch },
    });
    if (!signed.ok) throw new Error(signed.reason);
    // The signer names its addresses; the self-signed authority names none, so only the signer is asked for.
    expect(relay.asked).toEqual({ ocsp: 1, crl: 0 });
    expect(signed.level).toBe('B-LT');
  });

  it('is not gathered without a time stamp', async () => {
    const pki = await testPki();
    const relay = pki.relay();
    const signed = await signWithCertificate(await textPdf(1), pki.signer, {
      now: NOW,
      verification: { url: REVOCATION, fetch: relay.fetch },
    });
    if (!signed.ok) throw new Error(signed.reason);
    expect(signed.level).toBe('B-B');
    expect(relay.asked).toEqual({ ocsp: 0, crl: 0 });
  });
});

describe('verification information with a time stamp alone', () => {
  it("writes the authority's verification information after the time stamp", async () => {
    const pki = await testPki();
    const relay = pki.relay();
    const stored = await textPdf(1);
    const stamped = await timeStampDocument(
      stored,
      { url: STAMPS, fetch: pki.authority.fetch },
      { verification: { url: REVOCATION, fetch: relay.fetch } },
    );
    if (!stamped.ok) throw new Error(stamped.reason);
    expect(stamped.verification).toEqual({ ocsp: 1, crls: 0, missing: 0 });
    expect(text(stamped.bytes)).toContain('/DSS');
    expect(await intact(stamped.bytes, 1)).toEqual(['intact']);
    expect(await judgeSignatureTail(stored, stamped.bytes.subarray(stored.length))).toEqual({
      ok: true,
    });
  });

  it('adds none where the authority names no address', async () => {
    const authority = await testTimeStampAuthority();
    const relay = (await testPki()).relay();
    const stored = await textPdf(1);
    const stamped = await timeStampDocument(
      stored,
      { url: STAMPS, fetch: authority.fetch },
      { verification: { url: REVOCATION, fetch: relay.fetch } },
    );
    if (!stamped.ok) throw new Error(stamped.reason);
    expect(stamped.verification).toEqual({ ocsp: 0, crls: 0, missing: 0 });
    expect(text(stamped.bytes)).not.toContain('/DSS');
  });
});
