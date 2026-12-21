// docs/specs/035-pdf-documents/live-editing-and-storage.md "Replacing the stored file", "Flattening here replaces the
// stored file": the live changes start again on the new file, holding only the comment threads.
import { describe, expect, it } from 'vitest';
import * as Y from 'yjs';
import type { BlobKey } from '@livedoc/document';
import { PdfLiveChanges } from './live-changes';
import { PdfStoredReplacement } from './stored-replacement';
import { PdfThreads } from './threads';
import { PdfVersions } from './versions';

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

// version-history.md "Restoring a version": in an earlier term, the version's roots and the current threads.
describe('PdfStoredReplacement.restoredOn', () => {
  it('reads every root of the version, its file among them, with the threads of now', () => {
    const earlier = PdfLiveChanges.load();
    PdfLiveChanges.setStored(earlier, { blob: OLD, pages: 3 });
    earlier.getMap('pages').set('p:1', new Y.Map<unknown>([['turn', 90]]));
    earlier.getMap('fieldValues').set('f1', 'Yes');
    const version = PdfVersions.versionDocument(
      [PdfLiveChanges.encode(earlier)],
      Y.encodeSnapshot(Y.snapshot(earlier)),
    );
    const now = PdfStoredReplacement.stateOn(before(), { blob: NEW, pages: 2 });
    const state = PdfStoredReplacement.restoredOn(now, version);
    expect(PdfLiveChanges.stored(state)).toEqual({ blob: OLD, pages: 3 });
    expect((state.getMap('pages').get('p:1') as Y.Map<unknown>).get('turn')).toBe(90);
    expect(state.getMap('fieldValues').get('f1')).toBe('Yes');
    expect(PdfThreads.read(state).map((thread) => thread.mark)).toEqual(['m1']);
  });

  it('makes arrays and texts again whole', () => {
    const earlier = PdfLiveChanges.load();
    earlier.getMap('removed').set('list', Y.Array.from([1, 2]));
    earlier.getMap('recognised').set('words', new Y.Text('hello'));
    const state = PdfStoredReplacement.restoredOn(PdfLiveChanges.load(), earlier);
    expect((state.getMap('removed').get('list') as Y.Array<number>).toArray()).toEqual([1, 2]);
    expect(String(state.getMap('recognised').get('words'))).toBe('hello');
  });
});
