import { describe, expect, it } from 'vitest';
import {
  Mark,
  PageName,
  type FileSignature,
  type PageInfo,
  type SignatureCheck,
} from '@livedoc/pdf-documents';
import {
  drawnSignaturesOf,
  signatureCertificateName,
  signatureChip,
  signatureRow,
  invalidatesCopy,
  signedNotice,
  signedVersionLine,
  laterChangeLines,
  signedFieldName,
} from './pdf-signatures';

const ada = {
  name: 'Ada Lovelace',
  organisation: 'Analytical Engines',
  issuer: 'Ada Lovelace',
  validFrom: Date.UTC(2026, 0, 1),
  validTo: Date.UTC(2036, 0, 1),
  serial: '1234',
};

const signature = (over: Partial<FileSignature> = {}): FileSignature => ({
  encoding: 'ETSI.CAdES.detached',
  time: 'D:20261121140203Z',
  reason: 'I approve',
  covers: 'whole-file',
  signedBytes: 1000,
  certifies: null,
  signer: ada,
  check: 'intact',
  timeStamp: null,
  verificationInformation: false,
  field: null,
  ...over,
});

const words = { locale: 'en-GB', timeZone: 'UTC' };

// reading-surface.md "The title row": the signature chip, a problem outranking changed since outranking signed.
describe('the signature chip', () => {
  it('is not drawn for a file with no certificate signature', () => {
    expect(signatureChip([])).toBeNull();
  });

  it('reads Signed where every signature is intact over the whole file', () => {
    expect(signatureChip([signature(), signature({ check: 'not-yet' })])).toBe('Signed');
  });

  it('reads Signed, changed since where a signature covers an earlier state', () => {
    expect(signatureChip([signature(), signature({ covers: 'earlier-state' })])).toBe(
      'Signed, changed since',
    );
  });

  it('reads Signature problem where one is changed or can’t be checked, before all else', () => {
    expect(
      signatureChip([signature({ covers: 'earlier-state' }), signature({ check: 'changed' })]),
    ).toBe('Signature problem');
    expect(signatureChip([signature({ check: 'unchecked' })])).toBe('Signature problem');
  });
});

// reading-surface.md "Notices": the two signed notices, only where no signature has a problem.
describe('the signed notice', () => {
  it('says the PDF is signed where every signature is intact over the whole file', () => {
    expect(signedNotice([signature()])).toBe('signed');
  });

  it('says it changed since where any covers an earlier state', () => {
    expect(signedNotice([signature(), signature({ covers: 'earlier-state' })])).toBe(
      'changed-since',
    );
  });

  it('says nothing with no signature, or with a problem', () => {
    expect(signedNotice([])).toBeNull();
    expect(signedNotice([signature(), signature({ check: 'changed' })])).toBeNull();
    expect(signedNotice([signature({ check: 'unchecked' })])).toBeNull();
  });
});

