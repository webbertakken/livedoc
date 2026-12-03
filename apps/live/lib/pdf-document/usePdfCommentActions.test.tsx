// @vitest-environment jsdom
// docs/specs/035-pdf-documents/comments.md "The comments panel" (Resolve all, Delete all), "Share roles" (Delete all an
// Editor's), "Telemetry and observability".
import { renderHook } from '@testing-library/react';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { PdfLiveChanges, PdfThreads } from '@livedoc/pdf-documents';
import type { ReviewThreadRow } from '@/lib/office/review/comment-filters';
import { track } from '@/lib/telemetry';
import { debugLog } from '@/lib/debug-log';
import {
  deleteAllCopy,
  DOWNLOAD_SUMMARY_PDF_ITEM,
  DOWNLOAD_SUMMARY_TEXT_ITEM,
  EXPORT_COMMENTS_FDF,
  EXPORT_COMMENTS_XFDF,
  IMPORT_COMMENTS,
  PRINT_WITH_COMMENTS,
  usePdfCommentActions,
} from './usePdfCommentActions';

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
    expect(PdfThreads.read(d)[0]!.states).toEqual([
      expect.objectContaining({ state: 'Completed', by: { name: 'Ada', key: 'k' } }),
    ]);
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

  // comments.md "The comments panel": Print with comments and Download a summary, a copy out for every level.
  describe('the summary', () => {
    const summary = { copyOut: true, printable: true, threads: true };
    const ids = (items: readonly { id: string; disabled?: boolean }[]) =>
      items.map((item) => `${item.id}${item.disabled ? ' (dimmed)' : ''}`);

    it('offers a reader Print with comments and Download a summary, after what a commenter may do', () => {
      const reader = renderHook(() => usePdfCommentActions(doc(), null, summary)).result.current;
      expect(ids(reader.itemsFor([row('m')]))).toEqual([
        PRINT_WITH_COMMENTS,
        DOWNLOAD_SUMMARY_PDF_ITEM,
        DOWNLOAD_SUMMARY_TEXT_ITEM,
      ]);
      const ada = renderHook(() => usePdfCommentActions(doc(), ADA, summary)).result.current;
      expect(ids(ada.itemsFor([row('m')]))[0]).toBe('resolve-all');
    });

    it('dims the downloads with no thread listed, and Print with comments with none to print', () => {
      const { result } = renderHook(() =>
        usePdfCommentActions(doc(), null, { ...summary, threads: false }),
      );
      expect(ids(result.current.itemsFor([{ ...row('e'), bare: true }]))).toEqual([
        `${PRINT_WITH_COMMENTS} (dimmed)`,
        `${DOWNLOAD_SUMMARY_PDF_ITEM} (dimmed)`,
        `${DOWNLOAD_SUMMARY_TEXT_ITEM} (dimmed)`,
      ]);
      const unprintable = renderHook(() =>
        usePdfCommentActions(doc(), null, { ...summary, printable: false }),
      ).result.current;
      expect(ids(unprintable.itemsFor([row('m')]))[0]).toBe(`${PRINT_WITH_COMMENTS} (dimmed)`);
    });

    it('offers none of it where the document’s sharing turns copying out off', () => {
      const { result } = renderHook(() =>
        usePdfCommentActions(doc(), null, { ...summary, copyOut: false }),
      );
      expect(result.current.itemsFor([row('m')])).toEqual([]);
      const ada = renderHook(() =>
        usePdfCommentActions(doc(), ADA, { ...summary, copyOut: false }),
      );
      expect(ids(ada.result.current.itemsFor([row('m')]))).toEqual(['resolve-all']);
    });
  });

  // comments.md "Importing and exporting": Export comments, an Editor's and a Participant's, a copy out, before the
  // summary; dimmed with nothing listed.
  describe('Export comments', () => {
    const summary = { copyOut: true, printable: true, threads: true };
    const ids = (items: readonly { id: string; disabled?: boolean }[]) =>
      items.map((item) => `${item.id}${item.disabled ? ' (dimmed)' : ''}`);

    it('offers anyone who may comment both formats, after Resolve all and Delete all', () => {
      const editor = renderHook(() =>
        usePdfCommentActions(doc(), { ...ADA, mayDeleteAny: true }, summary),
      ).result.current;
      expect(ids(editor.itemsFor([row('m'), { ...row('e'), bare: true }]))).toEqual([
        'resolve-all',
        'delete-all',
        EXPORT_COMMENTS_XFDF,
        EXPORT_COMMENTS_FDF,
        PRINT_WITH_COMMENTS,
        DOWNLOAD_SUMMARY_PDF_ITEM,
        DOWNLOAD_SUMMARY_TEXT_ITEM,
      ]);
    });

    it('offers Import comments to an Editor alone, where the surface reads a file', () => {
      const editor = { ...ADA, mayDeleteAny: true };
      const offered = renderHook(() => usePdfCommentActions(doc(), editor, summary, true)).result
        .current;
      expect(ids(offered.itemsFor([]))).toEqual([
        'resolve-all (dimmed)',
        'delete-all (dimmed)',
        IMPORT_COMMENTS,
        `${EXPORT_COMMENTS_XFDF} (dimmed)`,
        `${EXPORT_COMMENTS_FDF} (dimmed)`,
        `${PRINT_WITH_COMMENTS}`,
        `${DOWNLOAD_SUMMARY_PDF_ITEM} (dimmed)`,
        `${DOWNLOAD_SUMMARY_TEXT_ITEM} (dimmed)`,
      ]);
      const participant = renderHook(() => usePdfCommentActions(doc(), ADA, summary, true)).result
        .current;
      expect(ids(participant.itemsFor([]))).not.toContain(IMPORT_COMMENTS);
      const unreadable = renderHook(() => usePdfCommentActions(doc(), editor, summary)).result
        .current;
      expect(ids(unreadable.itemsFor([]))).not.toContain(IMPORT_COMMENTS);
    });

    it('offers it with only a mark without words listed, and dims it with nothing listed', () => {
      const ada = renderHook(() => usePdfCommentActions(doc(), ADA, summary)).result.current;
      expect(ids(ada.itemsFor([{ ...row('e'), bare: true }])).slice(1, 3)).toEqual([
        EXPORT_COMMENTS_XFDF,
        EXPORT_COMMENTS_FDF,
      ]);
      expect(ids(ada.itemsFor([])).slice(1, 3)).toEqual([
        `${EXPORT_COMMENTS_XFDF} (dimmed)`,
        `${EXPORT_COMMENTS_FDF} (dimmed)`,
      ]);
    });
  });
});
