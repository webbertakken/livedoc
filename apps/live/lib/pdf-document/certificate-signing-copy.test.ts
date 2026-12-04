// docs/specs/035-pdf-documents/signing.md "Certificate signatures" and "Errors": the dialog's words, dates in en-GB.
import { describe, expect, it } from 'vitest';
import type { SignerCertificate } from '@livedoc/pdf-documents';
import {
  appearanceLines,
  CHOOSE_CERTIFICATE_FILE,
  certificateNamed,
  certificateRefusalCopy,
  computerTime,
  NO_NAME,
} from './certificate-signing-copy';

const ADA: SignerCertificate = {
  name: 'Ada Lovelace',
  organisation: 'Analytical Engines',
  issuer: 'Analytical Engines CA',
  validFrom: new Date(2026, 4, 3, 12).getTime(),
  validTo: new Date(2036, 0, 1, 12).getTime(),
  serial: '1000',
};

describe('certificate signing copy', () => {
  it('names the certificate, its issuer and when it expires', () => {
    expect(certificateNamed(ADA)).toBe(
      'Ada Lovelace, issued by Analytical Engines CA, expires 1 January 2036',
    );
    expect(certificateNamed({ ...ADA, name: '', issuer: '' })).toBe(
      `${NO_NAME}, issued by ${NO_NAME}, expires 1 January 2036`,
    );
  });

  it("says this computer's time to the minute", () => {
    expect(computerTime(new Date(2026, 11, 4, 17, 20, 59))).toBe(
      'Time from this computer: 4 December 2026, 17:20',
    );
    expect(computerTime(new Date(2026, 11, 4, 7, 5))).toBe(
      'Time from this computer: 4 December 2026, 07:05',
    );
  });

  it('says each refusal of a certificate file, with its date where it has one', () => {
    expect(certificateRefusalCopy({ ok: false, reason: 'wrong_password' })).toBe(
      "That password didn't open this certificate file.",
    );
    expect(certificateRefusalCopy({ ok: false, reason: 'not_a_certificate_file' })).toBe(
      CHOOSE_CERTIFICATE_FILE,
    );
    expect(certificateRefusalCopy({ ok: false, reason: 'expired', certificate: ADA })).toBe(
      'This certificate expired on 1 January 2036.',
    );
    expect(certificateRefusalCopy({ ok: false, reason: 'not_yet_valid', certificate: ADA })).toBe(
      'This certificate is valid from 3 May 2026.',
    );
    expect(certificateRefusalCopy({ ok: false, reason: 'not_for_signing', certificate: ADA })).toBe(
      "This certificate isn't meant for signing documents.",
    );
  });
});

describe('a visible signature’s lines', () => {
  const NOW = new Date(2026, 11, 4, 17, 20);

  it('says who signed and when, by this computer’s clock and zone, then the reason and place given', () => {
    const [signed, when, ...rest] = appearanceLines(
      ADA,
      { reason: ' I approve ', place: 'London' },
      NOW,
    );
    expect(signed).toBe('Signed by Ada Lovelace');
    expect(when).toMatch(/^4 December 2026, 17:20 \S+$/);
    expect(rest).toEqual(['Reason: I approve', 'Place: London']);
  });

  it('leaves out a reason and a place not given, and names a nameless certificate', () => {
    expect(appearanceLines({ ...ADA, name: '' }, { reason: '  ', place: '' }, NOW)).toEqual([
      `Signed by ${NO_NAME}`,
      expect.stringMatching(/^4 December 2026, 17:20/),
    ]);
  });
});
