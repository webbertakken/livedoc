// @vitest-environment jsdom
// docs/specs/035-pdf-documents/comments.md "Anchors" (Comment on the selection, a draft, one undo step), "How a thread
// is kept" (replies, edits, resolving and reactions beside the marks), "The comments panel" (rows, go, reopen),
// "Errors" (a full thread), "Telemetry and observability".
import { act, renderHook } from '@testing-library/react';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import type { BlobKey } from '@livedoc/document';
import { Mark, PageName, PdfLiveChanges, PdfThreads, type PageInfo } from '@livedoc/pdf-documents';
import { debugLog } from '@/lib/debug-log';
import type { OfficeCommenter } from '@/lib/office/review/office-commenter';
import { track } from '@/lib/telemetry';
import { pdfChangeableStore } from './pdf-changeable-marks';
import { PDF_THREADS_ORIGIN } from './pdf-comment';
import { pdfMarksStore } from './pdf-marks-store';
import { INSERT_COMMENT } from './pdf-menus';
import { TOO_MANY_MARKS_COPY } from './pdf-surface-copy';
import { pdfUndo } from './pdf-undo';
import type { PdfTextSelected } from './usePdfTextSelection';
import { THREAD_FULL_COPY, usePdfThreads } from './usePdfThreads';

vi.mock('@/lib/telemetry', () => ({ track: vi.fn() }));
vi.mock('@/lib/debug-log', () => ({ debugLog: vi.fn() }));
const refusing = vi.hoisted(() => ({ on: false }));
vi.mock('./pdf-comment', async (actual) => {
  const real = await actual<typeof import('./pdf-comment')>();
  return {
    ...real,
    addCommentedHighlight: (...args: Parameters<typeof real.addCommentedHighlight>) =>
      refusing.on
        ? { ok: false, reason: 'pdf_too_many_marks' }
        : real.addCommentedHighlight(...args),
  };
});

const PAGES = [PageName.ofObject(3), PageName.ofObject(7)].map((name): PageInfo => ({
  name,
  width: 612,
  height: 792,
  rotation: 0,
  label: null,
}));
const ADA: OfficeCommenter = { key: 'k-ada', name: 'Ada', colour: '#123456', mayDeleteAny: false };
const SELECTED: PdfTextSelected = {
  page: 1,
  spans: [],
  quads: [[72, 716, 300, 716, 72, 700, 300, 700]],
  text: 'quarterly results',
  touch: false,
};

function threadsHook({
  commenter = ADA,
  selectedText = SELECTED,
}: { commenter?: OfficeCommenter | null; selectedText?: PdfTextSelected | null } = {}) {
  const doc = PdfLiveChanges.load();
  const undo = pdfUndo(doc);
  const ready = {
    pages: PAGES,
    storedFile: 'a'.repeat(64) as BlobKey,
    binding: { doc } as never,
    undo,
  };
  const marks = pdfChangeableStore(doc, pdfMarksStore(doc));
  const clearSelection = vi.fn();
  const showPage = vi.fn();
  const onProblem = vi.fn();
  const hook = renderHook(
    ({ chosen, text }: { chosen: readonly string[]; text: PdfTextSelected | null }) =>
      usePdfThreads({
        ready,
        commenter,
        marks,
        selectedText: text,
        clearSelection,
        chosen,
        showPage,
        onProblem,
      }),
    { initialProps: { chosen: [] as readonly string[], text: selectedText } },
  );
  const current = () => hook.result.current;
  /** Comment on the selection, then send `text`; the new thread's mark id. */
  const begin = (text = 'Why?') => {
    act(() => current().actions[INSERT_COMMENT]!.run());
    act(() => current().send(text, []));
    return current().selected!;
  };
  return { hook, doc, undo, current, begin, clearSelection, showPage, onProblem };
}

beforeEach(() => {
  vi.mocked(track).mockClear();
  vi.mocked(debugLog).mockClear();
  refusing.on = false;
});

