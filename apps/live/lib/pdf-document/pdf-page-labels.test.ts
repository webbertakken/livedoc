import { beforeEach, describe, expect, it, vi } from 'vitest';
import { PageName, PdfLiveChanges, type PageLabelRange } from '@livedoc/pdf-documents';
import { applyPdfPageLabels, PdfFileLabels, pdfLabelsShown, relabelled } from './pdf-page-labels';
import { deletePdfPages } from './pdf-page-delete';
import { movePdfPages } from './pdf-page-move';
import { reversePdfPages } from './pdf-page-reverse';
import { pdfUndo } from './pdf-undo';

// docs/specs/035-pdf-documents/organising-pages.md "Page labels", "Telemetry and observability".

const { track, debugLog } = vi.hoisted(() => ({ track: vi.fn(), debugLog: vi.fn() }));
vi.mock('@/lib/telemetry', () => ({ track }));
vi.mock('@/lib/debug-log', () => ({ debugLog }));

const STORED = [3, 5, 8, 13].map(PageName.ofObject);
const roman: PageLabelRange = { style: 'i', prefix: '', start: 1 };
const decimal: PageLabelRange = { style: '1', prefix: '', start: 1 };

/** A person over four stored pages labelled i, ii, 1, 2 by the file, or unread where `read` is false. */
function person(read = true) {
  const doc = PdfLiveChanges.load();
  if (read)
    PdfFileLabels.hold(doc, STORED, [
      { at: 0, range: roman },
      { at: 2, range: decimal },
    ]);
  const undo = pdfUndo(doc);
  const order = () => PdfLiveChanges.pageOrder(doc, STORED);
  const shown = () => pdfLabelsShown(doc, order());
  const pages = () => order().map((name) => ({ name }));
  return { doc, undo, order, shown, pages };
}

beforeEach(() => {
  track.mockClear();
  debugLog.mockClear();
});

describe('pdfLabelsShown', () => {
  it('shows the file’s labels, and none until they are read', () => {
    expect(person().shown()).toEqual(['i', 'ii', '1', '2']);
    expect(person(false).shown()).toBeNull();
  });
});

describe('applyPdfPageLabels', () => {
  it('labels a range as one step, the page after keeping its label, counted and logged; undo takes it back', () => {
    const { doc, undo, order, shown } = person();
    const range: PageLabelRange = { style: 'A', prefix: 'S-', start: 1 };
    expect(applyPdfPageLabels({ doc, undo, pages: order() }, { first: 1, last: 2, range })).toBe(2);
    expect(shown()).toEqual(['i', 'S-A', 'S-B', '2']);
    expect(track).toHaveBeenCalledWith('Pdf', 'Changed', 'Pages.Labelled');
    expect(debugLog).toHaveBeenCalledWith('[pdf] pages op=label count=2');
    undo.undo();
    expect(shown()).toEqual(['i', 'ii', '1', '2']);
    expect(PdfLiveChanges.isEmpty(doc)).toBe(true);
  });

  it('changes nothing where the labels are already so', () => {
    const { doc, undo, order } = person();
    expect(
      applyPdfPageLabels({ doc, undo, pages: order() }, { first: 0, last: 1, range: roman }),
    ).toBe(0);
    expect(PdfLiveChanges.isEmpty(doc)).toBe(true);
  });

  it('waits for the file’s own ranges', () => {
    const { doc, undo, order } = person(false);
    expect(
      applyPdfPageLabels({ doc, undo, pages: order() }, { first: 0, last: 0, range: roman }),
    ).toBeNull();
    expect(debugLog).toHaveBeenCalledWith('[pdf] page-labels-unread op=label');
  });
});

describe('a range whose first page moves or goes', () => {
  it('stays at its place as its first page moves, in the move’s step', () => {
    const { doc, undo, shown, pages } = person();
    // The body's first page, "1", moved to the end.
    movePdfPages({ doc, undo, storedPages: STORED, pages: pages() }, [STORED[2]!], 4);
    expect(shown()).toEqual(['i', 'ii', '1', '2']);
    expect(debugLog).toHaveBeenCalledWith('[pdf] page-labels-passed count=2');
    undo.undo();
    expect(shown()).toEqual(['i', 'ii', '1', '2']);
    expect(PdfLiveChanges.isEmpty(doc)).toBe(true);
  });

  it('passes to the page after it as its first page is deleted', () => {
    const { doc, undo, shown, pages } = person();
    deletePdfPages({ doc, undo, pages: pages() }, [STORED[2]!], 'Ada');
    expect(shown()).toEqual(['i', 'ii', '1']);
    undo.undo();
    expect(PdfLiveChanges.isEmpty(doc)).toBe(true);
  });

  it('keeps every range at its place as the pages are reversed', () => {
    const { doc, undo, shown } = person();
    reversePdfPages({ doc, undo, storedPages: STORED }, STORED);
    expect(shown()).toEqual(['i', 'ii', '1', '2']);
  });

  it('passes on only the ranges set here until the file’s are read, saying so', () => {
    const { doc, undo, pages } = person(false);
    deletePdfPages({ doc, undo, pages: pages() }, [STORED[0]!], 'Ada');
    expect(debugLog).toHaveBeenCalledWith('[pdf] page-labels-unread op=delete');
    expect(PdfLiveChanges.pageLabels(doc).size).toBe(0);
  });
});

describe('relabelled', () => {
  const pages = [
    { name: STORED[0]!, label: null },
    { name: STORED[1]!, label: 'ii' },
  ];

  it('gives the pages their labels, the same list where none changes', () => {
    expect(relabelled(pages, [null, 'ii'])).toBe(pages);
    expect(relabelled(pages, null)).toBe(pages);
    const now = relabelled(pages, ['i', 'ii']);
    expect(now.map(({ label }) => label)).toEqual(['i', 'ii']);
    expect(now[1]).toBe(pages[1]);
  });
});
