// @vitest-environment jsdom
// docs/specs/013-workspace/inbox.md §1.8 (D707), 035-pdf-documents/comments.md "Notifications": an Inbox row's PDF
// thread is gone to as a press in the comments panel goes, once the live changes are there and once per ask; a thread
// the PDF no longer holds says "This comment is gone".
import { renderHook } from '@testing-library/react';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import type * as Y from 'yjs';
import { PdfLiveChanges, PdfThreads } from '@livedoc/pdf-documents';
import { debugLog } from '@/lib/debug-log';
import type { ArrivingThread } from '@/lib/office/review/useArrivingThread';
import { THREAD_GONE_COPY, usePdfThreadArrival } from './usePdfThreadArrival';

vi.mock('@/lib/debug-log', () => ({ debugLog: vi.fn() }));

function withThread(mark: string): Y.Doc {
  const doc = PdfLiveChanges.load();
  PdfThreads.begin(
    doc,
    mark,
    { id: 'c1', text: 'Why?', at: 1, author: { key: 'k', name: 'Ada', colour: '#123456' } },
    null,
  );
  return doc;
}

function arriving(initial: { arrival: ArrivingThread | null; doc: Y.Doc | null }) {
  const go = vi.fn();
  const onProblem = vi.fn();
  const hook = renderHook((p: typeof initial) => usePdfThreadArrival({ ...p, go, onProblem }), {
    initialProps: initial,
  });
  return { ...hook, go, onProblem };
}

beforeEach(() => vi.mocked(debugLog).mockClear());

describe('usePdfThreadArrival', () => {
  it('goes to the thread once the live changes are there', () => {
    const doc = withThread('m1');
    const { rerender, go, onProblem } = arriving({ arrival: { threadId: 'm1', n: 1 }, doc: null });
    expect(go).not.toHaveBeenCalled();
    rerender({ arrival: { threadId: 'm1', n: 1 }, doc });
    expect(go).toHaveBeenCalledWith('m1');
    expect(onProblem).not.toHaveBeenCalled();
    expect(debugLog).toHaveBeenCalledWith('[pdf] thread-arrived mark=m1 found=true');
  });

  it('goes once per ask, and again when the row is opened again', () => {
    const doc = withThread('m1');
    const { rerender, go } = arriving({ arrival: { threadId: 'm1', n: 1 }, doc });
    rerender({ arrival: { threadId: 'm1', n: 1 }, doc });
    expect(go).toHaveBeenCalledTimes(1);
    rerender({ arrival: { threadId: 'm1', n: 2 }, doc });
    expect(go).toHaveBeenCalledTimes(2);
  });

  it('says a thread the PDF no longer holds is gone, going nowhere (D707)', () => {
    const { go, onProblem } = arriving({
      arrival: { threadId: 'gone', n: 1 },
      doc: withThread('m1'),
    });
    expect(go).not.toHaveBeenCalled();
    expect(onProblem).toHaveBeenCalledWith(THREAD_GONE_COPY);
    expect(THREAD_GONE_COPY).toBe('This comment is gone');
    expect(debugLog).toHaveBeenCalledWith('[pdf] thread-arrived mark=gone found=false');
  });

  it('does nothing with no ask', () => {
    const { go, onProblem } = arriving({ arrival: null, doc: withThread('m1') });
    expect(go).not.toHaveBeenCalled();
    expect(onProblem).not.toHaveBeenCalled();
  });
});