describe('usePdfThreads', () => {
  it('opens a draft on the selected text and, sent, makes the highlight and its thread as one step', () => {
    const { current, doc, undo, clearSelection } = threadsHook();
    act(() => current().actions[INSERT_COMMENT]!.run());
    expect(current().draft).toEqual({
      page: 1,
      selection: { text: 'quarterly results', quads: SELECTED.quads },
    });
    act(() => current().send('Why?', []));
    const mark = current().selected!;
    expect(current().draft).toBeNull();
    expect(clearSelection).toHaveBeenCalled();
    expect(PdfLiveChanges.marks(doc)[0]).toMatchObject({ id: mark, page: PAGES[1]!.name });
    expect(current().rows).toEqual([
      expect.objectContaining({ id: mark, label: "on 'quarterly results', page 2" }),
    ]);
    expect(track).toHaveBeenCalledWith('Comment', 'Added', 'Pdf');
    expect(debugLog).toHaveBeenCalledWith(`[pdf] thread-begun mark=${mark} mentions=0`);
    act(() => undo.undo());
    expect(current().threads).toEqual([]);
  });

  it('keeps a draft’s mentions on its first comment', () => {
    const { current } = threadsHook();
    act(() => current().actions[INSERT_COMMENT]!.run());
    act(() => current().send('@bo look', [{ userId: 'u', name: 'Bo', handle: 'bo' }]));
    expect(current().threads[0]!.comments[0]!.mentions).toHaveLength(1);
  });

  it('drops a draft on Cancel, and sends nothing without one', () => {
    const { current, doc } = threadsHook();
    act(() => current().send('nothing', []));
    act(() => current().actions[INSERT_COMMENT]!.run());
    act(() => current().cancel());
    expect(current().draft).toBeNull();
    expect(PdfThreads.read(doc)).toEqual([]);
  });

  it('dims Comment with nothing selected, and offers it to nobody who may not comment', () => {
    expect(threadsHook({ selectedText: null }).current().actions[INSERT_COMMENT]!.disabled).toBe(
      true,
    );
    const viewer = threadsHook({ commenter: null });
    expect(viewer.current().actions[INSERT_COMMENT]).toBeUndefined();
    act(() => viewer.current().reply('m', 'x'));
    expect(viewer.current().threads).toEqual([]);
  });

  it('says why when the PDF holds the most marks it may', () => {
    refusing.on = true;
    const { current, onProblem } = threadsHook();
    act(() => current().actions[INSERT_COMMENT]!.run());
    act(() => current().send('Why?', []));
    expect(onProblem).toHaveBeenCalledWith(TOO_MANY_MARKS_COPY);
    expect(current().selected).toBeNull();
    expect(debugLog).toHaveBeenCalledWith('[pdf] thread-refused reason=pdf_too_many_marks');
  });

  it('replies, edits keeping mentions still named, reacts and deletes, never as an undo step', () => {
    const { current, begin, doc, undo } = threadsHook();
    const mark = begin();
    const origins: unknown[] = [];
    doc.on('afterTransaction', (t: { origin: unknown }) => origins.push(t.origin));
    const bo = { userId: 'u', name: 'Bo', handle: 'bo' };
    act(() => current().reply(mark, '@bo see', [bo]));
    const reply = current().threads[0]!.comments[1]!;
    act(() => current().edit(mark, reply.id, 'no one now'));
    expect(current().threads[0]!.comments[1]).toMatchObject({ text: 'no one now' });
    expect(current().threads[0]!.comments[1]!.mentions).toBeUndefined();
    act(() => current().edit(mark, current().threads[0]!.comments[0]!.id, 'plain'));
    act(() => current().react(mark, reply.id, '👍', true));
    expect(current().threads[0]!.comments[1]!.reactions).toEqual({ '👍': ['k-ada'] });
    expect(current().names.get('k-ada')).toBe('Ada');
    act(() => current().react(mark, reply.id, '👍', false));
    act(() => current().remove(mark, reply.id));
    expect(current().threads[0]!.comments).toHaveLength(1);
    expect(origins.every((o) => o === PDF_THREADS_ORIGIN)).toBe(true);
    expect(track).toHaveBeenCalledWith('Comment', 'Added', 'PdfReaction');
    expect(track).toHaveBeenCalledWith('Comment', 'Deleted', 'Pdf');
    expect(undo.get().canUndo).toBe(true);
    act(() => undo.undo());
    expect(current().threads).toEqual([]);
  });

  it('resolves a thread, letting it go, and reopens it from the panel', () => {
    const { current, begin } = threadsHook();
    const mark = begin();
    act(() => current().resolve(mark, true));
    expect(current().selected).toBeNull();
    expect(current().rows[0]!.resolved).toBe(true);
    expect(track).toHaveBeenCalledWith('Comment', 'Resolved', 'Pdf');
    act(() => current().reopen(mark));
    expect(current().rows[0]!.resolved).toBe(false);
    expect(track).toHaveBeenCalledWith('Comment', 'Unresolved', 'Pdf');
    act(() => current().resolve('no-such', true));
    expect(debugLog).not.toHaveBeenCalledWith('[pdf] thread-resolved mark=no-such resolved=true');
  });

  it('refuses a reply to a full thread with the words the spec gives', () => {
    const { current, begin, doc, onProblem } = threadsHook();
    const mark = begin();
    const by = { key: 'k', name: 'B', colour: '#1' };
    act(() =>
      doc.transact(() => {
        for (let i = 1; i < 500; i += 1)
          PdfThreads.reply(doc, mark, { id: `r${i}`, text: 'x', at: i, author: by }, null);
      }),
    );
    act(() => current().reply(mark, 'one more'));
    expect(onProblem).toHaveBeenCalledWith(THREAD_FULL_COPY);
    expect(current().threads[0]!.comments).toHaveLength(500);
  });

  it('goes to a thread’s page, steps between open threads, and lets the card go', () => {
    const { current, hook, doc, begin, showPage } = threadsHook();
    const first = begin('one');
    const second = begin('two');
    act(() => current().go(first));
    expect(showPage).toHaveBeenCalledWith(1);
    expect(current().selected).toBe(first);
    act(() => current().step(true));
    expect(current().selected).toBe(second);
    act(() => current().step(false));
    expect(current().selected).toBe(first);
    act(() => current().letGo());
    expect(current().selected).toBeNull();
    showPage.mockClear();
    act(() => current().select(first));
    expect(current().selected).toBe(first);
    expect(showPage).not.toHaveBeenCalled();
    act(() => current().letGo());
    // A chosen mark with a thread shows its card; one whose mark is gone is gone to without a page.
    hook.rerender({ chosen: [second], text: SELECTED });
    expect(current().selected).toBe(second);
    act(() => PdfLiveChanges.removeMark(doc, second));
    showPage.mockClear();
    act(() => current().go(second));
    expect(showPage).not.toHaveBeenCalled();
    act(() => current().step(true));
    expect(current().selected).toBe(first);
  });

  it('steps nowhere with no open thread', () => {
    const { current, begin } = threadsHook();
    const mark = begin();
    act(() => current().resolve(mark, true));
    act(() => current().step(true));
    expect(current().selected).toBeNull();
  });
});

it('reads a file’s own mark as a thread’s anchor too', () => {
  const doc = PdfLiveChanges.load();
  const marks = pdfChangeableStore(doc, pdfMarksStore(doc));
  marks.putFileMarks(PAGES[0]!.name, [
    Mark.shape('ellipse', {
      id: 'o:12',
      page: PAGES[0]!.name,
      rect: [0, 0, 9, 9],
      width: 1,
      opacity: 1,
      author: 'File',
      createdAt: 1,
      colour: '#123456',
    })!,
  ]);
  PdfThreads.begin(
    doc,
    'o:12',
    { id: 'c', text: 'hi', at: 1, author: { key: 'k', name: 'B', colour: '#1' } },
    null,
  );
  const { result } = renderHook(() =>
    usePdfThreads({
      ready: {
        pages: PAGES,
        storedFile: 'a'.repeat(64) as BlobKey,
        binding: { doc } as never,
        undo: pdfUndo(doc),
      },
      commenter: null,
      marks,
      selectedText: null,
      clearSelection: () => {},
      chosen: [],
      showPage: () => {},
      onProblem: () => {},
    }),
  );
  expect(result.current.rows[0]).toMatchObject({ id: 'o:12', label: 'on an area, page 1' });
});
