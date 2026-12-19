import { beforeEach, describe, expect, it, vi } from 'vitest';
import {
  PDF_MIN_PAGE_POINTS,
  PageName,
  PdfCertifiedChanges,
  PdfChange,
  PdfChangeset,
  PdfLiveChanges,
  type PageBoxesRead,
} from '@livedoc/pdf-documents';
import {
  PDF_POINTS_PER_MM,
  cropPdfPages,
  pdfCropIndexes,
  pdfMarginBoxes,
  pdfMarginsShown,
  pdfPageBoxNow,
  pdfWhiteBoxes,
  resetPdfPageBoxes,
} from './pdf-page-crop';
import { pdfUndo } from './pdf-undo';

// docs/specs/035-pdf-documents/organising-pages.md "Rotating, cropping and resizing", "Telemetry and observability".

const { track, debugLog } = vi.hoisted(() => ({ track: vi.fn(), debugLog: vi.fn() }));
vi.mock('@/lib/telemetry', () => ({ track }));
vi.mock('@/lib/debug-log', () => ({ debugLog }));

const STORED = [3, 5, 8].map(PageName.ofObject);
const MM = PDF_POINTS_PER_MM;
const READ: PageBoxesRead = {
  media: [0, 0, 600, 800],
  crop: [0, 0, 600, 800],
  trim: [10 * MM, 10 * MM, 600 - 10 * MM, 800 - 10 * MM],
  bleed: null,
  art: null,
};

function person() {
  const doc = PdfLiveChanges.load();
  const undo = pdfUndo(doc);
  return { doc, undo, boxes: () => PdfLiveChanges.pageBoxes(doc) };
}

beforeEach(() => {
  track.mockClear();
  debugLog.mockClear();
});

describe('pdfCropIndexes', () => {
  it('reaches the page asked, the selection, or every page, odd or even by number', () => {
    const at = { page: 1, chosen: [0, 3], count: 5 };
    expect(pdfCropIndexes('page', at)).toEqual([1]);
    expect(pdfCropIndexes('selected', at)).toEqual([0, 3]);
    expect(pdfCropIndexes('all', at)).toEqual([0, 1, 2, 3, 4]);
    expect(pdfCropIndexes('odd', at)).toEqual([0, 2, 4]);
    expect(pdfCropIndexes('even', at)).toEqual([1, 3]);
  });
});

describe('the margins Crop pages shows', () => {
  it('reads a page’s box as it stands, set here or the file’s own, its crop box for a box it lacks', () => {
    expect(pdfPageBoxNow(READ, undefined, 'crop')).toEqual(READ.crop);
    expect(pdfPageBoxNow(READ, { crop: [1, 1, 100, 100] }, 'bleed')).toEqual([1, 1, 100, 100]);
    expect(pdfPageBoxNow(READ, { art: [2, 2, 50, 50] }, 'art')).toEqual([2, 2, 50, 50]);
    expect(pdfPageBoxNow(READ, undefined, 'trim')).toEqual(READ.trim);
  });

  it('shows margins in millimetres to a tenth, as the page is shown, none below 0', () => {
    expect(pdfMarginsShown(READ, undefined, 'trim', 0)).toEqual({
      top: 10,
      bottom: 10,
      left: 10,
      right: 10,
    });
    const set = { crop: [-5, 0, 600 - 25.4 * MM, 800 - 12.7 * MM] as const };
    expect(pdfMarginsShown(READ, set, 'crop', 90)).toEqual({
      top: 0,
      right: 12.7,
      bottom: 25.4,
      left: 0,
    });
  });
});

describe('pdfMarginBoxes', () => {
  const pages = [
    { name: STORED[0]!, rotation: 0 as const },
    { name: STORED[1]!, rotation: 90 as const },
  ];

  it('makes each page’s box from its own sheet, as it is shown', () => {
    const small: PageBoxesRead = { ...READ, media: [0, 0, 300, 400] };
    const result = pdfMarginBoxes(pages, [READ, small], { top: 10, bottom: 0, left: 0, right: 0 });
    expect(result).toEqual({
      ok: true,
      boxes: new Map([
        [STORED[0], [0, 0, 600, 790]],
        // Turned a quarter, its top shown is its sheet's left edge.
        [STORED[1], [10, 0, 300, 400]],
      ]),
    });
  });

  it('names the first page the margins leave too little of', () => {
    const margins = { top: 0, bottom: 0, left: 150, right: 149 };
    expect(pdfMarginBoxes(pages, [READ, { ...READ, media: [0, 0, 300, 300] }], margins)).toEqual({
      ok: false,
      at: 1,
    });
  });
});

