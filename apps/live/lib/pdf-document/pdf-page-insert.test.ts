import { beforeEach, describe, expect, it, vi } from 'vitest';
import {
  ADDED_LOOK,
  AddedTextBox,
  Mark,
  PageCopy,
  PageName,
  PdfChange,
  PdfChangeset,
  PdfLiveChanges,
  pageReplaceChanges,
  type PageContent,
  type PageInfo,
} from '@livedoc/pdf-documents';
import type { BlobKey } from '@livedoc/document';
import {
  duplicatePdfPages,
  insertBlankPdfPage,
  insertClipboardPages,
  insertPdfFilePages,
} from './pdf-page-insert';
import { pdfUndo } from './pdf-undo';

// docs/specs/035-pdf-documents/organising-pages.md "Moving and duplicating", "Inserting", "Together", "Telemetry and
// observability".

const { track, debugLog } = vi.hoisted(() => ({ track: vi.fn(), debugLog: vi.fn() }));
vi.mock('@/lib/telemetry', () => ({ track }));
vi.mock('@/lib/debug-log', () => ({ debugLog }));

const STORED = [3, 5, 8].map(PageName.ofObject);
const SIZES: Pick<PageInfo, 'width' | 'height'>[] = [
  { width: 612, height: 792 },
  { width: 842, height: 595 },
  { width: 400, height: 400 },
];

function person(doc = PdfLiveChanges.load()) {
  const undo = pdfUndo(doc);
  let next = 0;
  const inserting = () => ({
    doc,
    undo,
    storedPages: STORED,
    pages: PdfLiveChanges.pageOrder(doc, STORED).map((name) => ({
      name,
      ...(SIZES[STORED.indexOf(name)] ?? { width: 100, height: 100 }),
    })),
    freshId: () => `id${(next += 1)}`,
  });
  return { doc, undo, inserting, order: () => PdfLiveChanges.pageOrder(doc, STORED) };
}

const highlight = (id: string, page: PageName, group?: string) =>
  Mark.highlight({
    id,
    page,
    quads: [[74, 730, 180, 730, 74, 718, 180, 718]],
    text: 'Page',
    colour: '#fdf1a9',
    opacity: 1,
    author: 'Ada',
    createdAt: Date.UTC(2026, 11, 19, 9, 0, 0),
    ...(group ? { group } : {}),
  })!;

beforeEach(() => {
  track.mockClear();
  debugLog.mockClear();
});

