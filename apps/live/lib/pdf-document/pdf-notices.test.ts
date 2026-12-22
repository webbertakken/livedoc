// docs/specs/035-pdf-documents/reading-surface.md "Notices": one bar, the notices queued in the table's order;
// opening.md "Damaged files": the repaired notice, its second sentence where the mode can change the PDF; fields.md
// "XFA": the XFA notice, its second sentence where the person may fill.
import { describe, expect, it } from 'vitest';
import { FieldBehaviour, PdfPermissions, type PageField } from '@livedoc/pdf-documents';
import {
  PDF_CLAIMS_COPY,
  PDF_NO_FIELDS_COPY,
  PDF_REPAIRED_COPY,
  PDF_XFA_COPY,
  claimedStandards,
  pdfFileNotices,
  pdfXfaNotice,
} from './pdf-notices';

const NO_COPY = { ...PdfPermissions.all(), copy: false };

describe('pdfFileNotices', () => {
  it('queues the repaired notice before the permissions notice', () => {
    expect(
      pdfFileNotices({ repaired: true, permissions: NO_COPY, canChange: false }).map(
        (notice) => notice.id,
      ),
    ).toEqual(['repaired', 'limits']);
  });

  it('says a repaired file is saved as a repaired copy only where the mode can change it', () => {
    const [viewing] = pdfFileNotices({
      repaired: true,
      permissions: PdfPermissions.all(),
      canChange: false,
    });
    expect(viewing).toEqual({
      id: 'repaired',
      sentence:
        'This PDF was damaged. LiveDoc repaired it to show it; the file itself is unchanged.',
      action: 'Details',
    });
    const [changing] = pdfFileNotices({
      repaired: true,
      permissions: PdfPermissions.all(),
      canChange: true,
    });
    expect(changing!.sentence).toBe(
      'This PDF was damaged. LiveDoc repaired it to show it; the file itself is unchanged. Changes to this PDF are saved as a repaired copy.',
    );
  });

  it('has nothing to say of a sound file that asks nothing', () => {
    expect(
      pdfFileNotices({ repaired: false, permissions: PdfPermissions.all(), canChange: true }),
    ).toEqual([]);
    expect(pdfFileNotices({ repaired: false, permissions: NO_COPY, canChange: true })).toEqual([
      {
        id: 'limits',
        sentence: 'This PDF limits what can be done with it.',
        action: 'Enter permissions password',
      },
    ]);
  });
});

// saving.md "Conformance claims": said before any change, where the mode can change the PDF.
describe('the conformance notice', () => {
  const claiming = (claims: readonly string[], canChange = true) =>
    pdfFileNotices({ repaired: false, permissions: PdfPermissions.all(), canChange, claims });

  it('names what the file claims, and what a change does', () => {
    expect(claiming(['PDF/A-2b'])).toEqual([
      {
        id: 'claims',
        sentence: 'This PDF claims PDF/A-2b. Changing it removes the claim.',
        action: 'Learn more',
      },
    ]);
    expect(claiming(['PDF/A-2a', 'PDF/UA-1'])[0]!.sentence).toBe(
      'This PDF claims PDF/A-2a and PDF/UA-1. Changing it removes the claims.',
    );
  });

  it('is not said where the mode cannot change the PDF, nor of a file that claims nothing', () => {
    expect(claiming(['PDF/A-2b'], false)).toEqual([]);
    expect(claiming([])).toEqual([]);
  });

  it('comes after the signed notice, before the XFA one', () => {
    expect(
      pdfFileNotices({
        repaired: false,
        permissions: PdfPermissions.all(),
        canChange: true,
        claims: ['PDF/A-2b'],
        signed: 'signed',
        xfa: { fillable: false },
      }).map(({ id }) => id),
    ).toEqual(['signed', 'claims', 'xfa']);
  });

  it('says what each standard claimed is for', () => {
    expect(claimedStandards(['PDF/UA-1', 'PDF/A-2a'])).toEqual([
      PDF_CLAIMS_COPY.standards['PDF/A'],
      PDF_CLAIMS_COPY.standards['PDF/UA'],
    ]);
    expect(claimedStandards(['PDF/X-4'])).toEqual([PDF_CLAIMS_COPY.standards['PDF/X']]);
  });
});

describe('the repaired PDF’s Details', () => {
  it('names what was rebuilt, and how changes are saved', () => {
    expect(PDF_REPAIRED_COPY.title).toBe('Repaired PDF');
    expect(PDF_REPAIRED_COPY.rebuilt).toBe(
      "LiveDoc rebuilt this PDF's index of where each part of the file lies, to show it. The file itself is unchanged.",
    );
    expect(PDF_REPAIRED_COPY.saved).toBe(
      'Changes are saved as a repaired copy: the whole file written anew, never added to its end.',
    );
  });
});

