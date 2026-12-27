import { describe, expect, it } from 'vitest';
import * as Y from 'yjs';
import type { BlobKey } from '@livedoc/document';
import { PdfLiveChanges } from './live-changes';
import { Mark } from './mark';
import { PdfThreads } from './threads';
import { pdfThreadsAlone } from './threads-alone';

// docs/specs/006-document/locked-tabs.md "What a lock leaves": a locked PDF takes comments on its marks alone.

const BLOB = 'a'.repeat(64) as BlobKey;
const OTHER = 'b'.repeat(64) as BlobKey;

const updateOf = (change: (doc: Y.Doc) => void, stored: readonly Uint8Array[] = []): Uint8Array => {
  const doc = PdfLiveChanges.load(stored);
  const before = Y.encodeStateVector(doc);
  change(doc);
  return Y.encodeStateAsUpdate(doc, before);
};
const name = (doc: Y.Doc, blob = BLOB) => PdfLiveChanges.setStored(doc, { blob, pages: 9 });
const comment = (doc: Y.Doc) =>
  PdfThreads.begin(
    doc,
    'm1',
    {
      id: 'c1',
      text: 'Agreed?',
      at: 1_795_000_000_000,
      author: { key: 'k-ada', name: 'Ada', colour: '#112233' },
    },
    null,
  );
const mark = Mark.highlight({
  ...Mark.keyed('k-ada'),
  id: 'm1',
  page: 'p:4',
  quads: [[72, 716, 300, 716, 72, 700, 300, 700]],
  text: 'words',
  colour: '#fdf1a9',
  opacity: 1,
  author: 'Ada',
  createdAt: 1_795_000_000_000,
})!;

describe('pdfThreadsAlone', () => {
  it('is true of a comment, also where it is the first change and names the stored file', () => {
    const first = updateOf((doc) => {
      name(doc);
      comment(doc);
    });
    expect(pdfThreadsAlone([], first, BLOB)).toBe(true);
    const named = [updateOf(name)];
    expect(pdfThreadsAlone(named, updateOf(comment, named), BLOB)).toBe(true);
  });

  it('is false of a mark, a change of the file named, and a file the tab does not name', () => {
    const named = [updateOf(name)];
    expect(
      pdfThreadsAlone(
        named,
        updateOf((doc) => PdfLiveChanges.addMark(doc, mark), named),
        BLOB,
      ),
    ).toBe(false);
    const renamed = updateOf((doc) => name(doc, OTHER), named);
    expect(pdfThreadsAlone(named, renamed, OTHER)).toBe(false);
    expect(pdfThreadsAlone([], updateOf(name), OTHER)).toBe(false);
  });
});
