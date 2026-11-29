import { describe, expect, it } from 'vitest';
import type { DocumentSummary } from '@livedoc/api-schema';
import { fileAccepted, matchOpenTargets, openTargets, savedDay } from './office-open';

const doc = (id: string, name: string, savedAt: number) =>
  ({ id, name, savedAt }) as DocumentSummary;

describe('openTargets', () => {
  it('lists every document but this one, newest first', () => {
    const documents = [doc('a', 'Alpha', 1), doc('b', 'Beta', 3), doc('c', 'Gamma', 2)];

    const targets = openTargets(documents, 'c');

    expect(targets.map((d) => d.id)).toEqual(['b', 'a']);
  });
});

describe('matchOpenTargets', () => {
  const targets = [doc('a', 'Quarterly Report', 2), doc('b', 'Minutes', 1)];

  it('keeps every document for an empty search', () => {
    expect(matchOpenTargets(targets, '  ')).toEqual(targets);
  });

  it('narrows by name, ignoring case and the spaces around', () => {
    expect(matchOpenTargets(targets, ' REPORT ').map((d) => d.id)).toEqual(['a']);
  });

  it('finds nothing for a name no document has', () => {
    expect(matchOpenTargets(targets, 'budget')).toEqual([]);
  });
});

describe('fileAccepted', () => {
  const accept = '.odt,.DOCX,text/plain,application/pdf';
  const file = (name: string, type = '') => new File(['x'], name, { type });

  it('takes a file by its extension, in any case', () => {
    expect(fileAccepted(accept, file('Notes.ODT'))).toBe(true);
    expect(fileAccepted(accept, file('letter.docx'))).toBe(true);
  });

  it('takes a file by its type', () => {
    expect(fileAccepted(accept, file('notes', 'text/plain'))).toBe(true);
  });

  it('refuses a file of neither', () => {
    expect(fileAccepted(accept, file('photo.png', 'image/png'))).toBe(false);
    expect(fileAccepted(accept, file('odt'))).toBe(false);
  });
});

describe('savedDay', () => {
  it('names the day in the locale given', () => {
    expect(savedDay(Date.UTC(2026, 10, 3, 12), 'en-GB')).toBe('3 Nov 2026');
  });
});