describe('duplicatePdfPages', () => {
  it('puts a copy after the page, as one step, counted and logged, its first copy number 2', () => {
    const { doc, undo, inserting, order } = person();
    const done = duplicatePdfPages(inserting(), [STORED[1]!], 2, new Map());
    expect(done).toEqual({ ok: true, count: 1, name: 'n:id1', first: 2 });
    expect(order()).toEqual([STORED[0], STORED[1], 'n:id1', STORED[2]]);
    expect(PdfLiveChanges.pagePlaces(doc).get('n:id1')).toMatchObject({
      from: { page: STORED[1] },
      copy: 2,
    });
    expect(track).toHaveBeenCalledWith('Pdf', 'Changed', 'Pages.Duplicated');
    expect(debugLog).toHaveBeenCalledWith('[pdf] pages op=duplicate count=1');
    undo.undo();
    expect(order()).toEqual(STORED);
  });

  // organising-pages.md "Moving and duplicating": what a copy holds, its turn and its boxes among it.
  it('gives the next duplicate the next copy number, and copies the turn and boxes of the page', () => {
    const { doc, inserting } = person();
    PdfChangeset.apply(doc, [PdfChange.turnPage(STORED[0]!, null, 90)!]);
    PdfChangeset.apply(doc, [
      PdfChange.setPageBox(
        STORED[0]!,
        PdfLiveChanges.pageEntry(doc, STORED[0]!),
        'crop',
        [10, 10, 200, 300],
      )!,
    ]);
    duplicatePdfPages(inserting(), [STORED[0]!], 1, new Map());
    duplicatePdfPages(inserting(), [STORED[0]!], 1, new Map());
    const places = PdfLiveChanges.pagePlaces(doc);
    expect([places.get('n:id1')?.copy, places.get('n:id2')?.copy]).toEqual([2, 3]);
    expect(PdfLiveChanges.pageTurns(doc).get('n:id1')).toBe(90);
    expect(PdfLiveChanges.pageBoxes(doc).get('n:id2')).toEqual({ crop: [10, 10, 200, 300] });
  });

  // organising-pages.md "Deleting, extracting and replacing": a duplicate of a replaced page takes its content.
  it('copies the content of a replaced page', () => {
    const { doc, inserting } = person();
    const content = {
      file: 'c'.repeat(64) as BlobKey,
      index: 2,
      box: [0, 0, 612, 792] as const,
      turn: 0 as const,
    };
    PdfChangeset.apply(doc, pageReplaceChanges(doc, STORED[0]!, content));
    duplicatePdfPages(inserting(), [STORED[0]!], 1, new Map());
    expect(PdfLiveChanges.pageContents(doc).get('n:id1')).toEqual(content);
  });

  it('copies the marks on the page, a mark of the file changed here under the name its copy has', () => {
    const { doc, inserting } = person();
    PdfLiveChanges.addMark(doc, highlight('made-here', STORED[0]!, 'o:12'));
    PdfLiveChanges.addMark(doc, highlight('o:12', STORED[0]!));
    PdfLiveChanges.addMark(doc, highlight('elsewhere', STORED[1]!));
    PdfChangeset.apply(doc, [
      PdfChange.removeFromFile('o:12', 'mark'),
      PdfChange.removeFromFile('o:40', 'link'),
      PdfChange.removeFromFile('o:99', 'mark'),
    ]);
    const files = new Map([[STORED[0]!, ['o:12', 'o:40']]]);
    duplicatePdfPages(inserting(), [STORED[0]!], 1, files);
    const onCopy = PdfLiveChanges.marks(doc).filter((mark) => mark.page === 'n:id1');
    const fileCopy = PageCopy.markName('n:id1', 'o:12');
    expect(onCopy.map(({ id }) => id).sort()).toEqual([fileCopy, 'id2'].sort());
    expect(onCopy.find(({ id }) => id === 'id2')?.group).toBe(fileCopy);
    const removed = PdfLiveChanges.removed(doc);
    expect(removed.get(fileCopy)).toBe('mark');
    expect(removed.get(PageCopy.markName('n:id1', 'o:40'))).toBe('link');
    expect(removed.has(PageCopy.markName('n:id1', 'o:99'))).toBe(false);
    // Threads and comments stay with the page copied.
    expect(PdfLiveChanges.marks(doc).filter((m) => m.page === STORED[1])).toHaveLength(1);
  });

  it('refuses past the most pages a PDF holds, writing nothing', () => {
    const { doc, inserting } = person();
    const many = {
      ...inserting(),
      pages: Array.from({ length: 100_000 }, () => inserting().pages[0]!),
    };
    expect(duplicatePdfPages(many, [STORED[0]!], 1, new Map())).toEqual({
      ok: false,
      refusal: 'too-many',
    });
    expect(PdfLiveChanges.isEmpty(doc)).toBe(true);
    expect(debugLog).toHaveBeenCalledWith('[pdf] pages-refused reason=too-many');
  });

  it('duplicates nothing where no page named is shown', () => {
    const { inserting } = person();
    expect(duplicatePdfPages(inserting(), ['p:999'], 1, new Map())).toBeNull();
  });
});

describe('insertBlankPdfPage', () => {
  it('inserts a page of the size of the page before it, where asked', () => {
    const { doc, inserting, order } = person();
    expect(insertBlankPdfPage(inserting(), 1, 'after')).toMatchObject({ ok: true, first: 2 });
    expect(PdfLiveChanges.pagePlaces(doc).get('n:id1')?.from).toEqual({ size: [842, 595] });
    expect(order()).toEqual([STORED[0], STORED[1], 'n:id1', STORED[2]]);
    insertBlankPdfPage(inserting(), 1, 'before');
    expect(PdfLiveChanges.pagePlaces(doc).get('n:id2')?.from).toEqual({ size: [612, 792] });
    insertBlankPdfPage(inserting(), 1, 'start');
    expect(PdfLiveChanges.pagePlaces(doc).get('n:id3')?.from).toEqual({ size: [612, 792] });
    insertBlankPdfPage(inserting(), 1, 'end');
    expect(order()[0]).toBe('n:id3');
    expect(order().at(-1)).toBe('n:id4');
    expect(track).toHaveBeenCalledWith('Pdf', 'Added', 'Pages.Blank');
    expect(debugLog).toHaveBeenCalledWith('[pdf] pages op=insert count=1');
  });
});

