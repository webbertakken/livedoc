// @vitest-environment jsdom
// docs/specs/035-pdf-documents/comments.md "Threads" (Unread until seen; Seen while selected; Mark as unread keeps it
// unread and lets it go; kept in this browser by the document) and "The comments panel" (A tick; Which).
import { act, renderHook } from '@testing-library/react';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import type { OfficeComment } from '@livedoc/document';
import type { PdfThread } from '@livedoc/pdf-documents';
import type { ReviewThreadRow } from '@/lib/office/review/comment-filters';
import { track } from '@/lib/telemetry';
import { pdfReadingStore, readPdfReading } from './pdf-reading';
import { usePdfReading } from './usePdfReading';

vi.mock('@/lib/telemetry', () => ({ track: vi.fn() }));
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
const row = (id: string, over: Partial<ReviewThreadRow> = {}): ReviewThreadRow => ({
  id,
  label: '',
  deleted: false,
  resolved: false,
  group: '',
  comments: [],
  ...over,
});

const THEIRS = thread('t', comment('1', 'me'), comment('2', 'them'));
const MINE = thread('m', comment('3', 'me'));

type Props = {
  documentId: string;
  threads: readonly PdfThread[];
  selected: string | null;
  selfKey: string;
};

function reading(start: Partial<Props> = {}) {
  const letGo = vi.fn();
  const hook = renderHook((props: Props) => usePdfReading({ ...props, letGo }), {
    initialProps: {
      documentId: 'd',
      threads: [THEIRS, MINE],
      selected: null,
      selfKey: 'me',
      ...start,
    },
  });
  return { hook, letGo, current: () => hook.result.current };
}

beforeEach(() => {
  localStorage.clear();
  pdfReadingStore.reset();
  vi.mocked(track).mockClear();
});

describe('usePdfReading', () => {
  it("reads a thread with another's comment unread, and one of your own read", () => {
    const { current } = reading();
    const [t, m] = current().decorate([row('t'), row('m')]);
    expect([t!.unread, m!.unread]).toEqual([true, false]);
    expect(current().cardReading('t')).toMatchObject({ unread: true, ticked: false });
    expect(current().cardReading('t').onMarkUnread).toBeUndefined();
    expect(current().cardReading('m').onMarkUnread).toBeUndefined();
  });

  it('sees the selected thread, keeps it in this browser, and reads it back for the document alone', () => {
    const { hook, current } = reading({ selected: 't' });
    expect(current().decorate([row('t')])[0]!.unread).toBe(false);
    expect(readPdfReading('d').seen.t).toEqual(['1', '2']);
    hook.rerender({ documentId: 'other', threads: [THEIRS], selected: null, selfKey: 'me' });
    expect(current().decorate([row('t')])[0]!.unread).toBe(true);
    hook.rerender({ documentId: 'd', threads: [THEIRS], selected: null, selfKey: 'me' });
    expect(current().decorate([row('t')])[0]!.unread).toBe(false);
  });

  it('sees a reply arriving while the thread is selected', () => {
    const { hook, current } = reading({ selected: 't' });
    const more = thread('t', ...THEIRS.comments, comment('4', 'them'));
    hook.rerender({ documentId: 'd', threads: [more, MINE], selected: 't', selfKey: 'me' });
    expect(current().decorate([row('t')])[0]!.unread).toBe(false);
  });

  it('marks a thread unread, lets it go, and keeps it unread while it stays selected', () => {
    const { hook, current, letGo } = reading({ selected: 't' });
    act(() => current().cardReading('t').onMarkUnread!());
    expect(letGo).toHaveBeenCalled();
    expect(track).toHaveBeenCalledWith('Comment', 'Changed', 'PdfUnread');
    expect(current().cardReading('t').unread).toBe(true);
    hook.rerender({ documentId: 'd', threads: [THEIRS, MINE], selected: 't', selfKey: 'me' });
    expect(current().cardReading('t').unread).toBe(true);
    // Once the selection moves on, selecting it again sees it.
    hook.rerender({ documentId: 'd', threads: [THEIRS, MINE], selected: null, selfKey: 'me' });
    hook.rerender({ documentId: 'd', threads: [THEIRS, MINE], selected: 't', selfKey: 'me' });
    expect(current().cardReading('t').unread).toBe(false);
  });

  it('ticks a thread and takes it back, counting each, a bare row left alone', () => {
    const { current } = reading();
    act(() => current().cardReading('m').onTick());
    expect(current().decorate([row('m'), row('b', { bare: true })])).toEqual([
      row('m', { unread: false, ticked: true }),
      row('b', { bare: true }),
    ]);
    act(() => current().cardReading('m').onTick());
    expect(current().cardReading('m').ticked).toBe(false);
    expect(vi.mocked(track).mock.calls).toEqual([
      ['Comment', 'Toggled', 'PdfTick.On'],
      ['Comment', 'Toggled', 'PdfTick.Off'],
    ]);
  });

  it('keeps only the threads there are, once there are any', () => {
    const { hook, current } = reading();
    act(() => current().cardReading('t').onTick());
    hook.rerender({ documentId: 'd', threads: [], selected: null, selfKey: 'me' });
    expect(readPdfReading('d').ticked).toEqual(['t']);
    hook.rerender({ documentId: 'd', threads: [MINE], selected: null, selfKey: 'me' });
    expect(readPdfReading('d').ticked).toEqual([]);
  });

  it('reads every comment as another’s for a reader with no key, and a gone thread as read', () => {
    const { current } = reading({ selfKey: '' });
    expect(current().decorate([row('m')])[0]!.unread).toBe(true);
    expect(current().cardReading('gone')).toMatchObject({ unread: false });
  });
});
