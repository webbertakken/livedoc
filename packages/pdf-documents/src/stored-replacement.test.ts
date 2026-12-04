// docs/specs/035-pdf-documents/live-editing-and-storage.md "Replacing the stored file", "Flattening here replaces the
// stored file": the live changes start again on the new file, holding only the comment threads.
import { describe, expect, it } from 'vitest';
import type { BlobKey } from '@livedoc/document';
import { PdfLiveChanges } from './live-changes';
import { PdfStoredReplacement } from './stored-replacement';
import { PdfThreads } from './threads';

const OLD = 'a'.repeat(64) as BlobKey;
const NEW = 'b'.repeat(64) as BlobKey;
const author = { key: 'k-ada', name: 'Ada', colour: '#112233' };

function before() {
  const doc = PdfLiveChanges.load();
  PdfLiveChanges.setStored(doc, { blob: OLD, pages: 3 });
  PdfThreads.begin(doc, 'm1', { id: 'c1', text: 'Why?', at: 1, author }, null);
  return doc;
}

describe('PdfStoredReplacement.stateOn', () => {
  it('names the new file and keeps each thread, which the new file holds', () => {
    const state = PdfStoredReplacement.stateOn(before(), { blob: NEW, pages: 2 });
    expect(PdfLiveChanges.stored(state)).toEqual({ blob: NEW, pages: 2, holdsThreads: true });
    expect(PdfThreads.read(state).map((thread) => thread.mark)).toEqual(['m1']);
    expect(PdfLiveChanges.marks(state)).toEqual([]);
  });

  // document-tools.md "Flattening": a flattened mark's thread is kept, marked so, and is not in the new file.
  it('keeps a flattened mark’s thread flattened, which the new file does not hold', () => {
    const doc = before();
    PdfThreads.markFlattened(doc, ['m1'], null);
    const state = PdfStoredReplacement.stateOn(doc, { blob: NEW, pages: 3 });
    expect(PdfLiveChanges.stored(state)).toEqual({ blob: NEW, pages: 3 });
    expect(PdfThreads.read(state)[0]?.flattened).toBe(true);
  });
});