// signing.md "The signatures panel": a row's words, in order.
describe('a signature’s row', () => {
  it('says its state, signer, what it covers, when, reason and what LiveDoc has not checked', () => {
    expect(signatureRow(signature(), words)).toEqual({
      glyph: 'intact',
      state: 'Not changed since it was signed',
      signer: 'Signed by Ada Lovelace, Analytical Engines',
      covers: 'The whole file',
      when: '21 Nov 2026, 14:02 · Time from the signer’s computer',
      reason: 'Reason: I approve',
      certifies: null,
      details: {
        issuer: 'Issued by Ada Lovelace',
        valid: 'Valid from 1 Jan 2026 to 1 Jan 2036',
        serial: 'Serial number 1234',
      },
      label:
        'Not changed since it was signed. Signed by Ada Lovelace, Analytical Engines. LiveDoc hasn’t checked who issued this certificate.',
    });
  });

  // "A time stamp is read from the signature's own bytes": its time and authority, or that it can't be
  // checked.
  it('says a time stamp’s time and whom it claims to be by, never as trusted, and one that cannot be checked', () => {
    const stamped = Date.UTC(2026, 10, 21, 14, 5);
    expect(
      signatureRow(
        signature({ timeStamp: { checked: true, time: stamped, authority: 'DigiCert' } }),
        words,
      ).when,
    ).toBe(
      '21 Nov 2026, 14:05 · Time stamp that says it is by DigiCert, which LiveDoc hasn’t checked',
    );
    expect(signatureRow(signature({ timeStamp: { checked: false } }), words).when).toBe(
      '21 Nov 2026, 14:02 · Time stamp can’t be checked',
    );
  });

  // "A document time stamp's row": its authority in place of a signer, or that it can't be shown.
  it('says a document time stamp by its authority, in place of a signer', () => {
    const stamp = (timeStamp: FileSignature['timeStamp']) =>
      signatureRow(signature({ encoding: 'ETSI.RFC3161', signer: null, timeStamp }), words);
    const checked = stamp({
      checked: true,
      time: Date.UTC(2026, 10, 21, 14, 5),
      authority: 'DigiCert',
    });
    expect(checked.signer).toBe('Time stamp that says it is by DigiCert');
    expect(checked.label).toBe(
      'Not changed since it was signed. Time stamp that says it is by DigiCert. LiveDoc hasn’t checked who issued this certificate.',
    );
    expect(stamp({ checked: false }).signer).toBe('A time stamp whose authority can’t be shown');
  });

  it('says each state in words', () => {
    const state = (check: FileSignature['check']) =>
      signatureRow(signature({ check }), words).state;
    expect(state('changed')).toBe('The signed content was changed');
    expect(state('unchecked')).toBe('LiveDoc can’t check this kind of signature.');
    expect(state('not-yet')).toBe('Checked when you open its details');
  });

  // signing.md "The first words fit the file that is open".
  it('says first that the file changed since, where the signature holds for an earlier version', () => {
    const row = signatureRow(signature({ covers: 'earlier-state' }), words);
    expect(row).toMatchObject({
      glyph: 'changed-since',
      state: 'Changed since it was signed',
      covers: 'The signed version, before later changes, is intact',
    });
    expect(row.label).toMatch(/^Changed since it was signed\. Signed by Ada Lovelace/);
    for (const check of ['changed', 'unchecked', 'not-yet'] as const)
      expect(signatureRow(signature({ covers: 'earlier-state', check }), words)).toMatchObject({
        glyph: check,
        covers: 'The file before later changes',
      });
  });

  // Verification information changes nothing a person sees: only once it is known to be all that came after.
  it('says a file is not changed where only verification information was added', () => {
    const none = {
      marksAdded: [],
      marksChanged: [],
      marksRemoved: [],
      fieldsFilled: 0,
      signatures: 0,
      pages: false,
      drawn: [],
      verification: true,
      other: false,
    };
    const row = (changes: Parameters<typeof signatureRow>[2], check: SignatureCheck = 'intact') =>
      signatureRow(signature({ covers: 'earlier-state', check }), words, changes).state;
    expect(row(none)).toBe('Not changed since it was signed');
    expect(row(null)).toBe('Changed since it was signed');
    expect(row({ ...none, other: true })).toBe('Changed since it was signed');
    expect(row({ ...none, drawn: [1] })).toBe('Changed since it was signed');
    expect(row(none, 'changed')).toBe('The signed content was changed');
  });

  it('says what a certifying signature allows', () => {
    const row = (certifies: FileSignature['certifies']) =>
      signatureRow(signature({ covers: 'earlier-state', certifies }), words);
    expect(row(null).certifies).toBeNull();
    expect(row('no-changes').certifies).toBe('Certified: no changes allowed');
    expect(row('fields').certifies).toBe('Certified: filling fields and signing allowed');
    expect(row('fields-and-marks').certifies).toBe(
      'Certified: filling fields, signing and marks allowed',
    );
  });

  it('leaves out what the file does not say, and shows no signer it can’t read', () => {
    const row = signatureRow(
      signature({ covers: 'unknown', time: '', reason: '', signer: null, check: 'unchecked' }),
      words,
    );
    expect(row).toMatchObject({
      signer: 'No signer can be shown',
      covers: null,
      when: null,
      reason: null,
      details: null,
    });
    expect(row.label).toBe(
      'LiveDoc can’t check this kind of signature. No signer can be shown. LiveDoc hasn’t checked who issued this certificate.',
    );
  });

  it('names an organisation only where the certificate gives one', () => {
    expect(signatureRow(signature({ signer: { ...ada, organisation: '' } }), words).signer).toBe(
      'Signed by Ada Lovelace',
    );
  });
});