describe('insertPdfFilePages', () => {
  const FILE = 'f'.repeat(64) as BlobKey;

  it('inserts the pages chosen of a file where asked, one step, all of one copy number', () => {
    const { doc, undo, inserting, order } = person();
    duplicatePdfPages(inserting(), [STORED[0]!], 1, new Map());
    const inserted = insertPdfFilePages(inserting(), 2, 'after', FILE, [2, 0]);
    expect(inserted).toMatchObject({ ok: true, count: 2, name: 'n:id2', first: 3 });
    const places = PdfLiveChanges.pagePlaces(doc);
    expect(places.get('n:id2')).toMatchObject({ from: { file: FILE, index: 2 }, copy: 3 });
    expect(places.get('n:id3')).toMatchObject({ from: { file: FILE, index: 0 }, copy: 3 });
    expect(order()).toEqual([STORED[0], 'n:id1', STORED[1], 'n:id2', 'n:id3', STORED[2]]);
    expect(track).toHaveBeenCalledWith('Pdf', 'Added', 'Pages.Pdf');
    expect(debugLog).toHaveBeenCalledWith('[pdf] pages op=insert count=2');
    undo.undo();
    expect(order()).toEqual([STORED[0], 'n:id1', STORED[1], STORED[2]]);
  });

  it('inserts at the start and the end, and nothing where no page is chosen', () => {
    const { inserting, order } = person();
    insertPdfFilePages(inserting(), 1, 'start', FILE, [0]);
    insertPdfFilePages(inserting(), 1, 'end', FILE, [1]);
    expect(order()[0]).toBe('n:id1');
    expect(order().at(-1)).toBe('n:id2');
    expect(insertPdfFilePages(inserting(), 1, 'end', FILE, [])).toBeNull();
  });
});

describe('insertClipboardPages', () => {
  const PICTURE = 'a'.repeat(64) as BlobKey;
  const box = AddedTextBox.of({ at: { x: 72, y: 700 }, width: 400, size: 12, font: 'Arimo' }, [
    { text: 'Copied words', look: ADDED_LOOK },
  ]);

  it('inserts a picture’s page of its size holding it, as one step, counted and logged', () => {
    const { doc, undo, inserting, order } = person();
    const content: PageContent = {
      picture: { key: PICTURE, type: 'png', width: 800, height: 600 },
      box: [0, 0, 600, 450],
      turn: 0,
    };
    const inserted = insertClipboardPages(inserting(), 0, 'after', [{ size: [600, 450], content }]);
    expect(inserted).toEqual({ ok: true, count: 1, name: 'n:id1', first: 1 });
    expect(PdfLiveChanges.pagePlaces(doc).get('n:id1')?.from).toEqual({ size: [600, 450] });
    expect(PdfLiveChanges.pageContents(doc).get('n:id1')).toEqual(content);
    expect(track).toHaveBeenCalledWith('Pdf', 'Added', 'Pages.Clipboard');
    undo.undo();
    expect(order()).toEqual(STORED);
    expect(PdfLiveChanges.pageContents(doc).size).toBe(0);
  });

  it('inserts pages of text, a box each, with their pages in one step', () => {
    const { doc, undo, inserting, order } = person();
    insertClipboardPages(inserting(), 2, 'end', [
      { size: [400, 400], box },
      { size: [400, 400], box },
    ]);
    expect(order().slice(-2)).toEqual(['n:id1', 'n:id2']);
    const boxes = PdfLiveChanges.textBoxEdits(doc);
    expect(boxes.map(({ page, object }) => [page, object])).toEqual([
      ['n:id1', 'n:id3'],
      ['n:id2', 'n:id4'],
    ]);
    expect(boxes[0]!.edit).toEqual(box);
    undo.undo();
    expect(order()).toEqual(STORED);
    expect(PdfLiveChanges.textBoxEdits(doc)).toEqual([]);
  });
});
