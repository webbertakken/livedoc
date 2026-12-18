import { beforeEach, describe, expect, it, vi } from 'vitest';
import * as Y from 'yjs';
import { PageName, PdfLiveChanges } from '@livedoc/pdf-documents';
import { movePdfPages } from './pdf-page-move';
import { pdfUndo } from './pdf-undo';
import { gapForPlace, PdfPageMovesCopy } from './usePdfPageMoves';

// docs/specs/035-pdf-documents/organising-pages.md "Moving and duplicating", "Together", "Keyboard and accessibility".

const { track, debugLog } = vi.hoisted(() => ({ track: vi.fn(), debugLog: vi.fn() }));
vi.mock('@/lib/telemetry', () => ({ track }));
vi.mock('@/lib/debug-log', () => ({ debugLog }));

const STORED = [3, 5, 8, 13].map(PageName.ofObject);

/** A person's live changes and undo over the four stored pages, and the pages in the order they hold. */
function person(doc = PdfLiveChanges.load()) {
  const undo = pdfUndo(doc);
  const order = () => PdfLiveChanges.pageOrder(doc, STORED);
  const move = (moving: PageName[], to: number) =>
    movePdfPages(
      { doc, undo, storedPages: STORED, pages: order().map((name) => ({ name })) },
      moving,
      to,
    );
  return { doc, undo, order, move };
}

beforeEach(() => {
  track.mockClear();
  debugLog.mockClear();
});

describe('movePdfPages', () => {
  it('moves a page as one step, counted and logged, and undo puts it back', () => {
    const { undo, order, move } = person();
    expect(move([STORED[2]!], 0)).toEqual({ count: 1, name: STORED[2], first: 0 });
    expect(order()).toEqual([STORED[2], STORED[0], STORED[1], STORED[3]]);
    expect(track).toHaveBeenCalledWith('Pdf', 'Changed', 'Pages.Moved');
    expect(debugLog).toHaveBeenCalledWith('[pdf] pages op=move count=1');
    undo.undo();
    expect(order()).toEqual(STORED);
    undo.redo();
    expect(order()[0]).toBe(STORED[2]);
  });

  it('moves several pages as one step, in their own order, and says where the first landed', () => {
    const { undo, order, move } = person();
    expect(move([STORED[3]!, STORED[0]!], 2)).toEqual({ count: 2, name: STORED[0], first: 1 });
    expect(order()).toEqual([STORED[1], STORED[0], STORED[3], STORED[2]]);
    undo.undo();
    expect(order()).toEqual(STORED);
  });

  it('changes nothing, and counts nothing, where the page already stands at the gap', () => {
    const { doc, move } = person();
    expect(move([STORED[1]!], 1)).toBeNull();
    expect(move([STORED[1]!], 2)).toBeNull();
    expect(PdfLiveChanges.isEmpty(doc)).toBe(true);
    expect(track).not.toHaveBeenCalled();
  });

  it('keeps a page once where two people move it at once: the later wins', () => {
    const ada = person();
    const grace = person();
    ada.move([STORED[0]!], 4);
    grace.move([STORED[0]!], 2);
    Y.applyUpdate(ada.doc, PdfLiveChanges.encode(grace.doc));
    Y.applyUpdate(grace.doc, PdfLiveChanges.encode(ada.doc));
    expect(ada.order()).toEqual(grace.order());
    expect(ada.order().filter((name) => name === STORED[0])).toHaveLength(1);
  });

  it('lands two people moving different pages both', () => {
    const ada = person();
    const grace = person();
    ada.move([STORED[3]!], 0);
    grace.move([STORED[2]!], 1);
    Y.applyUpdate(ada.doc, PdfLiveChanges.encode(grace.doc));
    Y.applyUpdate(grace.doc, PdfLiveChanges.encode(ada.doc));
    expect(ada.order()).toEqual([STORED[3], STORED[0], STORED[2], STORED[1]]);
    expect(grace.order()).toEqual(ada.order());
  });
});

describe('Move to…', () => {
  const pages = STORED.map((name) => ({ name }));

  it('finds the gap that puts the first page at the place asked', () => {
    expect(gapForPlace(pages, [STORED[2]!], 0)).toBe(0);
    expect(gapForPlace(pages, [STORED[0]!], 3)).toBe(4);
    expect(gapForPlace(pages, [STORED[0]!], 1)).toBe(2);
    expect(gapForPlace(pages, [STORED[3]!], 1)).toBe(1);
    expect(gapForPlace(pages, [STORED[1]!], 9)).toBe(4);
  });

  it('says where the pages went, and that a page number names no page', () => {
    expect(PdfPageMovesCopy.moved(3, 0, 14)).toBe('3 pages moved to the start.');
    expect(PdfPageMovesCopy.moved(1, 13, 14)).toBe('Page moved to the end.');
    expect(PdfPageMovesCopy.moved(1, 4, 14)).toBe('Page moved to page 5.');
    expect(PdfPageMovesCopy.noPage(40, 14)).toBe('There is no page 40. This PDF has 14 pages.');
    expect(PdfPageMovesCopy.title(1, 2)).toBe('Move page 3');
  });
});
