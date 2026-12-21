// signing.md "Certified files": a change the certification forbids is refused by name, `pdf_certified`, whatever way it
// comes, and whoever listens is told once a refusal; the table's rows each a test.
import { describe, expect, it } from 'vitest';
import type { OfficeComment } from '@livedoc/document';
import { certificationForbids, PdfCertifiedChanges } from './certified-changes';
import type { Certification } from './file-signature';
import { PdfLiveChanges } from './live-changes';
import { Mark } from './mark';
import { PageName } from './page-name';
import { PdfChange, PdfChangeset } from './pdf-change';
import { TextBoxEntry } from './text-box-entry';
import { PdfThreads } from './threads';

const page = PageName.ofObject(3);
const highlight = (id: string) =>
  Mark.highlight({
    id,
    page,
    quads: [[72, 720, 172, 720, 72, 700, 172, 700]],
    text: 'The quick',
    colour: '#fdf1a9',
    opacity: 1,
    author: 'Ada',
    createdAt: Date.UTC(2026, 10, 22),
  })!;
const filled = { field: 'applicant.city', value: 'Delft', by: 'Ada', at: Date.UTC(2026, 10, 22) };
const comment: OfficeComment = {
  id: 'c1',
  text: 'words',
  at: 1,
  author: { key: 'k-ada', name: 'Ada', colour: '#112233' },
};

/** A live document holding `certification`, and the certifications it told of, in order. */
function certified(certification: Certification | null) {
  const doc = PdfLiveChanges.load();
  PdfCertifiedChanges.hold(doc, certification);
  const told: Certification[] = [];
  PdfCertifiedChanges.on(doc, (said) => told.push(said));
  return { doc, told };
}

describe('what a certification forbids', () => {
  it('forbids every change where it allows none', () => {
    for (const reach of ['marks', 'fields', 'pages'] as const)
      expect(certificationForbids('no-changes', reach)).toBe(true);
  });

  it('forbids marks and pages, not fields, where it allows filling in and signing', () => {
    expect(certificationForbids('fields', 'marks')).toBe(true);
    expect(certificationForbids('fields', 'fields')).toBe(false);
    expect(certificationForbids('fields', 'pages')).toBe(true);
  });

  it('forbids only pages where it allows filling in, signing and marks', () => {
    expect(certificationForbids('fields-and-marks', 'marks')).toBe(false);
    expect(certificationForbids('fields-and-marks', 'fields')).toBe(false);
    expect(certificationForbids('fields-and-marks', 'pages')).toBe(true);
  });
});