describe('pdfWhiteBoxes', () => {
  it('crops to what is drawn, at least the smallest side, leaving a blank page as it is', () => {
    expect(pdfWhiteBoxes(STORED, [[10, 20, 300, 400], null, [50, 50, 51, 60]])).toEqual(
      new Map([
        [STORED[0], [10, 20, 300, 400]],
        [STORED[2], [50.5 - PDF_MIN_PAGE_POINTS / 2, 50, 50.5 + PDF_MIN_PAGE_POINTS / 2, 60]],
      ]),
    );
  });
});

describe('cropPdfPages and resetPdfPageBoxes', () => {
  it('crops pages as one step, counted, logged and told, and is undone whole', () => {
    const { doc, undo, boxes } = person();
    const crops = new Map([
      [STORED[0]!, [0, 0, 300, 400] as const],
      [STORED[1]!, [10, 10, 300, 400] as const],
    ]);
    expect(cropPdfPages({ doc, undo }, crops, 'crop', 'margins')).toBe(2);
    expect(boxes().get(STORED[1]!)).toEqual({ crop: [10, 10, 300, 400] });
    expect(debugLog).toHaveBeenCalledWith('[pdf] pages op=crop count=2');
    expect(track).toHaveBeenCalledWith('Pdf', 'Changed', 'Pages.Cropped');
    // The same crop again changes nothing.
    expect(cropPdfPages({ doc, undo }, crops, 'crop', 'margins')).toBe(0);
    undo.undo();
    expect(boxes().size).toBe(0);
  });

  it('tells white margins and the other boxes apart', () => {
    const { doc, undo } = person();
    const one = new Map([[STORED[0]!, [0, 0, 300, 400] as const]]);
    cropPdfPages({ doc, undo }, one, 'crop', 'white');
    expect(debugLog).toHaveBeenCalledWith('[pdf] pages op=crop-white count=1');
    expect(track).toHaveBeenCalledWith('Pdf', 'Changed', 'Pages.WhiteMarginsRemoved');
    cropPdfPages({ doc, undo }, one, 'trim', 'margins');
    expect(debugLog).toHaveBeenCalledWith('[pdf] pages op=box count=1');
    expect(track).toHaveBeenCalledWith('Pdf', 'Changed', 'Pages.BoxSet');
    expect(cropPdfPages({ doc, undo }, new Map(), 'crop', 'margins')).toBe(0);
  });

  it('gives pages their own boxes back as one step, keeping their turns', () => {
    const { doc, undo, boxes } = person();
    PdfChangeset.apply(doc, [PdfChange.turnPage(STORED[0]!, null, 90)!]);
    cropPdfPages(
      { doc, undo },
      new Map([[STORED[0]!, [0, 0, 300, 400] as const]]),
      'crop',
      'margins',
    );
    cropPdfPages(
      { doc, undo },
      new Map([[STORED[0]!, [0, 0, 200, 200] as const]]),
      'art',
      'margins',
    );
    expect(resetPdfPageBoxes({ doc, undo }, STORED)).toBe(1);
    expect(boxes().size).toBe(0);
    expect(PdfLiveChanges.pageTurns(doc).get(STORED[0]!)).toBe(90);
    expect(debugLog).toHaveBeenCalledWith('[pdf] pages op=crop-reset count=1');
    expect(track).toHaveBeenCalledWith('Pdf', 'Changed', 'Pages.CropReset');
    expect(resetPdfPageBoxes({ doc, undo }, STORED)).toBe(0);
    expect(resetPdfPageBoxes({ doc, undo }, [])).toBe(0);
    undo.undo();
    expect(boxes().get(STORED[0]!)).toEqual({ crop: [0, 0, 300, 400], art: [0, 0, 200, 200] });
  });

  it('says why the live changes refused a crop', () => {
    const { doc } = person();
    PdfCertifiedChanges.hold(doc, 'no-changes');
    const one = new Map([[STORED[0]!, [0, 0, 300, 400] as const]]);
    expect(cropPdfPages({ doc, undo: null }, one, 'crop', 'margins')).toBe(0);
    expect(debugLog).toHaveBeenCalledWith('[pdf] pages-refused reason=pdf_certified');
  });
});
