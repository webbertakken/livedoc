// @vitest-environment jsdom
// docs/specs/035-pdf-documents/comments.md "Anchors" (Comment on the selection, a draft, one undo step), "How a thread
// is kept" (replies, edits, resolving and reactions beside the marks), "The comments panel" (rows, go, reopen),
// "Errors" (a full thread), "Telemetry and observability".
import { act, renderHook } from '@testing-library/react';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import {
  FILE_AUTHOR_COLOUR,
  type BlobKey,
  type CommentMention,
  type OfficeComment,
} from '@livedoc/document';
import {
  Mark,
  PageName,
  PdfLiveChanges,
  PageText,
  PdfThreads,
  type FileThread,
  type PageInfo,
  PageReading,
} from '@livedoc/pdf-documents';
import { debugLog } from '@/lib/debug-log';
import type { OfficeCommenter } from '@/lib/office/review/office-commenter';
import type { CommentNotifySend } from '@/lib/office/review/useCommentNotify';
import { track } from '@/lib/telemetry';
import { pdfChangeableStore } from './pdf-changeable-marks';
import { PDF_THREADS_ORIGIN } from './pdf-comment';
import { pdfMarksStore } from './pdf-marks-store';
import { INSERT_COMMENT, REPLACE_TEXT } from './pdf-menus';
import { NO_TEXT_TO_INSERT_COPY, TOO_MANY_MARKS_COPY } from './pdf-surface-copy';
import { pdfUndo } from './pdf-undo';
import type { PdfPageTexts } from './pdf-page-texts';
import type { PdfTextSelected } from './usePdfTextSelection';
import { THREAD_FULL_COPY, usePdfThreads, type PdfPlacingTools } from './usePdfThreads';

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
  tools = null,
  texts = null,
  notify,
  fileThreads = [],
}: {
  commenter?: OfficeCommenter | null;
  selectedText?: PdfTextSelected | null;
  tools?: PdfPlacingTools | null;
  texts?: PdfPageTexts | null;
  notify?: CommentNotifySend;
  fileThreads?: readonly FileThread[];
} = {}) {
  const doc = PdfLiveChanges.load();
  const undo = pdfUndo(doc);
  const ready = {
    pages: PAGES,
    storedPages: PAGES.map(({ name }) => name),
    storedFile: 'a'.repeat(64) as BlobKey,
    binding: { doc } as never,
    undo,
    engine: { fileThreads: () => Promise.resolve(fileThreads) },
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
        tools,
        texts,
        notify,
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
    // Resolve gives Completed and Reopen None, each the commenter's (comments.md "How a thread is kept").
    expect(current().threads[0]!.states.map((s) => [s.state, s.by.name])).toEqual([
      ['Completed', 'Ada'],
      ['None', 'Ada'],
    ]);
  });

  it('gives a thread a state from its menu, Accepted letting it go and Rejected reopening it', () => {
    const { current, begin } = threadsHook();
    const mark = begin();
    act(() => current().setState(mark, 'Accepted'));
    expect(current().selected).toBeNull();
    expect(current().rows[0]!.resolved).toBe(true);
    expect(track).toHaveBeenCalledWith('Comment', 'Changed', 'PdfState.Accepted');
    expect(debugLog).toHaveBeenCalledWith(
      `[pdf] thread-state mark=${mark} state=Accepted done=true`,
    );
    act(() => current().setState(mark, 'Rejected'));
    expect(current().rows[0]!.resolved).toBe(false);
    expect(current().threads[0]!.states.at(-1)).toMatchObject({
      state: 'Rejected',
      by: { key: 'k-ada' },
    });
    act(() => current().setState('no-such', 'None'));
    expect(debugLog).toHaveBeenCalledWith('[pdf] thread-state mark=no-such state=None done=false');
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

  it('steps nowhere with no open thread, a mark without comments never a step', () => {
    const { current, begin, doc } = threadsHook();
    const mark = begin();
    act(() => current().resolve(mark, true));
    act(() => {
      PdfLiveChanges.addMark(
        doc,
        Mark.shape('rectangle', {
          id: 'bare',
          page: PAGES[0]!.name,
          rect: [0, 0, 50, 50],
          width: 1,
          opacity: 1,
          author: 'Ada',
          createdAt: 1,
          colour: '#123456',
        })!,
      );
    });
    expect(current().rows.some((row) => row.id === 'bare' && row.bare)).toBe(true);
    act(() => current().step(true));
    expect(current().selected).toBeNull();
  });
});