// "View signed version": the bar says whose version it is, when it was made, and that it is read only.
describe('a signed version’s line', () => {
  it('says who signed, when by the signer’s clock, and that it is read only', () => {
    expect(signedVersionLine(signature(), words)).toBe(
      'Signed by Ada Lovelace, Analytical Engines · 21 Nov 2026, 14:02 · Read only',
    );
  });

  it('says a time stamp’s time, and a document time stamp by its authority', () => {
    const timeStamp = {
      checked: true,
      time: Date.UTC(2026, 10, 21, 14, 5),
      authority: 'DigiCert',
    } as const;
    expect(signedVersionLine(signature({ timeStamp }), words)).toBe(
      'Signed by Ada Lovelace, Analytical Engines · 21 Nov 2026, 14:05 · Read only',
    );
    expect(
      signedVersionLine(signature({ encoding: 'ETSI.RFC3161', signer: null, timeStamp }), words),
    ).toBe('Time stamp that says it is by DigiCert · 21 Nov 2026, 14:05 · Read only');
  });

  it('leaves out a time the file does not give', () => {
    expect(signedVersionLine(signature({ time: '', signer: null }), words)).toBe(
      'No signer can be shown · Read only',
    );
  });
});

// "They are listed under 'The file before later changes'": each a line, in the spec's order.
describe('the changes after a signature, in words', () => {
  const none = {
    marksAdded: [],
    marksChanged: [],
    marksRemoved: [],
    fieldsFilled: 0,
    signatures: 0,
    pages: false,
    drawn: [],
    verification: false,
    other: false,
  };

  it('says each kind found, in order, with the pages a mark is on', () => {
    expect(
      laterChangeLines({
        marksAdded: [1, 3, 3],
        marksChanged: [2],
        marksRemoved: [2],
        fieldsFilled: 3,
        signatures: 1,
        pages: true,
        drawn: [1, 3],
        verification: true,
        other: true,
      }),
    ).toEqual([
      'What pages 1, 3 show was changed',
      'Other changes LiveDoc can’t list',
      'Pages changed',
      '3 marks added on pages 1, 3',
      '1 mark changed on page 2',
      '1 mark removed on page 2',
      '3 fields filled',
      '1 more signature',
      'Verification information added',
    ]);
  });

  it('says one and many in their own words', () => {
    expect(laterChangeLines({ ...none, fieldsFilled: 1, signatures: 2 })).toEqual([
      '1 field filled',
      '2 more signatures',
    ]);
  });

  // signing.md "What came after a signature is said whole": never a harmless line alone.
  it('says before a mark that what the page shows was changed, or that something else was', () => {
    expect(laterChangeLines({ ...none, marksAdded: [1], drawn: [1] })).toEqual([
      'What page 1 shows was changed',
      '1 mark added on page 1',
    ]);
    expect(laterChangeLines({ ...none, marksAdded: [1], other: true })).toEqual([
      'Other changes LiveDoc can’t list',
      '1 mark added on page 1',
    ]);
  });

  it('says there are other changes where none it lists is found', () => {
    expect(laterChangeLines(none)).toEqual(['Other changes LiveDoc can’t list']);
  });
});