describe('the no-fields notice', () => {
  it('says a PDF has no fields last, with Text, where asked (fields.md "A PDF with no fields")', () => {
    expect(
      pdfFileNotices({
        repaired: true,
        permissions: PdfPermissions.all(),
        canChange: true,
        noFields: true,
      }).map((notice) => [notice.id, notice.action]),
    ).toEqual([
      ['repaired', 'Details'],
      ['no-fields', 'Text'],
    ]);
    expect(
      pdfFileNotices({
        repaired: false,
        permissions: PdfPermissions.all(),
        canChange: true,
        noFields: true,
      })[0]!.sentence,
    ).toBe(PDF_NO_FIELDS_COPY.notice);
  });
});

describe('the XFA notice (fields.md "XFA")', () => {
  const sound = { repaired: false, permissions: PdfPermissions.all() };

  it('says an XFA form shows its static pages, with Learn more, after the no-fields notice', () => {
    expect(
      pdfFileNotices({
        ...sound,
        permissions: NO_COPY,
        canChange: false,
        noFields: true,
        xfa: { fillable: false },
      }).map((notice) => [notice.id, notice.action]),
    ).toEqual([
      ['limits', 'Enter permissions password'],
      ['no-fields', 'Text'],
      ['xfa', 'Learn more'],
    ]);
    expect(pdfFileNotices({ ...sound, canChange: true, xfa: { fillable: false } })[0]).toEqual({
      id: 'xfa',
      sentence:
        'This form was made with XFA, an older form technology. LiveDoc shows its static pages.',
      action: 'Learn more',
    });
  });

  it('says filling removes the XFA data only where the person may change the PDF and fill a field', () => {
    const sentence = (canChange: boolean, fillable: boolean) =>
      pdfFileNotices({ ...sound, canChange, xfa: { fillable } })[0]!.sentence;
    expect(sentence(true, true)).toBe(
      'This form was made with XFA, an older form technology. LiveDoc shows its static pages. Filling this form removes its XFA data, so other readers show what you filled in.',
    );
    expect(sentence(false, true)).toBe(PDF_XFA_COPY.notice);
    expect(sentence(true, false)).toBe(PDF_XFA_COPY.notice);
  });

  it('says nothing of XFA for a file without it', () => {
    expect(pdfFileNotices({ ...sound, canChange: true, xfa: null })).toEqual([]);
  });

  it('names the dialog Learn more opens', () => {
    expect(PDF_XFA_COPY.title).toBe('XFA forms');
    for (const sentence of [PDF_XFA_COPY.what, PDF_XFA_COPY.shown, PDF_XFA_COPY.filled])
      expect(sentence).toMatch(/\.$/);
  });
});

describe('pdfXfaNotice', () => {
  const field = (rest: Partial<PageField> = {}): PageField => ({
    name: 'name',
    type: 'text',
    rect: [0, 0, 10, 10],
    value: '',
    on: null,
    onValue: '',
    options: [],
    label: '',
    readOnly: false,
    required: false,
    hidden: false,
    visibility: 'visible',
    id: null,
    multiline: false,
    comb: false,
    maxLength: 0,
    password: false,
    severalChoices: false,
    signed: false,
    ownValue: false,
    behaviour: FieldBehaviour.none(),
    ...rest,
  });

  it('says nothing but of an XFA form', () => {
    expect(pdfXfaNotice('fields', [[field()]])).toBeNull();
    expect(pdfXfaNotice('none', [])).toBeNull();
    expect(pdfXfaNotice(null, null)).toBeNull();
  });

  it('holds an XFA form fillable where a field beside it may be filled; unread fields hold none', () => {
    expect(pdfXfaNotice('xfa', [[], [field()]])).toEqual({ fillable: true });
    expect(
      pdfXfaNotice('xfa', [[field({ readOnly: true }), field({ type: 'signature' })]]),
    ).toEqual({ fillable: false });
    expect(pdfXfaNotice('xfa', [])).toEqual({ fillable: false });
    expect(pdfXfaNotice('xfa', null)).toEqual({ fillable: false });
  });
});

// reading-surface.md "Notices": the signed notices, after the permissions and before no fields.
describe('the signed notices', () => {
  it('queue after the permissions notice and before the no-fields notice, with Signatures', () => {
    const notices = pdfFileNotices({
      repaired: false,
      permissions: NO_COPY,
      canChange: true,
      noFields: true,
      signed: 'signed',
    });
    expect(notices.map((notice) => notice.id)).toEqual(['limits', 'signed', 'no-fields']);
    expect(notices[1]).toEqual({
      id: 'signed',
      sentence: 'This PDF is signed. Reviewing keeps its signatures valid.',
      action: 'Signatures',
    });
  });

  it('say the PDF changed since it was signed, where it did', () => {
    const [notice] = pdfFileNotices({
      repaired: false,
      permissions: PdfPermissions.all(),
      canChange: false,
      signed: 'changed-since',
    });
    expect(notice).toEqual({
      id: 'signed',
      sentence: 'This PDF has changed since it was signed.',
      action: 'Signatures',
    });
  });
});
