// signing.md "Certified files": Certify writes the choice with the signature, its DocMDP reference naming what it
// allows and the catalogue's `Perms` naming the signature; the file reads back certified and intact, by LiveDoc and by
// poppler; a file signed already is not certified; the room judges a certifying signature as more than a signature.
import { execFileSync } from 'node:child_process';
import { mkdtempSync, readFileSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { beforeAll, describe, expect, it } from 'vitest';
import { fileCertification, type Certification } from '../file-signature';
import { formPdf, readerWasm, signedPdf, textPdf } from '../testing/fixtures';
import { readCertificateFile, signWithCertificate } from './certificate-signing';
import { createPdfEngine } from './index';
import { judgeSignatureTail } from './signature-tail';

type Signer = Extract<Awaited<ReturnType<typeof readCertificateFile>>, { ok: true }>['signer'];

const NOW = new Date(Date.UTC(2026, 11, 4, 17, 20));
let signer: Signer;

beforeAll(async () => {
  const here = dirname(fileURLToPath(import.meta.url));
  const file = new Uint8Array(readFileSync(join(here, '../testing/certificates/signer.p12')));
  const read = await readCertificateFile(file, 'livedoc', NOW);
  if (!read.ok) throw new Error(read.reason);
  signer = read.signer;
});

async function certified(stored: Uint8Array<ArrayBuffer>, certify: Certification, lock = false) {
  const made = await signWithCertificate(stored, signer, { now: NOW, certify, lock });
  if (!made.ok) throw new Error(made.reason);
  return made.bytes;
}

/** What poppler says of the file; null where it is not installed. */
function pdfsig(bytes: Uint8Array): string | null {
  const file = join(mkdtempSync(join(tmpdir(), 'pdf-certify-')), 'certified.pdf');
  writeFileSync(file, bytes);
  try {
    return execFileSync('pdfsig', ['-nocert', file], { encoding: 'utf8' });
  } catch (error) {
    if ((error as NodeJS.ErrnoException).code === 'ENOENT') return null;
    throw error;
  }
}

describe('Certify', () => {
  it.each([
    ['no-changes', 1],
    ['fields', 2],
    ['fields-and-marks', 3],
  ] as const)(
    'writes %s as DocMDP permission %i, read back certified and intact',
    async (certify, p) => {
      const stored = await textPdf(1);
      const signed = await certified(stored, certify);
      const tail = new TextDecoder('latin1').decode(signed.subarray(stored.length));
      expect(tail).toContain('/TransformMethod /DocMDP');
      expect(tail).toContain(`/P ${p}`);
      expect(tail).toMatch(/\/Perms <<\s*\/DocMDP \d+ 0 R/);
      const engine = await createPdfEngine({ wasm: readerWasm() });
      await engine.open(signed);
      const signatures = await engine.signatures();
      expect(signatures.map((signature) => [signature.certifies, signature.check])).toEqual([
        [certify, 'intact'],
      ]);
      expect(fileCertification(signatures)).toBe(certify);
      const said = pdfsig(signed);
      if (said !== null) expect(said).toContain('Signature Validation: Signature is Valid.');
    },
  );

  it('certifies and locks the fields with one signature, both references written', async () => {
    const stored = formPdf();
    const signed = await certified(stored, 'fields', true);
    const tail = new TextDecoder('latin1').decode(signed.subarray(stored.length));
    expect(tail).toContain('/TransformMethod /DocMDP');
    expect(tail).toContain('/TransformMethod /FieldMDP');
    expect(tail).toContain('/SigFieldLock');
  });

  it('is refused as a signing that could not be made on a file signed already', async () => {
    const made = await signWithCertificate(await signedPdf(), signer, {
      now: NOW,
      certify: 'fields',
    });
    expect(made).toEqual({ ok: false, reason: 'failed' });
  });

  it('is judged by the room as more than a signature, where a plain one is not', async () => {
    const stored = await textPdf(1);
    const plain = await signWithCertificate(stored, signer, { now: NOW });
    if (!plain.ok) throw new Error(plain.reason);
    expect(await judgeSignatureTail(stored, plain.bytes.subarray(stored.length))).toEqual({
      ok: true,
    });
    const signed = await certified(stored, 'fields-and-marks');
    expect((await judgeSignatureTail(stored, signed.subarray(stored.length))).ok).toBe(false);
  });
});
