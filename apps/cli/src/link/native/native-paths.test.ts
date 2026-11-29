import { describe, expect, it } from 'vitest';
import { nativePathOf, nativeTabOf, pathKey } from './native-paths';

// docs/specs/027-repositories/native-files.md "What a link writes" (the native tab) and "Names and paths".

const tabs = [
  { id: 'a', kind: 'text-document' as const },
  { id: 'b', kind: 'diagram' as const },
];

describe('nativeTabOf', () => {
  it('is the recorded tab while the document holds it, else the first listed', () => {
    expect(nativeTabOf('b', tabs)).toEqual(tabs[1]);
    expect(nativeTabOf('gone', tabs)).toEqual(tabs[0]);
    expect(nativeTabOf(null, tabs)).toEqual(tabs[0]);
    expect(nativeTabOf(null, [])).toBeNull();
  });
});

describe('nativePathOf', () => {
  it('is the folders’ names, then the document’s name and its extension', () => {
    expect(nativePathOf(['Ops', 'Tools'], 'PM2 notes', '.fodt')).toBe('Ops/Tools/PM2 notes.fodt');
    expect(nativePathOf([], 'Plan', '.docx')).toBe('Plan.docx');
  });
});

describe('pathKey', () => {
  it('compares as a case-insensitive disk does, after NFC', () => {
    expect(pathKey('Notes/Café.fodt')).toBe(pathKey('notes/cafe\u0301.FODT'));
    expect(pathKey('a.fodt')).not.toBe(pathKey('a.odt'));
  });
});
