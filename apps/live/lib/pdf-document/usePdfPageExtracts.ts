'use client';

// Extracting pages on a PDF's surface (docs/specs/035-pdf-documents/organising-pages.md "Deleting, extracting and
// replacing": Extract; "Share roles"): an Editor's or a Participant's, where the sharing lets them copy out. Pages >
// Extract… and the organise view's Extract open Extract pages for the pages selected there, or the page in view;
// Extract makes new PDF documents of them, beside this one, then deletes them here where asked: Delete's own path,
// asked first where Delete asks, an Editor's in Editing alone. One document made, nothing deleted, opens it; else what
// was made is said politely.
import { useCallback, useMemo, useState } from 'react';
import type { PageName, PdfEngine } from '@livedoc/pdf-documents';
import { assignAppLocation } from '@/lib/app-location';
import { debugLog } from '@/lib/debug-log';
import type { OfficeActions } from '@/lib/office/office-catalogue';
import { bakeForDownload, type ReadPicture } from './download-pdf';
import { PAGES_EXTRACT } from './pdf-menus';
import {
  extractPdfPages,
  pdfExtractStore,
  PdfPageExtractsCopy,
  type PdfExtractAs,
  type PdfExtractDeps,
} from './pdf-page-extract';
import type { PdfHome } from './pdf-home';
import type { PdfDocumentOpen } from './usePdfDocument';

const openDocument = (documentId: string) => assignAppLocation(`/document/${documentId}`);

type Ready = Pick<Extract<PdfDocumentOpen, { phase: 'ready' }>, 'pages'> & {
  readonly engine: Pick<PdfEngine, 'bake' | 'keepPages'>;
  readonly binding: Pick<Extract<PdfDocumentOpen, { phase: 'ready' }>['binding'], 'doc'>;
};

const NONE: readonly PageName[] = [];

/** What Extract pages is asked with: the pages, by index in the live order and by name, and whether that is all. */
export type PdfExtractAsking = {
  readonly indexes: readonly number[];
  readonly names: readonly PageName[];
  /** Every page is extracted: none may be deleted after. */
  readonly all: boolean;
  /** Delete pages after extracting is offered: an Editor in Editing. */
  readonly deletable: boolean;
};

export type PdfPageExtracts = {
  readonly actions: OfficeActions;
  /** Extract pages, while it is open; null otherwise. */
  readonly asking: PdfExtractAsking | null;
  /** Extract is making the documents. */
  readonly busy: boolean;
  /** What the last extract said, for the polite announcement. */
  readonly said: string;
  readonly ask: () => void;
  readonly extract: (as: PdfExtractAs, deleteAfter: boolean) => Promise<void>;
  readonly cancel: () => void;
};

export function usePdfPageExtracts({
  ready,
  canExtract,
  editing,
  page,
  chosen = NONE,
  documentName,
  readStored,
  readPicture,
  place,
  store: storeGiven,
  remove,
  open = openDocument,
  onProblem,
}: {
  ready: Ready | null;
  // An Editor or a Participant, where the sharing lets them copy out, with the stored file at hand.
  canExtract: boolean;
  // An Editor in Editing: the pages may be deleted after.
  editing: boolean;
  // The page in view, by its index: what Extract acts on where no page is selected.
  page: number;
  // The pages selected in the organise view, in the live order.
  chosen?: readonly PageName[];
  documentName: string;
  readStored: (() => Promise<Uint8Array<ArrayBuffer>>) | null;
  readPicture?: ReadPicture;
  // This document, by its owner, its place and its id: what a document made is filed beside, kept where it is.
  place: { readonly ownerId: string; readonly home: PdfHome; readonly documentId: string };
  // Stores a PDF document beside this one; by default as `place` says.
  store?: PdfExtractDeps['store'];
  // Delete's own path: asks first where it should.
  remove: (pages: readonly PageName[]) => void;
  // Opens the document made.
  open?: (documentId: string) => void;
  onProblem: (problem: string) => void;
}): PdfPageExtracts {
  const { ownerId, home, documentId } = place;
  const store = useMemo(
    () => storeGiven ?? pdfExtractStore(ownerId, home, documentId),
    [storeGiven, ownerId, home, documentId],
  );
  const [asking, setAsking] = useState<PdfExtractAsking | null>(null);
  const [busy, setBusy] = useState(false);
  const [said, setSaid] = useState('');
  const offered = canExtract && readStored !== null && ready !== null;

  const ask = useCallback(() => {
    if (!offered) return;
    const at = new Map(ready.pages.map(({ name }, index) => [name, index]));
    const picked = chosen.flatMap((name) => (at.has(name) ? [at.get(name)!] : []));
    const indexes = (picked.length > 0 ? picked : ready.pages[page] ? [page] : []).sort(
      (a, b) => a - b,
    );
    if (indexes.length === 0) return;
    setAsking({
      indexes,
      names: indexes.map((index) => ready.pages[index]!.name),
      all: indexes.length === ready.pages.length,
      deletable: editing,
    });
  }, [offered, ready, chosen, page, editing]);

  const extract = useCallback(
    async (as: PdfExtractAs, deleteAfter: boolean) => {
      if (!asking || !ready || !readStored || busy) return;
      const deleting = deleteAfter && asking.deletable && !asking.all;
      setBusy(true);
      const extracted = await extractPdfPages(
        { indexes: asking.indexes, as, documentName, deleting },
        {
          bake: () =>
            bakeForDownload({
              engine: ready.engine,
              doc: ready.binding.doc,
              documentName,
              readStored,
              ...(readPicture ? { readPicture } : {}),
            }),
          keepPages: (bytes, indexes) => ready.engine.keepPages(bytes, indexes),
          store,
        },
      ).catch((error: unknown) => {
        debugLog('[pdf] extract-refused reason=failed made=0', String(error));
        return null;
      });
      setBusy(false);
      setAsking(null);
      if (!extracted?.ok) return onProblem(extracted?.problem ?? PdfPageExtractsCopy.failed);
      const names = extracted.made.map(({ name }) => name);
      if (deleting) remove(asking.names);
      if (names.length === 1 && !deleting) return open(extracted.made[0]!.documentId);
      setSaid(PdfPageExtractsCopy.made(names));
    },
    [asking, ready, readStored, readPicture, busy, documentName, store, remove, open, onProblem],
  );

  const actions: OfficeActions = useMemo(
    () => (offered && ready.pages[page] ? { [PAGES_EXTRACT]: { run: ask } } : {}),
    [offered, ready, page, ask],
  );

  const cancel = useCallback(() => {
    if (!busy) setAsking(null);
  }, [busy]);

  return { actions, asking: offered ? asking : null, busy, said, ask, extract, cancel };
}
