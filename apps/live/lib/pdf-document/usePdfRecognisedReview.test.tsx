// @vitest-environment jsdom
// docs/specs/035-pdf-documents/scans.md "Reviewing recognised text": a reviewer's item, dimmed where no word needs
// review; it takes the words as it opens; Accept corrects (counted) or confirms and moves on, Skip moves on, Close
// ends it; a Read as with nothing left stays.
import { act, renderHook } from '@testing-library/react';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { PdfChange, PdfLiveChanges, RecognisedPage, type PageName } from '@livedoc/pdf-documents';
import { debugLog } from '@/lib/debug-log';
import { track } from '@/lib/telemetry';
import { REVIEW_RECOGNISED_TEXT } from './pdf-menus';
import { NO_WORD_TO_REVIEW, usePdfRecognisedReview } from './usePdfRecognisedReview';

vi.mock('@/lib/telemetry', () => ({ track: vi.fn() }));
vi.mock('@/lib/debug-log', () => ({ debugLog: vi.fn() }));

const page = RecognisedPage.of(
  [
    { text: 'Blur', box: [72, 700, 110, 714], confidence: 0.3, line: true },
    { text: 'Hazy', box: [116, 700, 160, 714], confidence: 0.2, line: false },
  ],
  ['eng'],
  300,
)!;

function reviewing(canReview = true, recognised = true) {
  const doc = PdfLiveChanges.load();
  const words = new Map<PageName, RecognisedPage>(recognised ? [['p:3', page]] : []);
  for (const [name, read] of words) PdfChange.apply(doc, PdfChange.recognise(name, read));
  const pages: PageName[] = ['p:3'];
  const { result } = renderHook(() =>
    usePdfRecognisedReview({ doc, recognised: words, pages, canReview }),
  );
  const open = () => act(() => result.current.actions[REVIEW_RECOGNISED_TEXT]!.run());
  return { result, doc, open };
}

beforeEach(() => vi.clearAllMocks());

describe('usePdfRecognisedReview', () => {
  it('offers the item to a reviewer alone, dimmed where nothing needs review', () => {
    expect(reviewing(false).result.current.actions).toEqual({});
    const none = reviewing(true, false);
    expect(none.result.current.actions[REVIEW_RECOGNISED_TEXT]).toMatchObject({
      disabled: true,
      note: NO_WORD_TO_REVIEW,
    });
    none.open();
    expect(none.result.current.reviewing.queue).toBeNull();
  });

  it('steps through the words: Accept corrects, counted, Skip moves on, then it is done', () => {
    const { result, doc, open } = reviewing();
    open();
    expect(debugLog).toHaveBeenCalledWith('[pdf] recognised-review words=2');
    expect(result.current.reviewing.queue).toHaveLength(2);
    act(() => result.current.reviewing.accept(' '));
    expect(result.current.reviewing.position).toBe(0);
    act(() => result.current.reviewing.accept('Blue'));
    expect(track).toHaveBeenCalledWith('Pdf', 'Changed', 'RecognisedWordCorrected');
    expect(PdfLiveChanges.recognised(doc).get('p:3')!.words[0]!.text).toBe('Blue');
    act(() => result.current.reviewing.skip());
    expect(result.current.reviewing.position).toBe(2);
    act(() => result.current.reviewing.accept('Late'));
    expect(PdfLiveChanges.recognised(doc).get('p:3')!.words[1]!.text).toBe('Hazy');
    act(() => result.current.reviewing.close());
    expect(result.current.reviewing.queue).toBeNull();
  });

  it('confirms a word as read, counting no correction', () => {
    const { result, open } = reviewing();
    open();
    act(() => result.current.reviewing.accept('Blur'));
    expect(track).not.toHaveBeenCalled();
    expect(result.current.reviewing.position).toBe(1);
  });
});
