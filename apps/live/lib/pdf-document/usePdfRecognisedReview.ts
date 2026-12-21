'use client';

// Tools > Review recognised text on a PDF's surface (docs/specs/035-pdf-documents/scans.md "Reviewing recognised
// text"): a reviewer's, dimmed where no word needs review. It takes the low-confidence words as it opens and steps
// through them: Accept sets one as Read as holds it, Skip moves on, Close ends it; after the last it says so.
import { useCallback, useMemo, useState } from 'react';
import type * as Y from 'yjs';
import type { PageName, RecognisedPage } from '@livedoc/pdf-documents';
import { debugLog } from '@/lib/debug-log';
import type { OfficeActions } from '@/lib/office/office-catalogue';
import { track } from '@/lib/telemetry';
import { REVIEW_RECOGNISED_TEXT } from './pdf-menus';
import { acceptWord, reviewQueue, type ReviewWord } from './pdf-recognised-review';

/** The item's note where no word needs review (default). */
export const NO_WORD_TO_REVIEW = 'No recognised word needs review.';

export type PdfRecognisedReviewing = {
  /** The words taken as it opened, and where it is in them; null while closed. */
  readonly queue: readonly ReviewWord[] | null;
  readonly position: number;
  /** Sets the word as `text` reads and moves on; a text with nothing left stays. */
  readonly accept: (text: string) => void;
  readonly skip: () => void;
  readonly close: () => void;
};

export function usePdfRecognisedReview({
  doc,
  recognised,
  pages,
  canReview,
}: {
  doc: Y.Doc | null;
  recognised: ReadonlyMap<PageName, RecognisedPage>;
  // The pages standing, in order, by name.
  pages: readonly PageName[];
  canReview: boolean;
}): { actions: OfficeActions; reviewing: PdfRecognisedReviewing } {
  const [queue, setQueue] = useState<readonly ReviewWord[] | null>(null);
  const [position, setPosition] = useState(0);
  const waiting = useMemo(() => reviewQueue(recognised, pages), [recognised, pages]);

  const open = useCallback(() => {
    debugLog(`[pdf] recognised-review words=${waiting.length}`);
    setQueue(waiting);
    setPosition(0);
  }, [waiting]);

  const accept = useCallback(
    (text: string) => {
      const word = queue?.[position];
      if (!doc || !word) return;
      const outcome = acceptWord(doc, word, text);
      if (outcome === 'refused') return;
      if (outcome === 'corrected') track('Pdf', 'Changed', 'RecognisedWordCorrected');
      setPosition((at) => at + 1);
    },
    [doc, queue, position],
  );

  const actions: OfficeActions = useMemo(
    () =>
      doc && canReview
        ? {
            [REVIEW_RECOGNISED_TEXT]:
              waiting.length > 0
                ? { run: open }
                : { run: () => {}, disabled: true, note: NO_WORD_TO_REVIEW },
          }
        : {},
    [doc, canReview, waiting, open],
  );

  return {
    actions,
    reviewing: {
      queue,
      position,
      accept,
      skip: () => setPosition((at) => at + 1),
      close: () => setQueue(null),
    },
  };
}
