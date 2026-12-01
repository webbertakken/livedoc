'use client';

// An Inbox row's thread on this PDF (docs/specs/013-workspace/inbox.md §1.8, D707; 035-pdf-documents/comments.md
// "Notifications"): once the live changes are there, gone to as a press in the comments panel goes; a thread the PDF
// no longer holds says so and the tab stays open. Read from the live changes when asked, so it never waits on a render.
import { useCallback } from 'react';
import type * as Y from 'yjs';
import { PdfThreads } from '@livedoc/pdf-documents';
import { debugLog } from '@/lib/debug-log';
import { useArrivingThread, type ArrivingThread } from '@/lib/office/review/useArrivingThread';

/** What is said when an Inbox row's thread is no longer in the PDF (inbox.md D707). */
export const THREAD_GONE_COPY = 'This comment is gone';

export function usePdfThreadArrival({
  arrival,
  doc,
  go,
  onProblem,
}: {
  arrival: ArrivingThread | null;
  /** The live changes; none until they are there. */
  doc: Y.Doc | null;
  /** Goes to a thread by its mark's id: its page in view and, while it is open, its card shown. */
  go: (mark: string) => void;
  onProblem: (problem: string | null) => void;
}): void {
  const arrive = useCallback(
    (mark: string) => {
      const found = doc !== null && PdfThreads.read(doc).some((t) => t.mark === mark);
      debugLog(`[pdf] thread-arrived mark=${mark} found=${found}`);
      if (found) go(mark);
      else onProblem(THREAD_GONE_COPY);
    },
    [doc, go, onProblem],
  );
  useArrivingThread({ arrival, ready: doc !== null, arrive });
}
