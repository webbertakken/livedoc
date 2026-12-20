// @vitest-environment jsdom
// docs/specs/035-pdf-documents/document-tools.md "The report": Download report writes the report, downloads it named
// after this document, counts and logs it; while it writes it says so; one that cannot be written is said.
import { act, renderHook } from '@testing-library/react';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { writeCompareReport } from '@livedoc/pdf-documents/summary';
import { debugLog } from '@/lib/debug-log';
import { downloadBlob } from '@/lib/download-blob';
import { track } from '@/lib/telemetry';
import type { ReportPageDraw } from './pdf-compare-report';
import type { PdfCompareShown } from './usePdfCompare';
import { usePdfCompareReport } from './usePdfCompareReport';

vi.mock('@/lib/telemetry', () => ({ track: vi.fn() }));
vi.mock('@/lib/debug-log', () => ({ debugLog: vi.fn() }));
vi.mock('@/lib/download-blob', () => ({ downloadBlob: vi.fn() }));
vi.mock('@livedoc/pdf-documents/summary', () => ({
  writeCompareReport: vi.fn(),
  reportFitScale: () => 0.5,
  fetchMarkFace: vi.fn(),
}));

const SHOWN = {
  left: { name: 'v1.pdf', pages: [], texts: [] },
  right: { name: 'this PDF now', pages: [], texts: [] },
  rows: [],
  differences: [],
  line: 'v1.pdf with this PDF now',
  summary: 'No differences in the text.',
  cut: false,
  textOnly: false,
  documentName: 'Contract',
} as unknown as PdfCompareShown;

const draw: ReportPageDraw = vi.fn();

beforeEach(() => vi.clearAllMocks());

describe('usePdfCompareReport', () => {
  it('writes the report, downloads it named after this document, and counts it', async () => {
    let finish: (value: Awaited<ReturnType<typeof writeCompareReport>>) => void = () => {};
    vi.mocked(writeCompareReport).mockReturnValueOnce(new Promise((resolve) => (finish = resolve)));
    const { result } = renderHook(() => usePdfCompareReport(SHOWN, draw));
    let done: Promise<void> = Promise.resolve();
    act(() => {
      done = result.current.download();
    });
    expect(result.current.state).toBe('writing');
    await act(async () => {
      finish({ ok: true, bytes: new Uint8Array(7), missing: 0, facesFailed: 0, droppedLinks: 0 });
      await done;
    });
    expect(result.current.state).toBe('idle');
    expect(writeCompareReport).toHaveBeenCalledWith(
      expect.objectContaining({ title: 'Compare report', sheets: [] }),
      expect.any(Function),
    );
    expect(downloadBlob).toHaveBeenCalledWith(expect.any(Blob), 'Contract compared.pdf');
    expect(track).toHaveBeenCalledWith('Pdf', 'Exported', 'CompareReport');
    expect(vi.mocked(debugLog).mock.calls.at(-1)?.[0]).toMatch(
      /^\[pdf\] compare-report sheets=0 bytes=7 ms=\d+$/u,
    );
  });

  it('says a report the writer refused, and logs why', async () => {
    vi.mocked(writeCompareReport).mockResolvedValueOnce({ ok: false, refusal: 'face' });
    const { result } = renderHook(() => usePdfCompareReport(SHOWN, draw));
    await act(() => result.current.download());
    expect(result.current.state).toBe('failed');
    expect(debugLog).toHaveBeenCalledWith('[pdf] compare-report-failed reason=face');
    expect(downloadBlob).not.toHaveBeenCalled();
  });

  it('says a report whose pages could not be drawn', async () => {
    vi.mocked(writeCompareReport).mockRejectedValueOnce(new Error('the engine stopped'));
    const { result } = renderHook(() => usePdfCompareReport(SHOWN, draw));
    await act(() => result.current.download());
    expect(result.current.state).toBe('failed');
    expect(debugLog).toHaveBeenCalledWith(
      '[pdf] compare-report-failed reason=draw',
      'Error: the engine stopped',
    );
  });
});
