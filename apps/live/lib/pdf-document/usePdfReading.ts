'use client';

// A person's reading of a PDF's threads (docs/specs/035-pdf-documents/comments.md "Threads": Unread, Seen, Mark as
// unread, where it is kept; "The comments panel": A tick, Which): the document's reading in this browser, the selected
// thread seen with what arrives while it is selected, kept to the threads there are. Gives the panel's rows their unread
// and ticked, and each card its Unread, Tick and Mark as unread.
import { useCallback, useEffect, useMemo, useState, useSyncExternalStore } from 'react';
import type { PdfThread } from '@livedoc/pdf-documents';
import type { OfficeThreadReadingState } from '@/components/office/review/OfficeThreadReading';
import type { ReviewThreadRow } from '@/lib/office/review/comment-filters';
import { track } from '@/lib/telemetry';
import { debugLog } from '@/lib/debug-log';
import { PdfReading, pdfReadingStore } from './pdf-reading';

export function usePdfReading({
  documentId,
  threads,
  selected,
  selfKey,
  letGo,
}: {
  documentId: string;
  threads: readonly PdfThread[];
  /** The thread whose card is the selected one: it is seen. */
  selected: string | null;
  /** The reader's key on this document's comments; '' without one, every comment then another's. */
  selfKey: string;
  /** Lets the selected thread go: Mark as unread does, so the thread stays unread. */
  letGo: () => void;
}) {
  const reading = useSyncExternalStore(
    pdfReadingStore.subscribe,
    () => pdfReadingStore.get(documentId),
    () => PdfReading.empty,
  );
  // The thread just marked unread, kept unread until the selection moves.
  const [keptUnread, setKeptUnread] = useState<{ mark: string; selected: string | null } | null>(
    null,
  );
  const holding = keptUnread !== null && keptUnread.selected === selected;
  if (keptUnread !== null && !holding) setKeptUnread(null);

  const byMark = useMemo(() => new Map(threads.map((t) => [t.mark, t])), [threads]);

  // The selected thread seen, and what arrives in it while it is; none of it while it was just marked unread.
  const shown = selected === null || holding ? undefined : byMark.get(selected);
  useEffect(() => {
    if (shown)
      pdfReadingStore.set(documentId, PdfReading.see(pdfReadingStore.get(documentId), shown));
  }, [documentId, shown]);

  // Only the threads there are, once they are read.
  useEffect(() => {
    if (byMark.size === 0) return;
    pdfReadingStore.set(
      documentId,
      PdfReading.prune(pdfReadingStore.get(documentId), new Set(byMark.keys())),
    );
  }, [documentId, byMark]);

  const isUnread = useCallback(
    (mark: string) => {
      const thread = byMark.get(mark);
      return thread !== undefined && PdfReading.isUnread(reading, thread, selfKey);
    },
    [byMark, reading, selfKey],
  );

  const tick = useCallback(
    (mark: string) => {
      const on = !PdfReading.isTicked(reading, mark);
      pdfReadingStore.set(documentId, PdfReading.toggleTick(reading, mark));
      if (on) track('Comment', 'Toggled', 'PdfTick.On');
      else track('Comment', 'Toggled', 'PdfTick.Off');
      debugLog(`[pdf] thread-ticked mark=${mark} on=${on}`);
    },
    [documentId, reading],
  );

  const markUnread = useCallback(
    (mark: string) => {
      setKeptUnread({ mark, selected });
      pdfReadingStore.set(documentId, PdfReading.unsee(reading, mark));
      letGo();
      track('Comment', 'Changed', 'PdfUnread');
      debugLog(`[pdf] thread-marked-unread mark=${mark}`);
    },
    [documentId, reading, selected, letGo],
  );

  /** The panel's rows with the reader's unread and ticked. */
  const decorate = useCallback(
    (rows: readonly ReviewThreadRow[]): ReviewThreadRow[] =>
      rows.map((row) =>
        row.bare
          ? row
          : { ...row, unread: isUnread(row.id), ticked: PdfReading.isTicked(reading, row.id) },
      ),
    [isUnread, reading],
  );

  /** A card's reading: Unread, Tick, and Mark as unread where it is read and holds another's comment. */
  const cardReading = useCallback(
    (mark: string): OfficeThreadReadingState => {
      const thread = byMark.get(mark);
      const unread = isUnread(mark);
      const others =
        thread?.comments.some((c) => !c.author.key || c.author.key !== selfKey) ?? false;
      return {
        unread,
        ticked: PdfReading.isTicked(reading, mark),
        onTick: () => tick(mark),
        ...(!unread && others ? { onMarkUnread: () => markUnread(mark) } : {}),
      };
    },
    [byMark, isUnread, reading, selfKey, tick, markUnread],
  );

  return { decorate, cardReading };
}

export type PdfReadingState = ReturnType<typeof usePdfReading>;
