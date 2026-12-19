import { beforeEach, describe, expect, it, vi } from 'vitest';
import {
  PDF_MAX_PAGE_POINTS,
  PageName,
  PdfLiveChanges,
  type PageBoxesRead,
} from '@livedoc/pdf-documents';
import { PDF_POINTS_PER_MM } from './pdf-page-crop';
import { PDF_PAGE_SIZES, pdfPageSizeNamed, pdfSizeShown, resizePdfPages } from './pdf-page-resize';
import { pdfUndo } from './pdf-undo';

// docs/specs/035-pdf-documents/organising-pages.md "Rotating, cropping and resizing": Resize.

const { track, debugLog } = vi.hoisted(() => ({ track: vi.fn(), debugLog: vi.fn() }));
vi.mock('@/lib/telemetry', () => ({ track }));
vi.mock('@/lib/debug-log', () => ({ debugLog }));

const STORED = [3, 5].map(PageName.ofObject);
const READ: PageBoxesRead = {
  media: [0, 0, 612, 792],
  crop: [100, 100, 500, 700],
  trim: null,
  bleed: null,
  art: null,
};

beforeEach(() => {
  track.mockClear();
  debugLog.mockClear();
});

describe('the sizes Resize pages offers', () => {
  it('names a standard size either way up, within a point, and none for another', () => {
    expect(pdfPageSizeNamed([595.3, 841.9])).toEqual({ name: 'A4', landscape: false });
    expect(pdfPageSizeNamed([792, 612])).toEqual({ name: 'Letter', landscape: true });
    expect(pdfPageSizeNamed([500, 500])).toBeNull();
    expect(PDF_PAGE_SIZES.map(({ name }) => name)).toEqual([
      'A3',
      'A4',
      'A5',
      'Letter',
      'Legal',
      'Tabloid',
    ]);
  });

  it('shows a size in millimetres to a tenth', () => {
    expect(pdfSizeShown([612, 792])).toEqual([215.9, 279.4]);
  });
});

describe('resizePdfPages', () => {
  it('gives each page a sheet and crop box of the size as shown, centred, as one step, told and logged', () => {
    const doc = PdfLiveChanges.load();
    const undo = pdfUndo(doc);
    const count = resizePdfPages(
      { doc, undo },
      [
        { name: STORED[0]!, rotation: 0 },
        { name: STORED[1]!, rotation: 90 },
      ],
      [READ, READ],
      [200, 300],
    );
    expect(count).toBe(2);
    const boxes = PdfLiveChanges.pageBoxes(doc);
    expect(boxes.get(STORED[0]!)).toEqual({
      media: [200, 250, 400, 550],
      crop: [200, 250, 400, 550],
    });
    expect(boxes.get(STORED[1]!)?.media).toEqual([150, 300, 450, 500]);
    expect(debugLog).toHaveBeenCalledWith('[pdf] pages op=resize count=2');
    expect(track).toHaveBeenCalledWith('Pdf', 'Changed', 'Pages.Resized');
    undo.undo();
    expect(PdfLiveChanges.pageBoxes(doc).size).toBe(0);
  });

  it('resizes nothing for a size out of bounds, a page not read, or the size it has', () => {
    const doc = PdfLiveChanges.load();
    const pages = [{ name: STORED[0]!, rotation: 0 as const }];
    expect(resizePdfPages({ doc, undo: null }, pages, [READ], [2, 300])).toBe(0);
    expect(resizePdfPages({ doc, undo: null }, pages, [READ], [PDF_MAX_PAGE_POINTS + 1, 9])).toBe(
      0,
    );
    expect(resizePdfPages({ doc, undo: null }, pages, [null], [200, 300])).toBe(0);
    expect(resizePdfPages({ doc, undo: null }, pages, [READ], [200, 300])).toBe(1);
    expect(resizePdfPages({ doc, undo: null }, pages, [READ], [200, 300])).toBe(0);
    expect(PDF_POINTS_PER_MM).toBeCloseTo(2.8346, 3);
  });
});
