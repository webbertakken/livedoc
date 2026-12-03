// @vitest-environment jsdom
// docs/specs/035-pdf-documents/comments.md "Threads" (Unread: another's or the file's comment not seen; Seen; Mark as
// unread; kept in this browser for its latest PDFs) and "The comments panel" (A tick).
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import type { OfficeComment } from '@livedoc/document';
import type { PdfThread } from '@livedoc/pdf-documents';
import { debugLog } from '@/lib/debug-log';
import {
  PDF_READING_DOCUMENTS_MAX,
  PDF_READING_KEY,
  PdfReading,
  pdfReadingStore,
  readPdfReading,
  writePdfReading,
} from './pdf-reading';

vi.mock('@/lib/debug-log', () => ({ debugLog: vi.fn() }));

const comment = (id: string, key?: string): OfficeComment => ({
  id,
  text: id,
  at: 1,
  author: { name: 'A', colour: '#123', ...(key ? { key } : { fromFile: true as const }) },
});

const thread = (mark: string, ...comments: OfficeComment[]): PdfThread => ({
  mark,
  resolved: false,
  comments,
  states: [],
});

describe('PdfReading', () => {
  const mine = thread('m', comment('1', 'me'));
  const theirs = thread('t', comment('1', 'me'), comment('2', 'them'));
  const files = thread('f', comment('9'));

  it('never reads a thread of only your comments as unread', () => {
    expect(PdfReading.isUnread(PdfReading.empty, mine, 'me')).toBe(false);
  });

  it("reads another's and a file's comment unread until seen", () => {
    expect(PdfReading.isUnread(PdfReading.empty, theirs, 'me')).toBe(true);
    expect(PdfReading.isUnread(PdfReading.empty, files, 'me')).toBe(true);
    const read = PdfReading.see(PdfReading.see(PdfReading.empty, theirs), files);
    expect(PdfReading.isUnread(read, theirs, 'me')).toBe(false);
    expect(PdfReading.isUnread(read, files, 'me')).toBe(false);
  });

  it('reads every comment as another’s for a reader with no key', () => {
    expect(PdfReading.isUnread(PdfReading.empty, mine, '')).toBe(true);
  });

  it('reads a reply arriving after it was seen as unread', () => {
    const read = PdfReading.see(PdfReading.empty, theirs);
    const more = thread('t', ...theirs.comments, comment('3', 'them'));
    expect(PdfReading.isUnread(read, more, 'me')).toBe(true);
  });

  it('keeps the same reading where nothing was new', () => {
    const read = PdfReading.see(PdfReading.empty, theirs);
    expect(PdfReading.see(read, theirs)).toBe(read);
  });

  it('makes a thread unread again, and leaves one never seen alone', () => {
    const read = PdfReading.see(PdfReading.empty, theirs);
    expect(PdfReading.isUnread(PdfReading.unsee(read, 't'), theirs, 'me')).toBe(true);
    expect(PdfReading.unsee(read, 'x')).toBe(read);
  });

  it('ticks a thread and takes the tick back', () => {
    const ticked = PdfReading.toggleTick(PdfReading.empty, 't');
    expect(PdfReading.isTicked(ticked, 't')).toBe(true);
    expect(PdfReading.isTicked(PdfReading.toggleTick(ticked, 't'), 't')).toBe(false);
  });

  it('keeps only the threads there are', () => {
    const read = PdfReading.toggleTick(PdfReading.see(PdfReading.empty, theirs), 'gone');
    expect(PdfReading.prune(read, new Set(['t', 'gone']))).toBe(read);
    expect(PdfReading.prune(read, new Set(['t']))).toEqual({ seen: read.seen, ticked: [] });
    expect(PdfReading.prune(read, new Set(['gone']))).toEqual({ seen: {}, ticked: ['gone'] });
  });
});

describe('a reading kept in this browser', () => {
  beforeEach(() => localStorage.clear());
  afterEach(() => vi.restoreAllMocks());

  it('reads back what was written, by the document', () => {
    const reading = { seen: { m: ['1'] }, ticked: ['m'] };
    writePdfReading('d1', reading);
    expect(readPdfReading('d1')).toEqual(reading);
    expect(readPdfReading('d2')).toEqual(PdfReading.empty);
  });

  it('keeps the latest PDFs alone', () => {
    for (let i = 0; i <= PDF_READING_DOCUMENTS_MAX; i += 1)
      writePdfReading(`d${i}`, { seen: {}, ticked: [`m${i}`] }, i);
    expect(readPdfReading('d0')).toEqual(PdfReading.empty);
    expect(readPdfReading(`d${PDF_READING_DOCUMENTS_MAX}`).ticked).toEqual([
      `m${PDF_READING_DOCUMENTS_MAX}`,
    ]);
  });

  it('reads what is not a reading as none', () => {
    localStorage.setItem(PDF_READING_KEY, 'not json');
    expect(readPdfReading('d1')).toEqual(PdfReading.empty);
    localStorage.setItem(PDF_READING_KEY, 'null');
    expect(readPdfReading('d1')).toEqual(PdfReading.empty);
    localStorage.setItem(
      PDF_READING_KEY,
      JSON.stringify({
        a: null,
        b: { seen: null, ticked: [], at: 1 },
        c: { seen: {}, ticked: [1], at: 1 },
        d: { seen: {}, ticked: [], at: 'x' },
        e: { seen: { m: [2] }, ticked: [], at: 1 },
        f: { seen: { m: ['1'] }, ticked: [], at: 1 },
      }),
    );
    for (const id of ['a', 'b', 'c', 'd', 'e'])
      expect(readPdfReading(id)).toEqual(PdfReading.empty);
    expect(readPdfReading('f')).toEqual({ seen: { m: ['1'] }, ticked: [] });
  });

  it('says so where the browser keeps nothing, and goes on', () => {
    vi.spyOn(Storage.prototype, 'setItem').mockImplementation(() => {
      throw new Error('full');
    });
    writePdfReading('d1', PdfReading.empty);
    expect(debugLog).toHaveBeenCalledWith('[pdf] reading-not-kept Error: full');
  });
});

describe('pdfReadingStore', () => {
  beforeEach(() => {
    localStorage.clear();
    pdfReadingStore.reset();
  });

  it('reads a document once, holds it, and tells its readers of a change', () => {
    writePdfReading('d', { seen: {}, ticked: ['m'] });
    const first = pdfReadingStore.get('d');
    expect(first.ticked).toEqual(['m']);
    expect(pdfReadingStore.get('d')).toBe(first);
    const heard = vi.fn();
    const stop = pdfReadingStore.subscribe(heard);
    pdfReadingStore.set('d', first);
    expect(heard).not.toHaveBeenCalled();
    pdfReadingStore.set('d', PdfReading.empty);
    expect(heard).toHaveBeenCalledTimes(1);
    expect(readPdfReading('d')).toEqual(PdfReading.empty);
    stop();
    pdfReadingStore.set('d', first);
    expect(heard).toHaveBeenCalledTimes(1);
  });
});
