// signing.md "Verification information after signing", "Its button", "Which signature, and whether a DSS names it":
// the chosen signature's revocation data alone, as one revision after the file, intact and judged by the room; none
// added where no issuer answers; a DSS names a signature by the SHA-1 of its value in its VRI.
import { execFileSync } from 'node:child_process';
import { mkdtempSync, readFileSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { beforeAll, describe, expect, it } from 'vitest';
import { readerWasm, testPki, textPdf, type TestPki } from '../testing/fixtures';
import { readCertificateFile, signWithCertificate } from './certificate-signing';
import { checkSignatures } from './check-signature';
import { namedByDss } from './dss-names';
import { PdfReader, startReader } from './reader';
import { judgeSignatureTail } from './signature-tail';
import { addVerificationInformation } from './verification-after';

const NOW = new Date(Date.UTC(2026, 11, 4, 17, 20));
const STAMPS = 'https://docs.example/api/pdf/time-stamp';
const REVOCATION = 'https://docs.example/api/pdf/revocation';
let pki: TestPki;
let plain: Extract<Awaited<ReturnType<typeof readCertificateFile>>, { ok: true }>['signer'];

beforeAll(async () => {
  pki = await testPki();
  const file = new Uint8Array(
    readFileSync(new URL('../testing/certificates/signer.p12', import.meta.url)),
  );
  const read = await readCertificateFile(file, 'livedoc', NOW);
  if (!read.ok) throw new Error(read.reason);
  plain = read.signer;
});

function pdfsig(bytes: Uint8Array): string | null {
  const file = join(mkdtempSync(join(tmpdir(), 'pdf-verification-after-')), 'signed.pdf');
  writeFileSync(file, bytes);
  try {
    execFileSync('qpdf', ['--check', file], { stdio: 'pipe' });
    return execFileSync('pdfsig', ['-nocert', file], { encoding: 'utf8' });
  } catch (error) {
    if ((error as NodeJS.ErrnoException).code === 'ENOENT') return null;
    throw error;
  }
}

/** Signed at B-T by the PKI's signer and authority, no verification information. */
async function signedBt(bytes?: Uint8Array) {
  const signed = await signWithCertificate(bytes ?? (await textPdf(1)), pki.signer, {
    now: NOW,
    timeStamp: { url: STAMPS, fetch: pki.authority.fetch },
  });
  if (!signed.ok) throw new Error(signed.reason);
  return signed.bytes;
}

async function held(bytes: Uint8Array<ArrayBuffer>) {
  const reader = new PdfReader(await startReader(readerWasm()));
  reader.open(bytes);
  const signatures = reader.signatures();
  reader.close();
  return signatures;
}

describe('addVerificationInformation', () => {
  it("appends the signature's and its time stamp's revocation data in one revision, named by the DSS", async () => {
    const signed = await signedBt();
    const relay = pki.relay();
    expect(
      await namedByDss(
        signed,
        (await held(signed)).map((one) => one.contents),
      ),
    ).toEqual([false]);
    const added = await addVerificationInformation(signed, signed.length, {
      url: REVOCATION,
      fetch: relay.fetch,
    });
    if (!added.ok) throw new Error(added.reason);
    expect(added).toMatchObject({ level: 'verification', verification: { ocsp: 2, crls: 0 } });
    expect(new TextDecoder('latin1').decode(added.bytes)).toContain('/DSS');
    const signatures = await held(added.bytes);
    expect(await checkSignatures(signatures, added.bytes, 1)).toEqual(['intact']);
    expect(
      await namedByDss(
        added.bytes,
        signatures.map((one) => one.contents),
      ),
    ).toEqual([true]);
    const said = pdfsig(added.bytes);
    if (said !== null) expect(said).toContain('Signature Validation: Signature is Valid.');
    expect(await judgeSignatureTail(signed, added.bytes.subarray(signed.length))).toEqual({
      ok: true,
    });
  });

  it('gathers for the chosen signature alone', async () => {
    const first = await signedBt();
    const second = await signWithCertificate(first, plain, { now: NOW });
    if (!second.ok) throw new Error(second.reason);
    const relay = pki.relay();
    const added = await addVerificationInformation(second.bytes, first.length, {
      url: REVOCATION,
      fetch: relay.fetch,
    });
    if (!added.ok) throw new Error(added.reason);
    expect(relay.asked).toEqual({ ocsp: 2, crl: 0 });
    const signatures = await held(added.bytes);
    const named = await namedByDss(
      added.bytes,
      signatures.map((one) => one.contents),
    );
    expect(named.filter(Boolean)).toHaveLength(1);
  });

  it('adds nothing where no issuer answers, and fails for a signature it cannot find', async () => {
    const signed = await signedBt();
    const relay = pki.relay({ ocsp: false, crl: false });
    expect(
      await addVerificationInformation(signed, signed.length, {
        url: REVOCATION,
        fetch: relay.fetch,
      }),
    ).toEqual({ ok: false, reason: 'no_revocation', missing: 2 });
    expect(
      await addVerificationInformation(signed, 12, { url: REVOCATION, fetch: pki.relay().fetch }),
    ).toEqual({ ok: false, reason: 'failed' });
  });
});

describe('namedByDss', () => {
  it('names none in a file with no VRI, or none to name', async () => {
    const file = await textPdf(1);
    expect(await namedByDss(file, [new Uint8Array([1]), null])).toEqual([false, false]);
    expect(await namedByDss(file, [])).toEqual([]);
  });
});
