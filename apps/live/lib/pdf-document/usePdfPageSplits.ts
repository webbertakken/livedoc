'use client';

// Splitting a PDF on its surface (docs/specs/035-pdf-documents/organising-pages.md "Splitting"; "Share roles"): an
// Editor's or a Participant's where they may copy out, as Extract is. Pages > Split… and the organise view's More ▸
// Split read the top-level bookmarks, then open Split pages; Split makes the documents beside this one, which stays as
// it is, and says what was made. A field that takes no value is answered under it; anything else stops it, said.
import { useCallback, useMemo, useRef, useState } from 'react';
import type { PageName, PdfEngine } from '@livedoc/pdf-documents';
import { debugLog } from '@/lib/debug-log';
import type { OfficeActions } from '@/lib/office/office-catalogue';
import type { ReadPicture } from './download-pdf';
import type { PdfHome } from './pdf-home';
import { pdfPageRuns } from './pdf-page-extract';
import { PAGES_SPLIT } from './pdf-menus';
import {
  pdfSplitBookmarks,
  splitPdfPages,
  type PdfSplitAsk,
  type PdfSplitBookmark,
} from './pdf-page-split';
import {
  PdfPagesDocumentsCopy,
  pdfPagesDeps,
  pdfPagesStore,
  type PdfPagesDeps,
} from './pdf-pages-documents';
import type { PdfDocumentOpen } from './usePdfDocument';

const NONE: readonly PageName[] = [];

type Ready = Pick<Extract<PdfDocumentOpen, { phase: 'ready' }>, 'pages'> & {
  readonly engine: Pick<PdfEngine, 'bake' | 'keepPages' | 'outline'>;
  readonly binding: Pick<Extract<PdfDocumentOpen, { phase: 'ready' }>['binding'], 'doc'>;
};

/**
 * What Split pages is asked with: how many pages, the top-level bookmarks it may split at, and the pages selected in
 * the organise view as After pages takes them ("2-4, 7"), '' where none is.
 */
export type PdfSplitAsking = {
  readonly count: number;
  readonly bookmarks: readonly PdfSplitBookmark[];
  readonly after: string;
};

export type PdfPageSplits = {
  readonly actions: OfficeActions;
  /** Split pages, while it is open; null otherwise. */
  readonly asking: PdfSplitAsking | null;
  /** Split is making the documents. */
  readonly busy: boolean;
  /** What the last split said, for the polite announcement. */
  readonly said: string;
  readonly ask: () => Promise<void>;
  /** Splits as asked; answers what refused the field, or null once made or stopped and the dialog closed. */
  readonly split: (ask: PdfSplitAsk) => Promise<string | null>;
  readonly cancel: () => void;
};

export function usePdfPageSplits({
  ready,
  canSplit,
  documentName,
  readStored,
  readPicture,
  chosen = NONE,
  place,
  store: storeGiven,
  onProblem,
}: {
  ready: Ready | null;
  // An Editor or a Participant, where they may copy out and the file lets its pages be organised.
  canSplit: boolean;
  documentName: string;
  readStored: (() => Promise<Uint8Array<ArrayBuffer>>) | null;
  readPicture?: ReadPicture;
  // The pages selected in the organise view: where After pages splits, as it opens.
  chosen?: readonly PageName[];
  // This document: what a document made is filed beside, kept where it is.
  place: { readonly ownerId: string; readonly home: PdfHome; readonly documentId: string };
  // Stores a PDF document beside this one; by default as `place` says.
  store?: PdfPagesDeps['store'];
  onProblem: (problem: string) => void;
}): PdfPageSplits {
  const { ownerId, home, documentId } = place;
  const store = useMemo(
    () => storeGiven ?? pdfPagesStore(ownerId, home, documentId),
    [storeGiven, ownerId, home, documentId],
  );
  const [asking, setAsking] = useState<PdfSplitAsking | null>(null);
  const [busy, setBusy] = useState(false);
  const [said, setSaid] = useState('');
  // A second ask while the bookmarks are read opens once.
  const reading = useRef(false);
  const offered = canSplit && readStored !== null && ready !== null;

  const ask = useCallback(async () => {
    if (!offered || reading.current) return;
    reading.current = true;
    const items = await ready.engine.outline().then(
      (outline) => outline.items,
      (error: unknown) => {
        debugLog('[pdf] outline-failed', String(error));
        return [];
      },
    );
    reading.current = false;
    const at = new Map(ready.pages.map(({ name }, index) => [name, index]));
    const after = chosen.flatMap((name) => (at.has(name) ? [at.get(name)!] : []));
    setAsking({
      count: ready.pages.length,
      bookmarks: pdfSplitBookmarks(items, ready.pages),
      after: after.length > 0 ? pdfPageRuns(after) : '',
    });
  }, [offered, ready, chosen]);

  const split = useCallback(
    async (ask: PdfSplitAsk): Promise<string | null> => {
      if (!asking || !ready || !readStored || busy) return null;
      setBusy(true);
      const made = await splitPdfPages(
        { ask, count: asking.count, bookmarks: asking.bookmarks, documentName },
        pdfPagesDeps({
          engine: ready.engine,
          doc: ready.binding.doc,
          ...{ documentName, readStored, readPicture, store },
        }),
      ).catch((error: unknown) => {
        debugLog('[pdf] split-refused reason=failed made=0', String(error));
        return null;
      });
      setBusy(false);
      if (made && !made.ok && made.reason === 'field') return made.problem;
      setAsking(null);
      if (!made?.ok) {
        onProblem(made?.problem ?? PdfPagesDocumentsCopy.failed);
        return null;
      }
      setSaid(PdfPagesDocumentsCopy.made(made.made.map(({ name }) => name)));
      return null;
    },
    [asking, ready, readStored, readPicture, busy, documentName, store, onProblem],
  );

  const actions: OfficeActions = useMemo(
    () => (offered ? { [PAGES_SPLIT]: { run: () => void ask() } } : {}),
    [offered, ask],
  );

  const cancel = useCallback(() => {
    if (!busy) setAsking(null);
  }, [busy]);

  return { actions, asking: offered ? asking : null, busy, said, ask, split, cancel };
}
