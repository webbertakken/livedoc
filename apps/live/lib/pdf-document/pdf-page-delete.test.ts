import { beforeEach, describe, expect, it, vi } from 'vitest';
import { PageName, PdfLiveChanges } from '@livedoc/pdf-documents';
import { deletePdfPages } from './pdf-page-delete';
import { pdfUndo } from './pdf-undo';

// docs/specs/035-pdf-documents/organising-pages.md "Deleting, extracting and replacing", "Together", "Telemetry and
// observability".

const { track, debugLog } = vi.hoisted(() => ({ track: vi.fn(), debugLog: vi.fn() }));
vi.mock('@/lib/telemetry', () => ({ track }));
vi.mock('@/lib/debug-log', () => ({ debugLog }));

const STORED = [3, 5, 8, 13].map(PageName.ofObject);

/** A person's live changes and undo over the four stored pages, and the pages in the order they hold. */
function person(doc = PdfLiveChanges.load()) {
  const undo = pdfUndo(doc);
  const order = () => PdfLiveChanges.pageOrder(doc, STORED);
  const remove = (deleting: PageName[], by = 'Ada') =>
    deletePdfPages({ doc, undo, pages: order().map((name) => ({ name })) }, deleting, by);
  return { doc, undo, order, remove };
}

beforeEach(() => {
  track.mockClear();
  debugLog.mockClear();
});

describe('deletePdfPages', () => {
  it('deletes a page as one step, saying who, counted and logged, and undo brings it back', () => {
    const { doc, undo, order, remove } = person();
    expect(remove([STORED[1]!])).toEqual({ ok: true, count: 1, first: 1, next: STORED[2] });
    expect(order()).toEqual([STORED[0], STORED[2], STORED[3]]);
    expect(PdfLiveChanges.pagePlaces(doc).get(STORED[1]!)).toEqual({
      deleted: true,
      deletedBy: 'Ada',
    });
    expect(track).toHaveBeenCalledWith('Pdf', 'Deleted', 'Pages');
    expect(debugLog).toHaveBeenCalledWith('[pdf] pages op=delete count=1');
    undo.undo();
    expect(order()).toEqual(STORED);
    expect(PdfLiveChanges.isEmpty(doc)).toBe(true);
    undo.redo();
    expect(order()).toEqual([STORED[0], STORED[2], STORED[3]]);
  });

  it('deletes several pages as one step; the view goes to the page after the first, or the last', () => {
    const { undo, order, remove } = person();
    expect(remove([STORED[3]!, STORED[2]!])).toEqual({
      ok: true,
      count: 2,
      first: 2,
      next: STORED[1],
    });
    expect(order()).toEqual([STORED[0], STORED[1]]);
    undo.undo();
    expect(order()).toEqual(STORED);
  });

  it('refuses to delete every page, said and logged, changing nothing', () => {
    const { doc, remove } = person();
    expect(remove(STORED)).toEqual({ ok: false, refusal: 'last-page' });
    expect(PdfLiveChanges.isEmpty(doc)).toBe(true);
    expect(debugLog).toHaveBeenCalledWith('[pdf] pages-refused reason=last-page');
    expect(track).not.toHaveBeenCalled();
  });

  it('changes nothing, and counts nothing, for a page not shown', () => {
    const { doc, remove } = person();
    expect(remove([PageName.ofObject(99)])).toBeNull();
    remove([STORED[0]!]);
    track.mockClear();
    expect(remove([STORED[0]!])).toBeNull();
    expect(PdfLiveChanges.pageOrder(doc, STORED)).toHaveLength(3);
    expect(track).not.toHaveBeenCalled();
  });
});