// comments.md "Anchors": any mark may gain a thread, its composer's card opened by a press or by Comment.
describe('a mark gaining a thread', () => {
  const drawn = (doc: ReturnType<typeof PdfLiveChanges.load>, id = 'm1') => {
    PdfLiveChanges.addMark(
      doc,
      Mark.shape('rectangle', {
        id,
        page: PAGES[0]!.name,
        rect: [0, 0, 50, 50],
        width: 1,
        opacity: 1,
        author: 'Ada',
        createdAt: 1,
        colour: '#123456',
      })!,
    );
    return id;
  };

  it('opens an unfocused card on a pressed mark, and sends a thread on it outside any undo step', () => {
    const { current, doc, undo } = threadsHook({ selectedText: null });
    const mark = drawn(doc);
    act(() => current().press(mark));
    expect(current().draft).toEqual({ mark, focus: false });
    act(() => current().send('Why this box?', []));
    expect(current().draft).toBeNull();
    expect(current().selected).toBe(mark);
    expect(PdfThreads.read(doc)[0]).toMatchObject({ mark, resolved: false });
    expect(track).toHaveBeenCalledWith('Comment', 'Added', 'Pdf');
    expect(debugLog).toHaveBeenCalledWith(`[pdf] thread-begun mark=${mark} mentions=0`);
    expect(undo.get().canUndo).toBe(false);
  });

  // reading-surface.md "The pages": the press every page is handed stays the same as marks arrive, so no page is
  // drawn again for another's marks; it reads the marks as it lands.
  it('keeps its press as marks arrive, and opens a card on a mark that arrived since', () => {
    const { current, doc } = threadsHook({ selectedText: null });
    const before = current().press;
    let mark = '';
    act(() => {
      mark = drawn(doc);
    });
    expect(current().press).toBe(before);
    act(() => current().press(mark));
    expect(current().draft).toEqual({ mark, focus: false });
  });

  it('drops an untyped card on a press elsewhere, and keeps one with words', () => {
    const { current, doc } = threadsHook({ selectedText: null });
    const mark = drawn(doc);
    act(() => current().press(mark));
    act(() => current().press(null));
    expect(current().draft).toBeNull();
    act(() => current().press(mark));
    act(() => current().typed(true));
    act(() => current().press(null));
    expect(current().draft).toEqual({ mark, focus: false });
  });

  it('selects a mark’s open thread, and opens nothing on a resolved one or for a reader', () => {
    const { current, doc } = threadsHook({ selectedText: null });
    const mark = drawn(doc);
    act(() => current().press(mark));
    act(() => current().send('first', []));
    act(() => current().letGo());
    act(() => current().press(mark));
    expect(current().selected).toBe(mark);
    expect(current().draft).toBeNull();
    act(() => current().resolve(mark, true));
    act(() => current().press(mark));
    expect(current().draft).toBeNull();
    const reader = threadsHook({ commenter: null, selectedText: null });
    act(() => reader.current().press(drawn(reader.doc)));
    expect(reader.current().draft).toBeNull();
  });

  it('opens the one chosen mark’s card focused on Comment, the selected text first', () => {
    const { hook, current, doc } = threadsHook({ selectedText: null });
    const mark = drawn(doc);
    expect(current().actions[INSERT_COMMENT]!.disabled).toBe(true);
    hook.rerender({ chosen: [mark], text: null });
    expect(current().actions[INSERT_COMMENT]!.disabled).toBe(false);
    act(() => current().actions[INSERT_COMMENT]!.run());
    expect(current().draft).toEqual({ mark, focus: true });
    hook.rerender({ chosen: [mark], text: SELECTED });
    act(() => current().actions[INSERT_COMMENT]!.run());
    expect(current().draft).toMatchObject({ page: 1 });
  });

  it('drops the card, sending nothing, when its mark is deleted', () => {
    const { current, doc } = threadsHook({ selectedText: null });
    const mark = drawn(doc);
    act(() => current().press(mark));
    act(() => current().typed(true));
    act(() => PdfLiveChanges.removeMark(doc, mark));
    expect(current().draft).toBeNull();
    expect(debugLog).toHaveBeenCalledWith(`[pdf] thread-refused reason=mark_gone mark=${mark}`);
    act(() => current().send('late', []));
    expect(PdfThreads.read(doc)).toEqual([]);
  });

  it('sends nothing over a thread someone else began on the mark meanwhile', () => {
    const { current, doc } = threadsHook({ selectedText: null });
    const mark = drawn(doc);
    act(() => current().press(mark));
    act(() => {
      PdfThreads.begin(
        doc,
        mark,
        { id: 'c', text: 'mine', at: 1, author: { key: 'k-bo', name: 'Bo', colour: '#1' } },
        null,
      );
    });
    act(() => current().send('late', []));
    expect(PdfThreads.read(doc)[0]!.comments.map((c) => c.text)).toEqual(['mine']);
    expect(debugLog).toHaveBeenCalledWith(`[pdf] thread-refused reason=thread_exists mark=${mark}`);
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
        storedPages: PAGES.map(({ name }) => name),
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

// marks.md "Making a mark", comments.md "Anchors": Comment with nothing selected takes the Note tool; its press opens a
// Note's draft; sent, the Note and its thread are one undo step and Select is taken again; dropped, nothing is made.
describe('a Note', () => {
  const tool = (inHand = true): PdfPlacingTools => ({
    inHand: inHand ? 'note' : null,
    takeNote: vi.fn(),
    done: vi.fn(),
  });
  const BOX: [number, number, number, number] = [0, 0, 612, 792];

  it('is the Note tool Comment takes with nothing selected and no mark chosen', () => {
    const noteTool = tool(false);
    const { current } = threadsHook({ selectedText: null, tools: noteTool });
    expect(current().actions[INSERT_COMMENT]!.disabled).toBe(false);
    act(() => current().actions[INSERT_COMMENT]!.run());
    expect(noteTool.takeNote).toHaveBeenCalled();
    expect(current().placing).toBeNull();
  });

  it('opens a draft at the press and, sent, makes the Note and its thread as one step', () => {
    const noteTool = tool();
    const { current, doc, undo } = threadsHook({ selectedText: null, tools: noteTool });
    act(() => void current().placing!.onStamp(0, { x: 100, y: 500 }, PageReading.of(BOX, 0)));
    expect(current().draft).toEqual({
      page: 0,
      at: { x: 100, y: 500 },
      reading: PageReading.of(BOX, 0),
    });
    act(() => current().send('A note', []));
    const mark = current().selected!;
    expect(PdfLiveChanges.mark(doc, mark)).toMatchObject({ kind: 'note', page: PAGES[0]!.name });
    expect(PdfThreads.read(doc)[0]!.comments[0]!.text).toBe('A note');
    expect(noteTool.done).toHaveBeenCalled();
    expect(track).toHaveBeenCalledWith('Pdf', 'Added', 'Mark.Note');
    expect(debugLog).toHaveBeenCalledWith('[pdf] mark-added kind=note');
    act(() => undo.undo());
    expect(PdfLiveChanges.marks(doc)).toEqual([]);
    expect(current().threads).toEqual([]);
  });

  it('makes nothing on Cancel, or on a second press, and gives Select back', () => {
    const noteTool = tool();
    const { current, doc } = threadsHook({ selectedText: null, tools: noteTool });
    act(() => void current().placing!.onStamp(0, { x: 100, y: 500 }, PageReading.of(BOX, 0)));
    act(() => current().cancel());
    act(() => void current().placing!.onStamp(0, { x: 100, y: 500 }, PageReading.of(BOX, 0)));
    act(() => void current().placing!.onStamp(0, { x: 300, y: 300 }, PageReading.of(BOX, 0)));
    expect(current().draft).toBeNull();
    expect(PdfLiveChanges.marks(doc)).toEqual([]);
    expect(noteTool.done).toHaveBeenCalledTimes(2);
    expect(debugLog).toHaveBeenCalledWith('[pdf] typing-dropped kind=note');
  });

  it('says why when the PDF holds the most marks it may', () => {
    const noteTool = tool();
    const { current, doc, onProblem } = threadsHook({ selectedText: null, tools: noteTool });
    vi.spyOn(PdfLiveChanges, 'addMark').mockReturnValueOnce('pdf_too_many_marks');
    act(() => void current().placing!.onStamp(0, { x: 100, y: 500 }, PageReading.of(BOX, 0)));
    act(() => current().send('A note', []));
    expect(onProblem).toHaveBeenCalledWith(TOO_MANY_MARKS_COPY);
    expect(PdfThreads.read(doc)).toEqual([]);
  });
});

// marks.md "Making a mark": the Insert text tool's press finds the caret place in the page's text and opens its draft;
// sent, the Insert text and its thread are one undo step; a page with no text says why. Replace text on the selection
// opens its draft; sent, a Strikethrough and an Insert text grouped under the insert, the thread on it.
describe('Insert text and Replace text', () => {
  const BOX: [number, number, number, number] = [0, 0, 612, 792];
  const inserting = (): PdfPlacingTools => ({ inHand: 'insert', takeNote: vi.fn(), done: vi.fn() });
  // "Hello" from 100 at 700 up, each character 6 wide and 8 tall.
  const hello = PageText.of(
    [...'Hello'].map((c) => c.codePointAt(0)!),
    [...'Hello'].flatMap((_, n) => [100 + n * 6, 700, 106 + n * 6, 708]),
  );
  const texts = (text: PageText | null): PdfPageTexts => ({
    read: () => Promise.resolve(text),
    tags: () => Promise.resolve(null),
  });

  it('places an Insert text at the caret place and, sent, makes it and its thread as one step', async () => {
    const tools = inserting();
    const { current, doc, undo } = threadsHook({ selectedText: null, tools, texts: texts(hello) });
    await act(async () =>
      current().placing!.onStamp(0, { x: 128, y: 704 }, PageReading.of(BOX, 0)),
    );
    expect(current().draft).toEqual({
      page: 0,
      insert: { rect: [128, 696, 132, 700], text: 'Hello' },
    });
    act(() => current().send(', world', []));
    const mark = current().selected!;
    expect(PdfLiveChanges.mark(doc, mark)).toMatchObject({ kind: 'insert', text: 'Hello' });
    expect(PdfThreads.read(doc)[0]!.comments[0]!.text).toBe(', world');
    expect(tools.done).toHaveBeenCalled();
    expect(track).toHaveBeenCalledWith('Pdf', 'Added', 'Mark.Insert');
    expect(debugLog).toHaveBeenCalledWith('[pdf] mark-added kind=insert');
    act(() => undo.undo());
    expect(PdfLiveChanges.marks(doc)).toEqual([]);
  });

  it('says why where the page has no text, and gives Select back', async () => {
    const tools = inserting();
    const { current, onProblem } = threadsHook({ selectedText: null, tools, texts: texts(null) });
    await act(async () => current().placing!.onStamp(0, { x: 1, y: 1 }, PageReading.of(BOX, 0)));
    expect(current().draft).toBeNull();
    expect(onProblem).toHaveBeenCalledWith(NO_TEXT_TO_INSERT_COPY);
    expect(tools.done).toHaveBeenCalled();
    expect(debugLog).toHaveBeenCalledWith('[pdf] insert-refused reason=no_text page=1');
  });

  it('drops an Insert text’s draft on Cancel', async () => {
    const tools = inserting();
    const { current, doc } = threadsHook({ selectedText: null, tools, texts: texts(hello) });
    await act(async () =>
      current().placing!.onStamp(0, { x: 128, y: 704 }, PageReading.of(BOX, 0)),
    );
    act(() => current().cancel());
    expect(current().draft).toBeNull();
    expect(PdfLiveChanges.marks(doc)).toEqual([]);
    expect(debugLog).toHaveBeenCalledWith('[pdf] typing-dropped kind=insert');
  });

  it('replaces the selected text: a Strikethrough and an Insert text grouped, the thread on the insert', () => {
    const { current, doc, undo, clearSelection } = threadsHook();
    act(() => current().actions[REPLACE_TEXT]!.run());
    expect(current().draft).toEqual({
      page: 1,
      selection: { text: 'quarterly results', quads: SELECTED.quads },
      replace: true,
    });
    act(() => current().send('yearly results', []));
    const marks = PdfLiveChanges.marks(doc);
    const insert = marks.find((mark) => mark.kind === 'insert')!;
    expect(marks.find((mark) => mark.kind === 'strikeout')).toMatchObject({ group: insert.id });
    expect(current().selected).toBe(insert.id);
    expect(PdfThreads.read(doc).map((thread) => thread.mark)).toEqual([insert.id]);
    expect(clearSelection).toHaveBeenCalled();
    expect(track).toHaveBeenCalledWith('Pdf', 'Added', 'Mark.Replace');
    expect(track).not.toHaveBeenCalledWith('Pdf', 'Added', 'Mark.Insert');
    act(() => undo.undo());
    expect(PdfLiveChanges.marks(doc)).toEqual([]);
  });

  it('offers Replace text only on a selection, and drops its draft on Cancel', () => {
    expect(threadsHook({ selectedText: null }).current().actions[REPLACE_TEXT]!.disabled).toBe(
      true,
    );
    const { current, doc } = threadsHook();
    act(() => current().actions[REPLACE_TEXT]!.run());
    act(() => current().cancel());
    expect(current().draft).toBeNull();
    expect(PdfLiveChanges.marks(doc)).toEqual([]);
    expect(debugLog).toHaveBeenCalledWith('[pdf] typing-dropped kind=replace');
  });
});

// marks.md "Changing a mark": a group answered as one; its thread is its head's.
describe('a group', () => {
  const box = (id: string, group?: string) =>
    Mark.shape('rectangle', {
      id,
      page: PAGES[0]!.name,
      rect: [0, 0, 50, 50],
      width: 1,
      opacity: 1,
      author: 'Ada',
      createdAt: 1,
      colour: '#123456',
      ...(group ? { group } : {}),
    })!;

  it('begins its thread on its head from a press on any of its marks, and shows it chosen whole', () => {
    const { current, doc, hook } = threadsHook({ selectedText: null });
    act(() => void PdfLiveChanges.addMark(doc, box('a', 'g')));
    act(() => void PdfLiveChanges.addMark(doc, box('b', 'g')));
    act(() => current().press('b'));
    expect(current().draft).toEqual({ mark: 'a', focus: false });
    act(() => current().send('Both', []));
    expect(PdfThreads.read(doc).map((thread) => thread.mark)).toEqual(['a']);
    act(() => current().letGo());
    hook.rerender({ chosen: ['a', 'b'], text: null });
    expect(current().selected).toBe('a');
    act(() => current().press('b'));
    expect(current().selected).toBe('a');
  });

  it('shows a mark’s own thread where its head has none, and lists the group once among the bare marks', () => {
    const { current, doc } = threadsHook({ selectedText: null });
    act(() => void PdfLiveChanges.addMark(doc, box('a', 'g')));
    act(() => void PdfLiveChanges.addMark(doc, box('b', 'g')));
    act(() => void PdfLiveChanges.addMark(doc, box('c', 'h')));
    act(() => void PdfLiveChanges.addMark(doc, box('d', 'h')));
    act(() => current().press('b'));
    act(() => current().send('Mine', []));
    act(() => {
      PdfThreads.begin(
        doc,
        'd',
        {
          id: 'x',
          text: 'Own',
          at: 1,
          author: { key: 'k', name: 'K', colour: '#1' },
        },
        PDF_THREADS_ORIGIN,
      );
    });
    act(() => current().press('d'));
    expect(current().selected).toBe('d');
    expect(
      current()
        .rows.filter((row) => row.bare)
        .map((row) => row.id),
    ).toEqual(['c']);
  });
});

// comments.md "Notifications": once a comment is added (a thread begun on selected text, on a mark, a Note's, a reply),
// those it mentions are emailed; once it assigns its thread, Action · Created · PdfComment and its assignee emailed; an
// edit, a refused reply and a session with no commenter email nobody.
describe('notifying', () => {
  const sam = { userId: 'u-sam', memberId: 'm-sam', name: 'Sam Lee', handle: 'sam-lee' };
  const sending = () => ({
    onMentioned: vi.fn<(text: string, mentions: readonly CommentMention[]) => void>(),
    onAssigned: vi.fn<(text: string, assignee: CommentMention) => void>(),
  });

  it('emails those a thread on selected text mentions, and counts and emails its assignee', () => {
    const notify = sending();
    const { current } = threadsHook({ notify });
    act(() => current().actions[INSERT_COMMENT]!.run());
    act(() => current().send('@sam-lee check', [sam], sam));
    expect(notify.onMentioned).toHaveBeenCalledWith('@sam-lee check', [sam]);
    expect(notify.onAssigned).toHaveBeenCalledWith('@sam-lee check', sam);
    expect(track).toHaveBeenCalledWith('Action', 'Created', 'PdfComment');
  });

  it('emails those a thread begun on a mark and a Note mention', () => {
    const notify = sending();
    const { current, doc } = threadsHook({
      selectedText: null,
      notify,
      tools: { inHand: 'note', takeNote: vi.fn(), done: vi.fn() },
    });
    PdfLiveChanges.addMark(
      doc,
      Mark.shape('rectangle', {
        id: 'm1',
        page: PAGES[0]!.name,
        rect: [0, 0, 50, 50],
        width: 1,
        opacity: 1,
        author: 'Ada',
        createdAt: 1,
        colour: '#123456',
      })!,
    );
    act(() => current().press('m1'));
    act(() => current().send('@sam-lee box', [sam]));
    act(
      () =>
        void current().placing!.onStamp(0, { x: 100, y: 500 }, PageReading.of([0, 0, 612, 792], 0)),
    );
    act(() => current().send('@sam-lee note', [sam]));
    expect(notify.onMentioned.mock.calls.map(([text]) => text)).toEqual([
      '@sam-lee box',
      '@sam-lee note',
    ]);
    expect(notify.onAssigned).not.toHaveBeenCalled();
  });

  it('emails those a reply mentions, never on an edit or a refused reply', () => {
    const notify = sending();
    const { current, begin } = threadsHook({ notify });
    const mark = begin();
    act(() => current().reply(mark, '@sam-lee see', [sam]));
    expect(notify.onMentioned).toHaveBeenCalledTimes(1);
    const reply = current().threads[0]!.comments[1]!;
    act(() => current().edit(mark, reply.id, '@sam-lee again'));
    act(() => current().reply('no-such-mark', '@sam-lee lost', [sam]));
    expect(notify.onMentioned).toHaveBeenCalledTimes(1);
  });

  it('emails nobody where nothing is sent', () => {
    const notify = sending();
    const { current } = threadsHook({ notify, selectedText: null, commenter: null });
    act(() => current().send('@sam-lee', [sam]));
    expect(notify.onMentioned).not.toHaveBeenCalled();
  });
});

// comments.md "In the file": the file's own threads beside LiveDoc's, a reply to one only the file holds beginning
// LiveDoc's thread on its mark, and one on a page not read yet listed by its page.
describe("usePdfThreads with the file's own threads", () => {
  const kim = (id: string, at: number): OfficeComment => ({
    id,
    text: `${id} words`,
    at,
    author: { name: 'Kim', colour: FILE_AUTHOR_COLOUR, fromFile: true },
  });
  const onPageTwo: FileThread = {
    mark: 'o:40',
    page: PAGES[1]!.name,
    resolved: false,
    comments: [
      { comment: kim('o:40', 1), written: false },
      { comment: kim('r1', 2), written: false },
    ],
    states: [],
  };

  it('lists a thread only the file holds by its page until its mark is read, never to be reopened', async () => {
    const { current } = threadsHook({ fileThreads: [onPageTwo] });
    await act(async () => {});
    expect(current().threads.map((t) => t.mark)).toEqual(['o:40']);
    expect(current().rows).toEqual([
      expect.objectContaining({ id: 'o:40', label: 'on page 2', deleted: false, onlyInFile: true }),
    ]);
  });

  it("begins LiveDoc's thread on the mark with a reply, the file's comments first", async () => {
    const { current, doc } = threadsHook({ fileThreads: [onPageTwo] });
    await act(async () => {});
    act(() => current().reply('o:40', 'Agreed', []));
    expect(PdfThreads.read(doc).map((t) => t.comments.map((c) => c.text))).toEqual([['Agreed']]);
    expect(current().threads[0]!.comments.map((c) => c.text)).toEqual([
      'o:40 words',
      'r1 words',
      'Agreed',
    ]);
    expect(current().rows[0]!.onlyInFile).toBeUndefined();
    expect(debugLog).toHaveBeenCalledWith('[pdf] thread-begun mark=o:40 mentions=0 on=file');
  });

  it('goes to a thread on a page not read yet by its page', async () => {
    const { current, showPage } = threadsHook({ fileThreads: [onPageTwo] });
    await act(async () => {});
    act(() => current().go('o:40'));
    expect(showPage).toHaveBeenCalledWith(1);
  });
});
