// docs/specs/035-pdf-documents/signing.md "Certificate signatures" and "Errors": the dialog's words, dates in en-GB.
import { describe, expect, it } from 'vitest';
import {
  PDF_SIGNING_COVER_NAMES,
  type SignerCertificate,
  type SigningCover,
} from '@livedoc/pdf-documents';
import {
  appearanceLines,
  CHOOSE_CERTIFICATE_FILE,
  certificateNamed,
  certificateRefusalCopy,
  computerTime,
  coverLines,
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

// signing.md "Certificate signatures": What it covers.
describe('coverLines', () => {
  const NONE: SigningCover = {
    pages: 3,
    marks: 0,
    fieldValues: 0,
    comments: 0,
    removals: 0,
    turns: 0,
    names: [],
  };

  it('says the pages, and that nothing waits to be written in', () => {
    expect(coverLines(NONE)).toEqual([
      'All 3 pages, as they show now.',
      'No changes wait to be written in.',
    ]);
    expect(coverLines({ ...NONE, pages: 1 })[0]).toBe('The 1 page, as it shows now.');
  });

  it('names each kind of change there is, in order, and who made them', () => {
    expect(
      coverLines({
        ...NONE,
        marks: 2,
        fieldValues: 1,
        comments: 1,
        removals: 1,
        turns: 1,
        names: ['Ada Lovelace', 'Grace Hopper'],
      }),
    ).toEqual([
      'All 3 pages, as they show now.',
      'Written in as it is signed: 2 marks, 1 field value, 1 comment, 1 removal, 1 turned page.',
      'By Ada Lovelace and Grace Hopper.',
    ]);
    expect(
      coverLines({ ...NONE, fieldValues: 2, comments: 3, removals: 2, turns: 2, names: [] }),
    ).toEqual([
      'All 3 pages, as they show now.',
      'Written in as it is signed: 2 field values, 3 comments, 2 removals, 2 turned pages.',
    ]);
    expect(coverLines({ ...NONE, marks: 1, names: ['Ada'] })[1]).toBe(
      'Written in as it is signed: 1 mark.',
    );
  });

  it(`names the first ${PDF_SIGNING_COVER_NAMES}, then how many others`, () => {
    const names = (n: number) => coverLines({ ...NONE, marks: 1, names: NAMES.slice(0, n) })[2];
    expect(names(1)).toBe('By Ada.');
    expect(names(3)).toBe('By Ada, Bo and Cy.');
    expect(names(4)).toBe('By Ada, Bo, Cy and 1 other.');
    expect(names(5)).toBe('By Ada, Bo, Cy and 2 others.');
  });
});

const NAMES = ['Ada', 'Bo', 'Cy', 'Di', 'Ed'];
