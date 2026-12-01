// @vitest-environment jsdom
// docs/specs/035-pdf-documents/comments.md "The comments panel" (Resolve all, Delete all), "Share roles" (Delete all an
// Editor's), "Telemetry and observability".
import { renderHook } from '@testing-library/react';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { PdfLiveChanges, PdfThreads } from '@livedoc/pdf-documents';
import type { ReviewThreadRow } from '@/lib/office/review/comment-filters';
import { track } from '@/lib/telemetry';
import { debugLog } from '@/lib/debug-log';
import { deleteAllCopy, usePdfCommentActions } from './usePdfCommentActions';

vi.mock('@/lib/telemetry', () => ({ track: vi.fn() }));
vi.mock('@/lib/debug-log', () => ({ debugLog: vi.fn() }));

const ADA = { key: 'k', name: 'Ada', colour: '#123', mayDeleteAny: false };
const row = (id: string): ReviewThreadRow => ({
  id,
  label: '',
  deleted: false,
  resolved: false,
  group: '',
  comments: [],
});
const doc = () => {
  const d = PdfLiveChanges.load();
  PdfThreads.begin(
    d,
    'm',
    { id: 'c', text: 'x', at: 1, author: { key: 'k', name: 'Ada', colour: '#1' } },
    null,
  );
  return d;
};

beforeEach(() => vi.mocked(track).mockClear());

describe('usePdfCommentActions', () => {
  it('offers nothing to a reader, and nothing before the PDF is open', () => {
    expect(
      renderHook(() => usePdfCommentActions(doc(), null)).result.current.itemsFor([row('m')]),
    ).toEqual([]);
    const none = renderHook(() => usePdfCommentActions(null, ADA)).result.current;
    expect(none.livedocs([row('m')])).toEqual([]);
    none.resolveAll([row('m')]);
    none.deleteAll([row('m')]);
    expect(track).not.toHaveBeenCalled();
  });

  it('resolves, counting it, and deletes only for an Editor', () => {
    const d = doc();
    const { result } = renderHook(() => usePdfCommentActions(d, ADA));
    result.current.deleteAll([row('m')]);
    expect(PdfThreads.read(d)).toHaveLength(1);
    result.current.resolveAll([row('m'), row('file')]);
    expect(track).toHaveBeenCalledWith('Comment', 'Resolved', 'PdfAll');
    expect(debugLog).toHaveBeenCalledWith('[pdf] threads-resolved-all count=1');
    vi.mocked(track).mockClear();
    result.current.resolveAll([row('m')]);
    expect(track).not.toHaveBeenCalled();
    const editor = renderHook(() => usePdfCommentActions(d, { ...ADA, mayDeleteAny: true })).result
      .current;
    editor.deleteAll([row('m')]);
    expect(track).toHaveBeenCalledWith('Comment', 'Deleted', 'PdfAll');
    expect(PdfThreads.read(d)).toHaveLength(0);
    vi.mocked(track).mockClear();
    editor.deleteAll([row('m')]);
    expect(track).not.toHaveBeenCalled();
  });

  it('asks in the singular for one thread', () => {
    expect(deleteAllCopy(1)).toEqual({
      title: 'Delete 1 comment thread?',
      message: 'It and its replies are deleted for everyone. Comments from the file stay.',
    });
  });
});
