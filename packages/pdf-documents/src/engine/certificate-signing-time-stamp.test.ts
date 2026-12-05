// signing.md "A trusted time stamp": signed with the authority's time stamp over the signature's value (B-T), through
// the relay's address with the headers given; the file intact, sound to qpdf and poppler, and judged a signature and
// nothing else by the room. An authority that does not answer refuses the signing as `no_answer`, never B-B unasked.
import { execFileSync } from 'node:child_process';
import { mkdtempSync, readFileSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { beforeAll, describe, expect, it, vi } from 'vitest';
import { readerWasm, testTimeStampAuthority, textPdf } from '../testing/fixtures';
import { readCertificateFile, signWithCertificate } from './certificate-signing';
import { checkSignatures } from './check-signature';
import { PdfReader, startReader } from './reader';
import { judgeSignatureTail } from './signature-tail';

type Signer = Extract<Awaited<ReturnType<typeof readCertificateFile>>, { ok: true }>['signer'];

const NOW = new Date(Date.UTC(2026, 11, 4, 17, 20));
const RELAY = 'https://docs.example/api/pdf/time-stamp';
let signer: Signer;

beforeAll(async () => {
  const file = new Uint8Array(
    readFileSync(new URL('../testing/certificates/signer.p12', import.meta.url)),
  );
  const read = await readCertificateFile(file, 'livedoc', NOW);
  if (!read.ok) throw new Error(read.reason);
  signer = read.signer;
});

/** What poppler says of a file, or null where it is not installed. */
function pdfsig(bytes: Uint8Array): string | null {
  const file = join(mkdtempSync(join(tmpdir(), 'pdf-time-stamp-')), 'signed.pdf');
  writeFileSync(file, bytes);
  try {
    execFileSync('qpdf', ['--check', file], { stdio: 'pipe' });
    return execFileSync('pdfsig', ['-nocert', file], { encoding: 'utf8' });
  } catch (error) {
    if ((error as NodeJS.ErrnoException).code === 'ENOENT') return null;
    throw error;
  }
}

describe('signing with a trusted time stamp', () => {
  it('asks the relay with the headers given, and signs at B-T, intact and judged a signature', async () => {
    const authority = await testTimeStampAuthority();
    const fetch = vi.fn(authority.fetch);
    const stored = await textPdf(1);
    const signed = await signWithCertificate(stored, signer, {
      now: NOW,
      timeStamp: { url: RELAY, headers: { 'X-Owner-Id': 'ada' }, fetch },
    });
    if (!signed.ok) throw new Error(signed.reason);

    const [url, init] = fetch.mock.calls[0]!;
    expect(url).toBe(RELAY);
    expect(new Headers(init?.headers).get('X-Owner-Id')).toBe('ada');
    expect(new Headers(init?.headers).get('Content-Type')).toBe('application/timestamp-query');
    const reader = new PdfReader(await startReader(readerWasm()));
    reader.open(signed.bytes);
    const held = reader.signatures();
    reader.close();
    expect(await checkSignatures(held, signed.bytes, 1)).toEqual(['intact']);
    const said = pdfsig(signed.bytes);
    if (said !== null) expect(said).toContain('Signature Validation: Signature is Valid.');
    expect(await judgeSignatureTail(stored, signed.bytes.subarray(stored.length))).toEqual({
      ok: true,
    });
  });

  it('refuses as no_answer where the authority does not answer', async () => {
    const stored = await textPdf(1);
    const failing = vi.fn(async () => new Response('busy', { status: 502 }));
    expect(
      await signWithCertificate(stored, signer, {
        now: NOW,
        timeStamp: { url: RELAY, fetch: failing },
      }),
    ).toEqual({ ok: false, reason: 'no_answer' });
    expect(failing).toHaveBeenCalled();
  });
});
