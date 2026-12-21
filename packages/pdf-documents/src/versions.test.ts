// docs/specs/035-pdf-documents/version-history.md "What a version is", "Restoring a version": a version is read from
// its term's live changes, and restored in it as one change that leaves the comment threads as they are.
import { describe, expect, it } from 'vitest';
import * as Y from 'yjs';
import { PdfLiveChanges } from './live-changes';
import { Mark, type Quad } from './mark';
import { PdfThreads } from './threads';
import { PdfVersions } from './versions';

const QUAD: Quad = [72, 716, 300, 716, 72, 700, 300, 700];
const highlight = (id: string) =>
  Mark.highlight({
    ...{ id, page: 'p:1', quads: [QUAD], text: 'words', colour: '#fdf1a9', opacity: 1 },
    ...{ author: 'Ada', createdAt: 1_795_000_000_000 },
  })!;
const author = { key: 'k-ada', name: 'Ada', colour: '#112233' };

/** A term's live changes: one mark, a version, then a second mark and a thread. */
function term() {
  const doc = PdfLiveChanges.load();
  PdfLiveChanges.addMark(doc, highlight('m1'));
  const version = Y.encodeSnapshot(Y.snapshot(doc));
  PdfLiveChanges.addMark(doc, highlight('m2'));
  PdfThreads.begin(doc, 'm2', { id: 'c1', text: 'Why?', at: 1, author }, null);
  return { doc, version, stored: [PdfLiveChanges.encode(doc)] };
}

const markIds = (doc: Y.Doc) => PdfLiveChanges.marks(doc).map((mark) => mark.id);

describe('PdfVersions', () => {
  it('reads the live changes as they stood at a version', () => {
    const { stored, version } = term();
    expect(markIds(PdfVersions.versionDocument(stored, version))).toEqual(['m1']);
  });

  it('restores a version in its term as one change, the threads untouched', () => {
    const { doc, stored, version } = term();
    const update = PdfVersions.restoreUpdate(stored, version)!;
    Y.applyUpdate(doc, update);
    expect(markIds(doc)).toEqual(['m1']);
    expect(PdfThreads.read(doc).map((thread) => thread.mark)).toEqual(['m2']);
  });

  it('restores nothing where the live changes already read as the version', () => {
    const { stored } = term();
    const now = Y.encodeSnapshot(Y.snapshot(PdfLiveChanges.load(stored)));
    expect(PdfVersions.restoreUpdate(stored, now)).toBeNull();
  });
});
