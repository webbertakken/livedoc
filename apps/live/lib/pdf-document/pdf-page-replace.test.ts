import { beforeEach, describe, expect, it, vi } from 'vitest';
import { PageName, PdfChange, PdfChangeset, PdfLiveChanges } from '@livedoc/pdf-documents';
import type { BlobKey } from '@livedoc/document';
import { PdfPageReplaceCopy, replaceFromPage, replacePdfPages } from './pdf-page-replace';
import { pdfUndo } from './pdf-undo';

// docs/specs/035-pdf-documents/organising-pages.md "Deleting, extracting and replacing": Replace; "Errors";
// "Telemetry and observability".

const { track, debugLog } = vi.hoisted(() => ({ track: vi.fn(), debugLog: vi.fn() }));
vi.mock('@/lib/telemetry', () => ({ track }));
vi.mock('@/lib/debug-log', () => ({ debugLog }));

const [ONE, TWO] = [3, 5].map(PageName.ofObject) as [PageName, PageName];
const FILE = 'f'.repeat(64) as BlobKey;
const content = (index: number) => ({ file: FILE, index, box: [0, 0, 612, 792], turn: 0 }) as const;

beforeEach(() => {
  track.mockClear();
  debugLog.mockClear();
});

describe('replaceFromPage', () => {
  const scan = { name: 'Scan', pages: 14 };

  it('takes a page of the file that leaves a page of it for each page replaced', () => {
    expect(replaceFromPage(' 11 ', scan, 4)).toEqual({ ok: true, from: 11 });
    expect(replaceFromPage('1', scan, 14)).toEqual({ ok: true, from: 1 });
  });

  it('says where From page is no page of the file', () => {
    for (const typed of ['', '0', '15', 'two', '2.5', '-1'])
      expect(replaceFromPage(typed, scan, 1)).toEqual({
        ok: false,
        reason: 'not-a-page',
        problem: 'From page is a page of Scan, 1 to 14.',
      });
  });

  it('says where it leaves too few pages', () => {
    expect(replaceFromPage('12', scan, 4)).toEqual({
      ok: false,
      reason: 'too-few',
      problem: 'From page 12, Scan has 3 pages for 4 pages. Choose an earlier page.',
    });
    expect(replaceFromPage('14', scan, 2)).toMatchObject({
      problem: 'From page 14, Scan has 1 page for 2 pages. Choose an earlier page.',
    });
  });
});

describe('replacePdfPages', () => {
  it('replaces each page as one step, counted and logged, and an undo brings the old content back', () => {
    const doc = PdfLiveChanges.load();
    const undo = pdfUndo(doc);
    PdfChangeset.apply(doc, [PdfChange.removeObject(ONE, 'o:3')]);
    const count = replacePdfPages({ doc, undo }, [
      { page: ONE, content: content(1) },
      { page: TWO, content: content(2) },
    ]);
    expect(count).toBe(2);
    expect(PdfLiveChanges.pageContents(doc).get(TWO)).toEqual(content(2));
    expect(PdfLiveChanges.removed(doc).size).toBe(0);
    expect(track).toHaveBeenCalledWith('Pdf', 'Changed', 'Pages.Replaced');
    expect(debugLog).toHaveBeenCalledWith('[pdf] pages op=replace count=2');
    undo.undo();
    expect(PdfLiveChanges.pageContents(doc).size).toBe(0);
    expect(PdfLiveChanges.removed(doc).size).toBe(1);
  });

  it('replaces nothing where no page is named', () => {
    expect(replacePdfPages({ doc: PdfLiveChanges.load(), undo: null }, [])).toBe(0);
    expect(track).not.toHaveBeenCalled();
  });
});

describe('PdfPageReplaceCopy', () => {
  it('says what From page does, by the pages replaced and the file’s pages', () => {
    expect(PdfPageReplaceCopy.takes([2], 'Scan', 2)).toBe("Page 3 takes Scan's page 2.");
    expect(PdfPageReplaceCopy.takes([2, 3, 4, 5], 'Scan', 2)).toBe(
      "Pages 3 to 6 take Scan's pages 2 to 5.",
    );
    expect(PdfPageReplaceCopy.takes([0, 4], 'Scan', 1)).toBe("2 pages take Scan's pages 1 to 2.");
    expect(PdfPageReplaceCopy.title(1, 2)).toBe('Replace page 3');
    expect(PdfPageReplaceCopy.title(4, 0)).toBe('Replace 4 pages');
    expect(PdfPageReplaceCopy.pictureRow('logo.png', 1200, 800)).toBe(
      'logo.png, 1,200 × 800 pixels',
    );
  });
});
