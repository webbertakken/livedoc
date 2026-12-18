import { beforeEach, describe, expect, it, vi } from 'vitest';
import { PageName, PdfLiveChanges } from '@livedoc/pdf-documents';
import { turnPdfPages, PDF_PAGE_TURN_ITEMS } from './pdf-page-turn';
import { pdfUndo } from './pdf-undo';

// docs/specs/035-pdf-documents/organising-pages.md "Rotating, cropping and resizing", "Telemetry and observability".

const { track, debugLog } = vi.hoisted(() => ({ track: vi.fn(), debugLog: vi.fn() }));
vi.mock('@/lib/telemetry', () => ({ track }));
vi.mock('@/lib/debug-log', () => ({ debugLog }));

const STORED = [3, 5, 8].map(PageName.ofObject);
// The file turns its second page a quarter of its own.
const OWN = new Map([[STORED[1]!, 90 as const]]);

function person(doc = PdfLiveChanges.load()) {
  const undo = pdfUndo(doc);
  const turn = (names: PageName[], by: 90 | 180 | 270) =>
    turnPdfPages({ doc, undo, storedTurns: OWN }, names, by);
  return { doc, undo, turn, turns: () => PdfLiveChanges.pageTurns(doc) };
}

beforeEach(() => {
  track.mockClear();
  debugLog.mockClear();
});

describe('turnPdfPages', () => {
  it('turns from where a page stands, its own turn first, as one step, counted and logged', () => {
    const { undo, turn, turns } = person();
    expect(turn([STORED[0]!, STORED[1]!], 90)).toBe(2);
    expect([...turns()]).toEqual([
      [STORED[0], 90],
      [STORED[1], 180],
    ]);
    expect(track).toHaveBeenCalledWith('Pdf', 'Changed', 'Pages.Rotated');
    expect(debugLog).toHaveBeenCalledWith('[pdf] pages op=rotate count=2');
    expect(turn([STORED[0]!], 270)).toBe(1);
    expect(turns().get(STORED[0]!)).toBe(0);
    undo.undo();
    expect(turns().get(STORED[0]!)).toBe(90);
    undo.undo();
    expect(turns().size).toBe(0);
  });

  it('names a turn by each Rotate item', () => {
    expect(PDF_PAGE_TURN_ITEMS).toEqual({
      'pages-rotate-clockwise': 90,
      'pages-rotate-counterclockwise': 270,
      'pages-rotate-half-turn': 180,
    });
  });

  it('turns nothing where no page is named', () => {
    const { doc, turn } = person();
    expect(turn([], 90)).toBe(0);
    expect(PdfLiveChanges.isEmpty(doc)).toBe(true);
    expect(track).not.toHaveBeenCalled();
  });
});
