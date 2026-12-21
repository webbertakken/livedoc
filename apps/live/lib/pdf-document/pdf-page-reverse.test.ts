import { beforeEach, describe, expect, it, vi } from 'vitest';
import { PageName, PdfLiveChanges } from '@livedoc/pdf-documents';
import { movePdfPages } from './pdf-page-move';
import { reversePdfPages } from './pdf-page-reverse';
import { pdfUndo } from './pdf-undo';

// docs/specs/035-pdf-documents/organising-pages.md "Moving and duplicating": Reverse order; "Telemetry and
// observability".

const { track, debugLog } = vi.hoisted(() => ({ track: vi.fn(), debugLog: vi.fn() }));
vi.mock('@/lib/telemetry', () => ({ track }));
vi.mock('@/lib/debug-log', () => ({ debugLog }));

const STORED = [3, 5, 8, 13].map(PageName.ofObject);

function person() {
  const doc = PdfLiveChanges.load();
  const undo = pdfUndo(doc);
  const order = () => PdfLiveChanges.pageOrder(doc, STORED);
  return {
    doc,
    undo,
    order,
    reverse: (names: PageName[]) => reversePdfPages({ doc, undo, storedPages: STORED }, names),
  };
}

beforeEach(() => {
  track.mockClear();
  debugLog.mockClear();
});

describe('reversePdfPages', () => {
  it('reverses every page as one step, counted and logged, and back by undo', () => {
    const { undo, order, reverse } = person();
    expect(reverse(STORED)).toBe(4);
    expect(order()).toEqual([...STORED].reverse());
    expect(track).toHaveBeenCalledWith('Pdf', 'Changed', 'Pages.Reversed');
    expect(debugLog).toHaveBeenCalledWith('[pdf] pages op=reverse count=4');
    undo.undo();
    expect(order()).toEqual(STORED);
  });

  it('reverses the pages named among the others, which stay where they are', () => {
    const { order, reverse } = person();
    expect(reverse([STORED[0]!, STORED[2]!, STORED[3]!])).toBe(3);
    expect(order()).toEqual([STORED[3], STORED[1], STORED[2], STORED[0]]);
  });

  it('reverses pages that were moved before', () => {
    const { doc, undo, order, reverse } = person();
    movePdfPages(
      { doc, undo, storedPages: STORED, pages: STORED.map((name) => ({ name })) },
      [STORED[3]!],
      0,
    );
    const before = order();
    reverse(STORED);
    expect(order()).toEqual([...before].reverse());
  });

  it('changes nothing for fewer than two pages', () => {
    const { doc, reverse } = person();
    expect(reverse([STORED[0]!])).toBe(0);
    expect(PdfLiveChanges.isEmpty(doc)).toBe(true);
    expect(track).not.toHaveBeenCalled();
  });
});
