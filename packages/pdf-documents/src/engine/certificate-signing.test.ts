// signing.md "Certificate signatures": a certificate file read in the browser, its key non-extractable; refused where
// the password is wrong, the file is none, it has expired or is not valid yet, or it is not meant for signing; a file
// signed at B-B as an addition, checked intact, its reason, place and time as given; a file that cannot take an
// addition refused. "Limits": PDF_CERTIFICATE_FILE_MAX_BYTES, PDF_SIGNATURE_FIELD_MAX_CHARS.
import { execFileSync } from 'node:child_process';
import { mkdtempSync, readFileSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { describe, expect, it } from 'vitest';
import { PDF_CERTIFICATE_FILE_MAX_BYTES, PDF_SIGNATURE_FIELD_MAX_CHARS } from '../limits';
import { readerWasm, textPdf } from '../testing/fixtures';
import { readCertificateFile, signWithCertificate } from './certificate-signing';
import { checkSignatures } from './check-signature';
import { PdfReader, startReader } from './reader';

const certificate = (name: string) =>
  new Uint8Array(readFileSync(new URL(`../testing/certificates/${name}.p12`, import.meta.url)));
const NOW = new Date(Date.UTC(2026, 11, 4, 17, 20));
const PASSWORD = 'livedoc';

describe('reading a certificate file', () => {
  it('names whom it is for and who issued it, and keeps its key non-extractable', async () => {
    const read = await readCertificateFile(certificate('signer'), PASSWORD, NOW);
    if (!read.ok) throw new Error(read.reason);
    expect(read.certificate).toMatchObject({
      name: 'Ada Lovelace',
      organisation: 'Analytical Engines',
      issuer: 'Analytical Engines CA',
      validFrom: Date.UTC(2026, 0, 1),
      validTo: Date.UTC(2076, 0, 1),
    });
    const key = (read.signer as unknown as { privateKey: CryptoKey }).privateKey;
    expect(key.extractable).toBe(false);
    await expect(crypto.subtle.exportKey('pkcs8', key)).rejects.toThrow();
  });

  it('refuses a wrong password, a file that is none, and one too large to be one', async () => {
    expect(await readCertificateFile(certificate('signer'), 'wrong', NOW)).toEqual({
      ok: false,
      reason: 'wrong_password',
    });
    const none = new TextEncoder().encode('not a certificate');
    expect(await readCertificateFile(none, PASSWORD, NOW)).toEqual({
      ok: false,
      reason: 'not_a_certificate_file',
    });
    const huge = new Uint8Array(PDF_CERTIFICATE_FILE_MAX_BYTES + 1);
    expect(await readCertificateFile(huge, PASSWORD, NOW)).toMatchObject({
      reason: 'not_a_certificate_file',
    });
    expect(await readCertificateFile(new Uint8Array(), PASSWORD, NOW)).toMatchObject({
      reason: 'not_a_certificate_file',
    });
  });

  it('refuses one expired, one not valid yet and one not meant for signing, saying when', async () => {
    const expired = await readCertificateFile(certificate('expired'), PASSWORD, NOW);
    expect(expired).toMatchObject({ ok: false, reason: 'expired' });
    expect(expired).toMatchObject({ certificate: { validTo: Date.UTC(2020, 11, 31) } });
    const future = await readCertificateFile(certificate('future'), PASSWORD, NOW);
    expect(future).toMatchObject({ ok: false, reason: 'not_yet_valid' });
    expect(future).toMatchObject({ certificate: { validFrom: Date.UTC(2070, 0, 1) } });
    expect(await readCertificateFile(certificate('encipher'), PASSWORD, NOW)).toMatchObject({
      ok: false,
      reason: 'not_for_signing',
    });
  });
});

describe('signing a file', () => {
  it('signs at B-B as an addition, checked intact, with the reason, place and time given', async () => {
    const read = await readCertificateFile(certificate('signer'), PASSWORD, NOW);
    if (!read.ok) throw new Error(read.reason);
    const stored = await textPdf(2);
    const long = 'x'.repeat(PDF_SIGNATURE_FIELD_MAX_CHARS + 10);
    const signed = await signWithCertificate(stored, read.signer, {
      reason: '  I approve  ',
      place: long,
      contact: '   ',
      now: NOW,
    });
    if (!signed.ok) throw new Error(signed.reason);
    expect(signed.bytes.subarray(0, stored.length)).toEqual(stored);
    const added = new TextDecoder('latin1').decode(signed.bytes.subarray(stored.length));
    expect(added).toContain('/SubFilter /ETSI.CAdES.detached');
    expect(added).toContain('/Reason (I approve)');
    expect(added).toContain(`/Location (${'x'.repeat(PDF_SIGNATURE_FIELD_MAX_CHARS)})`);
    expect(added).not.toContain('/ContactInfo');
    expect(added).toContain('/M (D:20261204172000');

    const reader = new PdfReader(await startReader(readerWasm()));
    reader.open(signed.bytes);
    const checks = await checkSignatures(reader.signatures(), signed.bytes, 1);
    reader.close();
    expect(checks).toEqual(['intact']);

    // poppler agrees where it is installed (pdf-tooling: `pdfsig -nocert`).
    const file = join(mkdtempSync(join(tmpdir(), 'pdf-certificate-signing-')), 'signed.pdf');
    writeFileSync(file, signed.bytes);
    let pdfsig = '';
    try {
      pdfsig = execFileSync('pdfsig', ['-nocert', file], { encoding: 'utf8' });
    } catch (error) {
      if ((error as NodeJS.ErrnoException).code !== 'ENOENT') throw error;
    }
    if (pdfsig) expect(pdfsig).toContain('Signature Validation: Signature is Valid.');
  });

  it('refuses bytes that are no PDF', async () => {
    const read = await readCertificateFile(certificate('signer'), PASSWORD, NOW);
    if (!read.ok) throw new Error(read.reason);
    expect(
      await signWithCertificate(new TextEncoder().encode('nope'), read.signer, { now: NOW }),
    ).toEqual({ ok: false, reason: 'failed' });
  });
});
