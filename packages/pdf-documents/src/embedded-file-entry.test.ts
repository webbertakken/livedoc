import { describe, expect, it } from 'vitest';
import * as Y from 'yjs';
import type { BlobKey } from '@livedoc/document';
import {
  EmbeddedFileEntries,
  type AddedEmbeddedFile,
  type EmbeddedFileEntry,
} from './embedded-file-entry';
import type { ListedEmbeddedFile } from './embedded-file';
import { pdfDigest } from './digest';
import { PdfLiveChanges } from './live-changes';
import { PdfChange, PdfChangeset } from './pdf-change';
import { PDF_EMBEDDED_FILE_MAX_BYTES, PDF_NAME_MAX_CHARS, PDF_PROPERTY_MAX_CHARS } from './limits';

const KEY = 'a'.repeat(64) as BlobKey;

const added: AddedEmbeddedFile = {
  file: KEY,
  name: 'budget.xlsx',
  size: 1200,
  type: 'application/vnd.ms-excel',
  description: '',
  added: 5,
};

const listed: ListedEmbeddedFile[] = [
  { id: 'f:0', name: 'notes.txt', size: 5, type: 'text/plain', description: 'Notes', runs: false },
  { id: 'f:2', name: 'run.exe', size: null, type: '', description: '', runs: true },
];

// live-editing-and-storage.md "The layout": an embedded file is the document root's entry `embeddedFile:<id>`.
describe('EmbeddedFileEntries', () => {
  it('keys a stored file by its place and an added one by a fresh id', () => {
    expect(EmbeddedFileEntries.keyOf('f:3')).toBe('embeddedFile:f:3');
    expect(EmbeddedFileEntries.idOfKey('embeddedFile:f:3')).toBe('f:3');
    expect(EmbeddedFileEntries.idOfKey('embeddedFile:n:abc-1')).toBe('n:abc-1');
    expect(EmbeddedFileEntries.idOfKey('embeddedFile:f:03')).toBeNull();
    expect(EmbeddedFileEntries.idOfKey('embeddedFile:x')).toBeNull();
    expect(EmbeddedFileEntries.idOfKey('background:f:3')).toBeNull();
    expect(EmbeddedFileEntries.storedId(7)).toBe('f:7');
    expect(EmbeddedFileEntries.placeOf('f:7')).toBe(7);
    expect(EmbeddedFileEntries.placeOf('n:x')).toBeNull();
    expect(EmbeddedFileEntries.fresh()).toMatch(/^n:[0-9a-f-]{36}$/);
  });

  it('reads an added file within its limits, and none past them', () => {
    const { description: _, ...rest } = added;
    expect(EmbeddedFileEntries.parseEntry('n:1', rest)).toEqual(added);
    expect(EmbeddedFileEntries.parseEntry('n:1', { ...added, description: 'Q3' })).toEqual({
      ...added,
      description: 'Q3',
    });
    // The name is cleaned as any embedded file's is; the type kept only where written as a type is.
    expect(
      EmbeddedFileEntries.parseEntry('n:1', { ...rest, name: 'a/b\u202E.txt', type: 'not a type' }),
    ).toEqual({ ...added, name: 'ab.txt', type: '' });
    for (const wrong of [
      { ...rest, file: 'nope' },
      { ...rest, name: '' },
      { ...rest, name: '/' },
      { ...rest, name: 'x'.repeat(PDF_NAME_MAX_CHARS + 1) },
      { ...rest, description: 'x'.repeat(PDF_PROPERTY_MAX_CHARS + 1) },
      { ...rest, size: -1 },
      { ...rest, size: 1.5 },
      { ...rest, size: PDF_EMBEDDED_FILE_MAX_BYTES + 1 },
      { ...rest, type: 3 },
      { ...rest, added: -1 },
      'text',
    ])
      expect(EmbeddedFileEntries.parseEntry('n:1', wrong)).toBeNull();
  });

  it("reads a stored file's rename, description or deletion, and nothing else", () => {
    expect(EmbeddedFileEntries.parseEntry('f:0', { name: 'a.txt' })).toEqual({ name: 'a.txt' });
    expect(EmbeddedFileEntries.parseEntry('f:0', { description: '' })).toEqual({
      description: '',
    });
    expect(EmbeddedFileEntries.parseEntry('f:0', { removed: true })).toEqual({ removed: true });
    for (const wrong of [
      {},
      { name: '' },
      { name: 'a', size: 3 },
      { removed: true, name: 'a' },
      { description: 3 },
      added,
    ])
      expect(EmbeddedFileEntries.parseEntry('f:0', wrong)).toBeNull();
    expect(EmbeddedFileEntries.parseEntry('x', { name: 'a' })).toBeNull();
  });

  // document-tools.md "Changing embedded files": the stored file's as changed, none deleted, then those added in order.
  it('shows the stored files as changed, then the added ones in the order added', () => {
    const later = { ...added, name: 'later.pdf', type: 'application/pdf', added: 9 };
    const shown = EmbeddedFileEntries.shown(
      listed,
      new Map<string, EmbeddedFileEntry>([
        ['f:0', { name: 'renamed.txt', description: '' }],
        ['f:2', { removed: true }],
        ['n:b', later],
        ['n:a', added],
      ]),
    );
    expect(shown.map(({ id, file, from }) => [id, file.name, file.description, from])).toEqual([
      ['f:0', 'renamed.txt', '', { at: 0 }],
      ['n:a', 'budget.xlsx', '', { key: KEY }],
      ['n:b', 'later.pdf', '', { key: KEY }],
    ]);
    expect(shown[0]!.file.size).toBe(5);
  });

  it('edits an added file whole, and a stored one by what differs from the file', () => {
    expect(
      EmbeddedFileEntries.edited('n:a', added, null, { name: 'b.xlsx', description: 'Q' }),
    ).toEqual({ ...added, name: 'b.xlsx', description: 'Q' });
    const own = { name: 'notes.txt', description: 'Notes' };
    expect(
      EmbeddedFileEntries.edited('f:0', undefined, own, { name: 'n.txt', description: 'Notes' }),
    ).toEqual({ name: 'n.txt' });
    expect(
      EmbeddedFileEntries.edited('f:0', { name: 'n.txt' }, own, {
        name: 'notes.txt',
        description: 'Notes',
      }),
    ).toEqual({});
    expect(EmbeddedFileEntries.edited('f:0', { removed: true }, own, own)).toBeNull();
    expect(EmbeddedFileEntries.edited('f:0', undefined, null, own)).toBeNull();
  });
});

