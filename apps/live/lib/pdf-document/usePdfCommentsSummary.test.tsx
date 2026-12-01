// @vitest-environment jsdom
// docs/specs/035-pdf-documents/comments.md "Summary", files-print-and-sync.md "Downloading" (Comments summary),
// "Errors": the summary downloaded as `.txt` or a PDF under the document's name, counted and logged; one that cannot be
// made is said and nothing is downloaded; File > Download's items are dimmed with no thread.
import { act, renderHook } from '@testing-library/react';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { PageName, type PageInfo } from '@livedoc/pdf-documents';
import type { ReviewThreadRow } from '@/lib/office/review/comment-filters';
import { debugLog } from '@/lib/debug-log';
import { downloadBlob } from '@/lib/download-blob';
import { track } from '@/lib/telemetry';
import { DOWNLOAD_SUMMARY_PDF, DOWNLOAD_SUMMARY_TEXT } from './pdf-menus';
import { SUMMARY_FAILED_COPY } from './pdf-comments-summary';
import { usePdfCommentsSummary, writeSummaryPdf } from './usePdfCommentsSummary';

vi.mock('@/lib/telemetry', () => ({ track: vi.fn() }));
vi.mock('@/lib/debug-log', () => ({ debugLog: vi.fn() }));
vi.mock('@/lib/download-blob', () => ({ downloadBlob: vi.fn() }));
const writeCommentsSummary = vi.fn<(summary: unknown, source: unknown) => Promise<unknown>>();
vi.mock('@livedoc/pdf-documents/summary', () => ({
  writeCommentsSummary: (summary: unknown, source: unknown) =>
    writeCommentsSummary(summary, source),
  fetchMarkFace: vi.fn(),
}));

const PAGES: PageInfo[] = [
  { name: PageName.ofObject(3), width: 600, height: 800, rotation: 0, label: null },
];
const row = (id: string, more: Partial<ReviewThreadRow> = {}): ReviewThreadRow => ({
  id,
  label: '',
  deleted: false,
  resolved: false,
  group: '',
  place: 1,
  comments: [{ id: 'c', text: 'Why?', createdAt: 0, authorName: 'Ada', authorColor: '#123' }],
  ...more,
});

function summaryOf(rows: readonly ReviewThreadRow[]) {
  const onProblem = vi.fn();
  const hook = renderHook(() =>
    usePdfCommentsSummary({
      documentName: 'Q3 report',
      rows,
      marks: new Map(),
      pages: PAGES,
      onProblem,
    }),
  );
  return { hook, onProblem };
}

const blobText = () => vi.mocked(downloadBlob).mock.calls[0]![0].text();

beforeEach(() => vi.clearAllMocks());

describe('usePdfCommentsSummary', () => {
  it('downloads every thread as text from File > Download, counted and logged', async () => {
    const { hook, onProblem } = summaryOf([row('a'), row('bare', { bare: true, comments: [] })]);
    expect(hook.result.current.any).toBe(true);
    await act(async () => hook.result.current.actions[DOWNLOAD_SUMMARY_TEXT]!.run());
    await vi.waitFor(() => expect(downloadBlob).toHaveBeenCalled());
    expect(vi.mocked(downloadBlob).mock.calls[0]![1]).toBe('Q3 report comments.txt');
    expect(await blobText()).toBe(
      'Comments on Q3 report\n1 comment thread\n\nPage 1\n\nComment · Open\nAda\n    Why?\n',
    );
    expect(onProblem).toHaveBeenCalledWith(null);
    expect(track).toHaveBeenCalledWith('Pdf', 'Exported', 'CommentsSummary');
    expect(vi.mocked(debugLog).mock.calls[0]![0]).toMatch(
      /^\[pdf\] download as=comments-summary-txt ms=\d+$/,
    );
  });

  it('downloads the threads it is handed as a PDF', async () => {
    writeCommentsSummary.mockResolvedValue({
      ok: true,
      bytes: Uint8Array.of(37),
      missing: 0,
      facesFailed: 0,
      droppedLinks: 0,
    });
    const { hook } = summaryOf([row('a')]);
    await act(() => hook.result.current.download([row('b')], 'pdf'));
    expect(writeCommentsSummary.mock.calls[0]![0]).toMatchObject({ count: '1 comment thread' });
    expect(vi.mocked(downloadBlob).mock.calls[0]![1]).toBe('Q3 report comments.pdf');
    expect(vi.mocked(downloadBlob).mock.calls[0]![0].type).toBe('application/pdf');
  });

  it('says a summary that cannot be made, and downloads nothing', async () => {
    writeCommentsSummary.mockResolvedValue({ ok: false, refusal: 'face' });
    const { hook, onProblem } = summaryOf([row('a')]);
    await act(() => hook.result.current.download([row('a')], 'pdf'));
    expect(onProblem).toHaveBeenLastCalledWith(SUMMARY_FAILED_COPY);
    expect(downloadBlob).not.toHaveBeenCalled();
    expect(debugLog).toHaveBeenCalledWith('[pdf] download failed', 'summary refused: face');
    writeCommentsSummary.mockRejectedValue(new Error('offline'));
    expect(await writeSummaryPdf({ title: '', count: '', sections: [] })).toBeNull();
    expect(debugLog).toHaveBeenCalledWith('[pdf] download failed', 'Error: offline');
  });

  it('dims File > Download’s items with no thread, and gives a print no summary', () => {
    const { hook } = summaryOf([row('bare', { bare: true, comments: [] })]);
    expect(hook.result.current.any).toBe(false);
    expect(hook.result.current.actions[DOWNLOAD_SUMMARY_PDF]!.disabled).toBe(true);
    expect(hook.result.current.forPrint(null)).toBeNull();
  });

  it('gives a print the summary of the threads on the pages printed', () => {
    const { hook } = summaryOf([row('a'), row('b', { place: 2 })]);
    expect(hook.result.current.forPrint([1])!.count).toBe('1 comment thread');
    expect(hook.result.current.forPrint([5])).toBeNull();
  });

  it('downloads every thread as a PDF from File > Download', async () => {
    writeCommentsSummary.mockResolvedValue({
      ok: true,
      bytes: Uint8Array.of(1),
      missing: 0,
      facesFailed: 0,
      droppedLinks: 0,
    });
    const { hook } = summaryOf([row('a')]);
    await act(async () => hook.result.current.actions[DOWNLOAD_SUMMARY_PDF]!.run());
    await vi.waitFor(() => expect(downloadBlob).toHaveBeenCalled());
  });
});
