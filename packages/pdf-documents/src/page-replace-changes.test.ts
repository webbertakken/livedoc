// organising-pages.md "Deleting, extracting and replacing": Replace; live-editing-and-storage.md "A replaced page".
import type { BlobKey } from '@livedoc/document';
import { describe, expect, it } from 'vitest';
import { pdfDigest } from './digest';
import { PdfLiveChanges } from './live-changes';
import type { PageContent } from './page-content';
import { pageReplaceChanges } from './page-replace-changes';
import { PdfChange, PdfChangeset } from './pdf-change';

const FILE = 'a'.repeat(64) as BlobKey;
const PICTURE = 'b'.repeat(64) as BlobKey;
const CONTENT: PageContent = { file: FILE, index: 1, box: [0, 0, 595, 842], turn: 0 };

const placed = {
  moveX: 10,
  moveY: 0,
  scaleX: 1,
  scaleY: 1,
  turn: 0,
  flipX: false,
  flipY: false,
} as never;

describe('pageReplaceChanges', () => {
  it('sets the content and takes away what was on the old content, its links and other pages kept', () => {
    const doc = PdfLiveChanges.load();
    expect(
      PdfChangeset.apply(doc, [
        PdfChange.placeObject('p:4', 'o:2', null, placed)!,
        PdfChange.removeObject('p:4', 'o:3'),
        PdfChange.removeObject('p:9', 'o:3'),
        PdfChange.removeFromFile('o:15', 'link'),
        { root: 'boxes', id: 'p:4/o:5', put: { lines: [['o:5', 'o:6']] } },
        { root: 'objects', id: 'p:4/a:link', put: { kind: 'link' } },
        PdfChange.turnPage('p:4', null, 90)!,
      ]).ok,
    ).toBe(true);
    const changes = pageReplaceChanges(doc, 'p:4', CONTENT);
    expect(changes.map((change) => `${change.root} ${change.id}`).sort()).toEqual([
      'boxes p:4/o:5',
      'objects p:4/o:2',
      'pages p:4',
      'removed p:4/o:3',
    ]);
    expect(PdfChangeset.apply(doc, changes).ok).toBe(true);
    expect(PdfLiveChanges.pageContents(doc).get('p:4')).toEqual(CONTENT);
    expect(PdfLiveChanges.pageTurns(doc).get('p:4')).toBe(90);
    expect([...PdfLiveChanges.removed(doc).keys()].sort()).toEqual(['o:15', 'p:9/o:3']);
  });

  it('puts the entry where the page has none, and a later replace stands in its place', () => {
    const doc = PdfLiveChanges.load();
    PdfChangeset.apply(doc, pageReplaceChanges(doc, 'n:x', CONTENT));
    const picture: PageContent = {
      picture: { key: PICTURE, type: 'jpeg', width: 40, height: 30 },
      box: [0, 0, 300, 200],
      turn: 180,
    };
    PdfChangeset.apply(doc, pageReplaceChanges(doc, 'n:x', picture));
    expect(PdfLiveChanges.pageContents(doc).get('n:x')).toEqual(picture);
    // blob-store.md "Holds and retention": the picture is held, the PDF no longer.
    expect(pdfDigest(doc).blobKeys).toEqual([PICTURE]);
  });

  it('reads an entry whose content is none as no replacement', () => {
    const doc = PdfLiveChanges.load();
    PdfChangeset.apply(doc, [{ root: 'pages', id: 'p:4', put: { content: { file: FILE } } }]);
    expect(PdfLiveChanges.pageContents(doc).size).toBe(0);
  });
});
