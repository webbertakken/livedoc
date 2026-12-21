// organising-pages.md "Moving and duplicating": What a copy holds; live-editing-and-storage.md "The layout".
import { describe, expect, it } from 'vitest';
import { PdfLiveChanges } from './live-changes';
import { PageCopy } from './page-copy';
import { pageCopyChanges } from './page-copy-changes';
import { PdfChange, PdfChangeset } from './pdf-change';
import { RecognisedPage } from './recognised-page';

describe('pageCopyChanges', () => {
  it('copies the edits to the page’s objects and boxes and its recognised words under the copy’s name', () => {
    const doc = PdfLiveChanges.load();
    const applied = PdfChangeset.apply(doc, [
      PdfChange.placeObject('p:4', 'o:2', null, {
        moveX: 10,
        moveY: 0,
        scaleX: 1,
        scaleY: 1,
        turn: 0,
        flipX: false,
        flipY: false,
      } as never)!,
      PdfChange.removeObject('p:4', 'o:3'),
      PdfChange.removeObject('p:9', 'o:3'),
      { root: 'boxes', id: 'p:4/o:5', put: { lines: [['o:5', 'o:6']] } },
      PdfChange.recognise(
        'p:4',
        RecognisedPage.of(
          [{ text: 'Scanned', box: [72, 700, 120, 712], confidence: 0.9, line: true }],
          ['eng'],
          300,
        )!,
      ),
      PdfChange.recognise(
        'p:9',
        RecognisedPage.of(
          [{ text: 'Other', box: [72, 700, 120, 712], confidence: 0.9, line: true }],
          ['eng'],
          300,
        )!,
      ),
    ]);
    expect(applied.ok).toBe(true);
    const changes = pageCopyChanges({
      doc,
      source: 'p:4',
      target: 'n:copy',
      fileNames: [],
      freshId: () => 'fresh',
    });
    expect(changes.map((change) => `${change.root} ${change.id}`).sort()).toEqual([
      'boxes n:copy/o:5',
      'objects n:copy/o:2',
      'recognised n:copy',
      'removed n:copy/o:3',
    ]);
    PdfChangeset.apply(doc, changes);
    expect(PdfLiveChanges.recognised(doc).get('n:copy')?.words[0]?.text).toBe('Scanned');
  });

  it('copies nothing of another page, and no thread or field value', () => {
    const doc = PdfLiveChanges.load();
    PdfChangeset.apply(doc, [PdfChange.removeFromFile('o:7', 'mark')]);
    expect(
      pageCopyChanges({ doc, source: 'p:4', target: 'n:copy', fileNames: [], freshId: () => 'x' }),
    ).toEqual([]);
    expect(PageCopy.markName('n:copy', 'o:7')).toMatch(/^n:copy-/);
  });
});