describe('embedded files in the live changes', () => {
  it('adds, renames and deletes, each taken back, and holds the added blob', () => {
    const doc = new Y.Doc();
    const add = PdfChangeset.apply(doc, [PdfChange.addedEmbeddedFile('n:a', added)]);
    const rename = PdfChangeset.apply(doc, [PdfChange.editedEmbeddedFile('f:0', { name: 'b' })]);
    const remove = PdfChangeset.apply(doc, [PdfChange.removeEmbeddedFile('f:2')]);
    expect(PdfLiveChanges.embeddedFiles(doc)).toEqual(
      new Map<string, unknown>([
        ['n:a', added],
        ['f:0', { name: 'b' }],
        ['f:2', { removed: true }],
      ]),
    );
    expect(pdfDigest(doc).blobKeys).toEqual([KEY]);
    expect(PdfLiveChanges.isEmpty(doc)).toBe(false);
    for (const made of [remove, rename, add]) if (made.ok) PdfChangeset.apply(doc, made.back);
    expect(PdfLiveChanges.embeddedFiles(doc).size).toBe(0);
  });

  it('takes an edit back to the file as its entry, and an added file out', () => {
    const doc = new Y.Doc();
    PdfChangeset.apply(doc, [
      PdfChange.addedEmbeddedFile('n:a', added),
      PdfChange.editedEmbeddedFile('f:0', { name: 'b' }),
    ]);
    PdfChangeset.apply(doc, [
      PdfChange.removeEmbeddedFile('n:a'),
      PdfChange.editedEmbeddedFile('f:0', {}),
    ]);
    expect(PdfLiveChanges.embeddedFiles(doc).size).toBe(0);
  });
});
