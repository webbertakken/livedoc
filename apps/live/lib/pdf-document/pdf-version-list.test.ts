// docs/specs/035-pdf-documents/version-history.md "The mode": a PDF's rows say why a replacement opened them, a signed
// file's version is titled for its signer until renamed, and Previous versions finds the newest of an earlier term.
import { describe, expect, it } from 'vitest';
import type { PdfVersionDto } from '@livedoc/api-schema';
import { versionGroups, versionMenuItems } from '@/lib/office/office-version-list';
import {
  newestEarlierVersion,
  PDF_VERSION_REASON_LINES,
  pdfOfficeVersion,
  signedVersionTitle,
} from './pdf-version-list';

const AT = Date.UTC(2026, 11, 21, 9);
const version = (over: Partial<PdfVersionDto> = {}): PdfVersionDto => ({
  ...{ id: 'v1', kind: 'automatic', name: null, takenAt: AT, takenBy: null, restoredFrom: null },
  ...{ editors: [], term: 1, blob: 'a'.repeat(64), reason: null, pinned: false },
  ...over,
});

describe('a PDF version as the panel lists it', () => {
  it('says the reason a replacement opened it under its time', () => {
    const row = versionGroups([pdfOfficeVersion(version({ reason: 'flattened' }))], AT, false)[0]!
      .rows[0]!;
    expect(row.note).toBe('Flattened');
    expect(PDF_VERSION_REASON_LINES.restored).toBe('Restored an earlier file');
    expect(versionGroups([pdfOfficeVersion(version())], AT, false)[0]!.rows[0]!.note).toBeNull();
  });

  // signing.md "Changes after a signature": "Signed by <name>, <date>", renamed but never unnamed.
  it('titles a signed version for its signer, in the reader’s locale, until it is renamed', () => {
    const signed = version({
      kind: 'named',
      pinned: true,
      reason: 'signed',
      takenBy: { key: 'k', name: 'Ada', color: null },
    });
    expect(signedVersionTitle(signed, 'en-GB')).toBe('Signed by Ada, 21 December 2026');
    expect(pdfOfficeVersion(signed, 'en-GB').name).toBe('Signed by Ada, 21 December 2026');
    expect(signedVersionTitle({ ...signed, takenBy: null }, 'en-GB')).toBe(
      'Signed by Someone, 21 December 2026',
    );
    expect(pdfOfficeVersion({ ...signed, name: 'Final' }).name).toBe('Final');
    expect(versionMenuItems({ named: true, pinned: true })).toEqual(['rename', 'restore', 'copy']);
  });

  it('finds the newest version of an earlier term, or none', () => {
    const list = [
      version({ id: 'a', term: 1, takenAt: AT - 2 }),
      version({ id: 'b', term: 1, takenAt: AT - 1 }),
      version({ id: 'c', term: 2, takenAt: AT }),
    ];
    expect(newestEarlierVersion(list, 2)?.id).toBe('b');
    expect(newestEarlierVersion(list, 1)).toBeNull();
  });
});
