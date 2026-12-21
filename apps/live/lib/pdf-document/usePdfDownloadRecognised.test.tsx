// @vitest-environment jsdom
// docs/specs/035-pdf-documents/scans.md "Writing it into the file": a download leaves the recognised words out unless
// asked; where a page standing holds some, it asks first, and the answer goes with that download alone.
import { act, renderHook } from '@testing-library/react';
import { describe, expect, it, vi } from 'vitest';
import { PdfChange, PdfLiveChanges, RecognisedPage } from '@livedoc/pdf-documents';
import { recognisedPagesOf } from './download-pdf';
import { usePdfDownloadRecognised } from './usePdfDownloadRecognised';

const words = RecognisedPage.of(
  [{ text: 'Scanned', box: [72, 700, 140, 714], confidence: 0.9, line: true }],
  ['eng'],
  150,
)!;

const recognised = (...pages: readonly `p:${number}`[]) => {
  const doc = PdfLiveChanges.load();
  for (const page of pages) PdfChange.apply(doc, PdfChange.recognise(page, words));
  return doc;
};

function asking(doc = recognised('p:3')) {
  const download = vi.fn(async () => {});
  const { result } = renderHook(() => usePdfDownloadRecognised({ doc, download }));
  return { result, download };
}

describe('recognisedPagesOf', () => {
  it('counts the pages standing that hold recognised words', () => {
    const doc = recognised('p:3', 'p:4');
    expect(recognisedPagesOf(doc)).toBe(2);
    PdfChange.apply(doc, PdfChange.deletePage('p:4', null, 'someone')!);
    expect(recognisedPagesOf(doc)).toBe(1);
    expect(recognisedPagesOf(null)).toBe(0);
  });
});

describe('usePdfDownloadRecognised', () => {
  it('downloads at once where no page holds recognised words', () => {
    const { result, download } = asking(PdfLiveChanges.load());
    act(() => result.current.download('flattened'));
    expect(download).toHaveBeenCalledWith('flattened', false);
    expect(result.current.asking).toBeNull();
  });

  it('asks first, then downloads with the answer, that download alone', () => {
    const { result, download } = asking();
    act(() => result.current.download('pdf'));
    expect(download).not.toHaveBeenCalled();
    expect(result.current.asking).toBe('pdf');
    act(() => result.current.answer(true));
    expect(download).toHaveBeenCalledWith('pdf', true);
    expect(result.current.asking).toBeNull();
    act(() => result.current.download());
    expect(result.current.asking).toBe('pdf');
    act(() => result.current.answer(false));
    expect(download).toHaveBeenLastCalledWith('pdf', false);
  });

  it('downloads nothing when cancelled, nor on an answer with nothing asked', () => {
    const { result, download } = asking();
    act(() => result.current.download('flattened'));
    act(() => result.current.cancel());
    expect(result.current.asking).toBeNull();
    act(() => result.current.answer(true));
    expect(download).not.toHaveBeenCalled();
  });
});
