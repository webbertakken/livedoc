'use client';

// Where a PDF surface's live changes and stored file come from (docs/specs/035-pdf-documents/
// live-editing-and-storage.md "Storage", "Offline and This Browser"): a version read in place of the tab's, This
// Browser's own store, or the document's room; and what the file is read and drawn with. The room is reached through
// the latest `canReview` and `sequence`, read as the binding sends: a level that changes, or a room that reconnects,
// never binds again. `live` holds them and the level as they are now, for whoever reads them later.
import type { RoomAnswer } from '@/lib/api/room';
import { useCallback, useLayoutEffect, useMemo, useRef, type RefObject } from 'react';
import type { AccessLevel } from '@livedoc/api-schema';
import type { PdfDocumentScope } from '@/lib/api/pdf-documents';
import { browserAccount } from '@/lib/browser-account';
import type { LiveTabCopyStore } from '@/lib/live-tab/live-tab-copies';
import { startPdfEngineWorker } from './pdf-engine-client';
import { pdfDocumentDeps, type PdfDocumentDeps } from './pdf-document-deps';
import { pdfReadsOf, type PdfHome } from './pdf-home';
import type { BindPdfLiveChanges } from './pdf-live-binding';
import { pdfLocalBinding } from './pdf-local-binding';
import { pdfDocumentCopies, pdfRoomBinding, type PdfFrame } from './pdf-room-binding';
import type { PdfStoredAsking } from './pdf-budget-replacement';
import type { PdfVersion } from './pdf-version';

/** One replacement of the stored file to the document's room; true once the room has stored it. */
export type PdfSequence = (op: PdfStoredAsking) => Promise<boolean>;
/** One frame to the document's room, and what the room makes of it. */
export type PdfOffer = (op: PdfFrame) => Promise<RoomAnswer>;

/** What the surface was last given: read when the binding sends, never bound again. */
export type PdfSurfaceLive = {
  readonly canReview: boolean;
  readonly sequence: PdfSequence;
  readonly offer: PdfOffer;
  readonly level: AccessLevel;
};

export function usePdfSurfaceBinding({
  scope,
  home,
  version,
  early,
  canReview,
  sequence,
  offer,
  level,
}: {
  scope: PdfDocumentScope;
  home: PdfHome;
  version: PdfVersion | null;
  /** The PDF as the first pages opened it, read through while what they have under way lasts (pdf-early-open.ts). */
  early: PdfDocumentDeps | null;
  canReview: boolean;
  sequence: PdfSequence;
  offer: PdfOffer;
  level: AccessLevel;
}): { bind: BindPdfLiveChanges; deps: PdfDocumentDeps; live: RefObject<PdfSurfaceLive> } {
  const { ownerId, documentId, tabId, shareCode } = scope;
  const live = useRef<PdfSurfaceLive>({ canReview, sequence, offer, level });
  useLayoutEffect(() => {
    live.current = { canReview, sequence, offer, level };
  });
  // Where this person's unsent changes are kept, asked once for them: the surface binds again on a replaced stored file,
  // and what it carries there stays theirs, whoever is at the browser by then.
  const kept = useRef<{ ownerId: string; copies: LiveTabCopyStore } | null>(null);
  const copiesOf = useCallback((of: string): LiveTabCopyStore => {
    if (kept.current?.ownerId !== of)
      kept.current = { ownerId: of, copies: pdfDocumentCopies(browserAccount()) };
    return kept.current.copies;
  }, []);
  const bind = useCallback<BindPdfLiveChanges>(
    (read, past) =>
      version
        ? version.bind(read)
        : home === 'this-browser'
          ? pdfLocalBinding({ documentId, tabId })(read)
          : pdfRoomBinding({
              scope: { ownerId, documentId, tabId, shareCode },
              get canChange() {
                return live.current.canReview;
              },
              offer: (op) => live.current.offer(op),
              copies: copiesOf(ownerId),
            })(read, past),
    [version, home, ownerId, documentId, tabId, shareCode, copiesOf],
  );
  const deps = useMemo<PdfDocumentDeps>(
    () => version?.deps ?? early ?? pdfDocumentDeps(pdfReadsOf(home), startPdfEngineWorker),
    [version, early, home],
  );
  return { bind, deps, live };
}
