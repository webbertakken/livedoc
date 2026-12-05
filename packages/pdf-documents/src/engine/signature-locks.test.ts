// signing.md "Certified files": a field a signature locked reads as read-only; a lock names every field, the fields
// it lists, or every field but those; an unsigned field's lock takes hold only once it is signed.
import { readFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { beforeAll, describe, expect, it } from 'vitest';
import { formPdf, rawPdf, readerWasm } from '../testing/fixtures';
import { readCertificateFile, signWithCertificate } from './certificate-signing';
import { createPdfEngine } from './index';
import { lockedBy, withLocks } from './signature-locks';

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

/** One page, two text fields "a" and "b", and a signature field signed by hand carrying `lock`. */
const lockedPdf = (lock: string, signed = true) =>
  rawPdf([
    '<< /Type /Catalog /Pages 2 0 R /AcroForm << /Fields [4 0 R 5 0 R 6 0 R] /SigFlags 3 >> >>',
    '<< /Type /Pages /Kids [3 0 R] /Count 1 >>',
    '<< /Type /Page /Parent 2 0 R /MediaBox [0 0 612 792] /Annots [4 0 R 5 0 R 6 0 R] >>',
    '<< /Type /Annot /Subtype /Widget /FT /Tx /T (a) /Rect [72 700 272 720] /P 3 0 R /V (one) >>',
    '<< /Type /Annot /Subtype /Widget /FT /Tx /T (b) /Rect [72 660 272 680] /P 3 0 R /V (two) >>',
    `<< /Type /Annot /Subtype /Widget /FT /Sig /T (sig) /Rect [0 0 0 0] /P 3 0 R ${signed ? '/V 7 0 R' : ''} /Lock << /Type /SigFieldLock ${lock} >> >>`,
    '<< /Type /Sig /Filter /Adobe.PPKLite /SubFilter /adbe.pkcs7.detached /ByteRange [0 10 20 30] /Contents <00> >>',
  ]);

async function readOnly(bytes: Uint8Array<ArrayBuffer>): Promise<Record<string, boolean>> {
  const engine = await createPdfEngine({ wasm: readerWasm() });
  await engine.open(bytes);
  const fields = await engine.fields(0);
  return Object.fromEntries(
    fields.filter((field) => field.type === 'text').map((field) => [field.name, field.readOnly]),
  );
}

describe('a field a signature locked', () => {
  it('reads as read-only where the lock names every field', async () => {
    expect(await readOnly(lockedPdf('/Action /All'))).toEqual({ a: true, b: true });
  });

  it('reads as read-only where the lock lists it, and not where it does not', async () => {
    expect(await readOnly(lockedPdf('/Action /Include /Fields [(a)]'))).toEqual({
      a: true,
      b: false,
    });
  });

  it('reads as read-only where the lock names every field but those it lists', async () => {
    expect(await readOnly(lockedPdf('/Action /Exclude /Fields [(a)]'))).toEqual({
      a: false,
      b: true,
    });
  });

  it('locks nothing while its signature field is unsigned', async () => {
    expect(await readOnly(lockedPdf('/Action /All', false))).toEqual({ a: false, b: false });
  });

  it('locks every field after Lock after signing', async () => {
    const signed = await signWithCertificate(formPdf(), signer, { now: NOW, lock: true });
    if (!signed.ok) throw new Error(signed.reason);
    const engine = await createPdfEngine({ wasm: readerWasm() });
    await engine.open(signed.bytes);
    const city = (await engine.fields(0)).find((field) => field.name === 'applicant.city');
    expect(city?.readOnly).toBe(true);
  });
});

describe('lockedBy and withLocks', () => {
  it('lock nothing where there is no lock, and leave a signature field as it reads', () => {
    const fields = [
      { name: 'a', type: 'text', readOnly: false },
      { name: 'sig', type: 'signature', readOnly: false },
    ];
    expect(withLocks(fields, [])).toBe(fields);
    expect(withLocks(fields, [{ kind: 'all' }]).map((field) => field.readOnly)).toEqual([
      true,
      false,
    ]);
    expect(lockedBy([], 'a')).toBe(false);
  });
});