// "The page button": a visible signature's button is named by its signer, time and state.
describe('a visible signature’s button', () => {
  const field = { name: 'Signature_1', label: '' };

  it('is named by its signer, its time and its state', () => {
    expect(signedFieldName(field, signature(), words)).toBe(
      'Signed by Ada Lovelace, Analytical Engines, 21 Nov 2026, 14:02: Not changed since it was signed',
    );
    expect(signedFieldName(field, signature({ time: '', covers: 'earlier-state' }), words)).toBe(
      'Signed by Ada Lovelace, Analytical Engines: Changed since it was signed',
    );
    expect(signedFieldName(field, signature({ time: '', check: 'changed' }), words)).toBe(
      'Signed by Ada Lovelace, Analytical Engines: The signed content was changed',
    );
  });

  it('is named by its field where no signature is its', () => {
    expect(signedFieldName(field, null)).toBe('Signed field Signature_1');
    expect(signedFieldName({ ...field, label: 'Tenant' }, null)).toBe('Signed field Tenant');
  });
});

describe('a downloaded certificate’s name', () => {
  it('is the signer’s name, safe for a file, else signature', () => {
    expect(signatureCertificateName(signature())).toBe('Ada Lovelace.cer');
    expect(signatureCertificateName(signature({ signer: { ...ada, name: 'A/B: C' } }))).toBe(
      'A-B- C.cer',
    );
    expect(signatureCertificateName(signature({ signer: null }))).toBe('signature.cer');
  });
});

// signing.md "The signatures panel": drawn signatures under their own heading, in page order, in words.
describe('the drawn signatures’ rows', () => {
  const CUSTOM = 'custom-0b7c3c2e-5a8f-4f21-9a43-1f2d3e4c5b6a';
  const picture = { key: 'b'.repeat(64), type: 'png', width: 4, height: 4 } as const;
  const stamp = (id: string, page: PageName, over: Record<string, unknown>) =>
    Mark.stamp({
      id,
      page,
      rect: [10, 10, 100, 40],
      stamp: CUSTOM,
      lines: ['Signature'],
      picture: picture as never,
      colour: '#000000',
      opacity: 1,
      author: 'Ada',
      createdAt: 1,
      ...over,
    } as never)!;

  it('lists each drawn signature and initials by who and page, never a stamp', () => {
    const one = PageName.ofObject(3);
    const two = PageName.ofObject(4);
    const pages = [one, two].map((name) => ({ name }) as PageInfo);
    const byPage = new Map([
      [two, [stamp('s', two, { signing: 'signature' })]],
      [
        one,
        [
          stamp('i', one, { signing: 'initials', author: ' ' }),
          stamp('p', one, { lines: ['Paid'] }),
        ],
      ],
    ]);
    expect(drawnSignaturesOf(byPage, pages).map((row) => row.words)).toEqual([
      'Drawn initials by someone, page 1',
      'A drawn signature by Ada, page 2',
    ]);
  });
});

// signing.md "Changes after a signature" (fork F8): in Editing the bar says what a rewrite invalidates, whatever the
// checks found; the certification with them where the file is certified.
describe('the notice in Editing', () => {
  it('says how many signatures a rewrite invalidates, and the certification', () => {
    expect(signedNotice([signature()], 'editing')).toEqual({
      invalidates:
        'Editing will invalidate 1 signature. The signed version stays in version history.',
    });
    expect(
      signedNotice(
        [signature({ check: 'changed' }), signature({ certifies: 'fields', signedBytes: 1 })],
        'editing',
      ),
    ).toEqual({
      invalidates:
        'Editing will invalidate 2 signatures and the certification. The signed version stays in version history.',
    });
    expect(signedNotice([], 'editing')).toBeNull();
    expect(signedNotice([signature()], 'reviewing')).toBe('signed');
    expect(invalidatesCopy(3, false)).toBe(
      'Editing will invalidate 3 signatures. The signed version stays in version history.',
    );
  });
});