describe('the live changes on a certified file', () => {
  it('refuse a mark where only filling in is allowed, writing nothing and telling once', () => {
    const { doc, told } = certified('fields');
    expect(PdfChange.apply(doc, PdfChange.addMark(highlight('m1')))).toBe('pdf_certified');
    expect(PdfLiveChanges.addMark(doc, highlight('m1'))).toBe('pdf_certified');
    expect(PdfLiveChanges.marks(doc)).toEqual([]);
    expect(told).toEqual(['fields', 'fields']);
  });

  it('let a field be filled where filling in is allowed', () => {
    const { doc, told } = certified('fields');
    expect(PdfChange.apply(doc, PdfChange.fill(filled))).toBeNull();
    expect(told).toEqual([]);
  });

  it('refuse a field filled where no change is allowed', () => {
    const { doc, told } = certified('no-changes');
    expect(PdfChange.apply(doc, PdfChange.fill(filled))).toBe('pdf_certified');
    expect(told).toEqual(['no-changes']);
  });

  it('refuse deleting the file’s own mark as a mark, its own field as a field', () => {
    const { doc } = certified('fields');
    expect(PdfChange.apply(doc, PdfChange.removeFromFile('f1', 'mark'))).toBe('pdf_certified');
    expect(PdfChange.apply(doc, PdfChange.removeFromFile('f2', 'field'))).toBeNull();
    expect(PdfChange.apply(doc, PdfChange.restoreFromFile('f2'))).toBeNull();
  });

  // signing.md "Certified files": page content changes under every certification.
  it('refuse a text box’s edit under every certification', () => {
    for (const level of ['no-changes', 'fields', 'fields-and-marks'] as const) {
      const { doc, told } = certified(level);
      const edit = TextBoxEntry.of([[2]], [{ text: 'Hi', look: 2 }]);
      expect(PdfChange.apply(doc, PdfChange.editTextBox('p:3', edit))).toBe('pdf_certified');
      expect(told).toEqual([level]);
    }
  });

  it('judge taking a deletion back by the kind it named', () => {
    const doc = PdfLiveChanges.load();
    PdfChange.apply(doc, PdfChange.removeFromFile('f1', 'mark'));
    PdfCertifiedChanges.hold(doc, 'fields');
    expect(PdfChange.apply(doc, PdfChange.restoreFromFile('f1'))).toBe('pdf_certified');
  });

  it('refuse a page’s turn under every certification', () => {
    const { doc } = certified('fields-and-marks');
    expect(PdfChange.apply(doc, PdfChange.turnPage(page, null, 90)!)).toBe('pdf_certified');
    expect(PdfChange.apply(doc, PdfChange.addMark(highlight('m1')))).toBeNull();
  });

  it('refuse a changeset whole, telling once', () => {
    const { doc, told } = certified('fields');
    const made = PdfChangeset.apply(doc, [
      PdfChange.fill(filled),
      PdfChange.addMark(highlight('m1')),
    ]);
    expect(made).toEqual({ ok: false, refusal: 'pdf_certified', at: 1 });
    expect(PdfLiveChanges.fieldValues(doc)).toEqual([]);
    expect(told).toEqual(['fields']);
  });

  it('let every change through once the certification is let go', () => {
    const { doc } = certified('no-changes');
    PdfCertifiedChanges.hold(doc, null);
    expect(PdfCertifiedChanges.held(doc)).toBeNull();
    expect(PdfChange.apply(doc, PdfChange.addMark(highlight('m1')))).toBeNull();
  });
});

describe('comments on a certified file', () => {
  it('are refused where marks are, telling once', () => {
    const { doc, told } = certified('fields');
    expect(PdfThreads.begin(doc, 'm1', comment, null)).toBe(false);
    expect(PdfThreads.reply(doc, 'm1', comment, null)).toBe(false);
    expect(
      PdfThreads.resolveAll(
        doc,
        ['m1'],
        () => ({ id: 's', state: 'Completed', at: 1, by: { name: 'A', key: 'k' } }),
        null,
      ),
    ).toBe(0);
    expect(PdfThreads.removeAll(doc, ['m1'], null)).toBe(0);
    expect(told).toEqual(['fields', 'fields', 'fields', 'fields']);
  });

  it('are kept where marks are allowed', () => {
    const { doc, told } = certified('fields-and-marks');
    expect(PdfThreads.begin(doc, 'm1', comment, null)).toBe(true);
    expect(PdfThreads.reply(doc, 'm1', comment, null)).toBe(true);
    expect(told).toEqual([]);
  });

  it('tell nobody where no certification is held', () => {
    const { doc, told } = certified(null);
    PdfCertifiedChanges.refused(doc);
    expect(PdfCertifiedChanges.refusesComments(doc)).toBe(false);
    expect(told).toEqual([]);
  });
});

describe('whether a file may be certified', () => {
  it('is so only once its signatures are read and none is there', () => {
    const doc = PdfLiveChanges.load();
    expect(PdfCertifiedChanges.certifiable(doc)).toBe(false);
    PdfCertifiedChanges.hold(doc, null, 0);
    expect(PdfCertifiedChanges.certifiable(doc)).toBe(true);
    PdfCertifiedChanges.hold(doc, null, 2);
    expect(PdfCertifiedChanges.certifiable(doc)).toBe(false);
    expect(PdfCertifiedChanges.signatures(doc)).toBe(2);
    PdfCertifiedChanges.hold(doc, null);
    expect(PdfCertifiedChanges.signatures(doc)).toBeNull();
    expect(PdfCertifiedChanges.certifiable(doc)).toBe(false);
  });
});
