// @vitest-environment jsdom
// docs/specs/035-pdf-documents/scans.md "Knowing a scanned page", "What recognition gives": each page judged once by
// name, a batch an ask; the recognised words read as they land; a scan waits until its words are recognised.
import { act, renderHook, waitFor } from '@testing-library/react';
import { describe, expect, it, vi } from 'vitest';
import {
  PDF_SCAN_PAGES_ASKED,
  PageName,
  PdfChange,
  PdfChangeset,
  PdfLiveChanges,
  RecognisedPage,
  type PageScan,
} from '@livedoc/pdf-documents';
import { debugLog } from '@/lib/debug-log';
import { usePdfScans } from './usePdfScans';

vi.mock('@/lib/debug-log', () => ({ debugLog: vi.fn() }));

const pagesOf = (count: number) =>
  Array.from({ length: count }, (_, at) => ({ name: PageName.ofObject(at + 3) }));
const SCAN: PageScan = { scan: true, text: false, dpi: 300 };

describe('a PDF’s scans', () => {
  it('judges every page a batch at a time, and keeps a scan waiting until its words land', async () => {
    const pages = pagesOf(PDF_SCAN_PAGES_ASKED + 2);
    const asked: number[][] = [];
    const engine = {
      pageScans: async (indexes: readonly number[]) => {
        asked.push([...indexes]);
        return indexes.map((index) =>
          index === 1 ? null : index % 2 === 0 ? SCAN : { ...SCAN, scan: false },
        );
      },
    };
    const doc = PdfLiveChanges.load();
    const { result } = renderHook(() => usePdfScans(engine, pages, doc));
    await waitFor(() => expect(result.current.scans.size).toBe(pages.length));
    expect(asked.map((batch) => batch.length)).toEqual([PDF_SCAN_PAGES_ASKED, 2]);
    expect(result.current.waiting[0]).toBe('p:3');
    const words = RecognisedPage.of(
      [{ text: 'Read', box: [1, 1, 2, 2], confidence: 1, line: true }],
      ['eng'],
      300,
    )!;
    act(() => {
      PdfChangeset.apply(doc, [PdfChange.recognise('p:3', words)]);
    });
    expect(result.current.recognised.get('p:3')).toEqual(words);
    expect(result.current.waiting[0]).toBe('p:5');
  });

  it('says so when the engine cannot judge them, and judges nothing without an engine', async () => {
    const engine = { pageScans: async () => Promise.reject(new Error('stopped')) };
    renderHook(() => usePdfScans(engine, pagesOf(2), null));
    await waitFor(() => expect(debugLog).toHaveBeenCalledWith('[pdf] page-scans-failed pages=2'));
    const none = renderHook(() => usePdfScans(null, null, null));
    expect(none.result.current.waiting).toEqual([]);
  });
});
