// organising-pages.md "Moving and duplicating": What a copy holds; live-editing-and-storage.md "The layout".
import { describe, expect, it } from 'vitest';
import { PdfLiveChanges } from './live-changes';
import { PageCopy } from './page-copy';
import { pageCopyChanges } from './page-copy-changes';
import { PdfChange, PdfChangeset } from './pdf-change';

describe('pageCopyChanges', () => {
  it('copies the edits to the page’s objects and boxes under the copy’s name, and their deletions', () => {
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
      'removed n:copy/o:3',
    ]);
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
