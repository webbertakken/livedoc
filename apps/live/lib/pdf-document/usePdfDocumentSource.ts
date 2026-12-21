'use client';

// A LiveDoc document as the source of pages (docs/specs/035-pdf-documents/organising-pages.md "Inserting", "Deleting,
// extracting and replacing"): the person's own documents listed, this one left out; a press on one reads its tabs
// that may be used, and the one chosen is written as PDF as Combine files writes it, then read as the file the dialog
// holds. Insert's From a LiveDoc document… and Replace's Choose a LiveDoc document… both take their documents so.
import { useCallback, useMemo, useState } from 'react';
import type { TabSummary } from '@livedoc/api-schema';
import {
  browserCombineDocuments,
  combineDocumentRowName,
  readCombineDocumentTabs,
  writeCombineDocument,
  type CombineDocumentDeps,
} from './pdf-combine-documents';
import { insertDocumentOf, type InsertFile } from './pdf-insert-from-pdf';
import type { PdfDocumentOpen } from './usePdfDocument';

type Ready = Extract<PdfDocumentOpen, { phase: 'ready' }>;

/** This document and its owner: whose documents are listed, and the one left out. */
export type PdfDocumentPlace = { readonly ownerId: string; readonly documentId: string };

/** What a document read as a file becomes: the file, or what is said where it could not be read or written. */
export type DocumentRead = InsertFile | { readonly refused: string };

export type PdfDocumentSource = {
  /** Whether the person's documents are listed, to choose one from. */
  readonly choosingDocument: boolean;
  readonly place: PdfDocumentPlace;
  /** The tabs of a document that may be used; null where it cannot be read. */
  readonly documentTabs: (documentId: string) => Promise<readonly TabSummary[] | null>;
  /** Writes a document's tab as PDF and reads it as the file the dialog holds. */
  readonly addDocument: (
    document: { readonly id: string; readonly name: string },
    tab: TabSummary,
    several: boolean,
  ) => Promise<void>;
  /** Lists the documents, or leaves the list. */
  readonly listDocuments: (choosing: boolean) => void;
  /** Bakes a PDF document whose stored file waited for its password. */
  readonly bake: CombineDocumentDeps['bake'];
};

export function usePdfDocumentSource({
  ready,
  place,
  documents: documentsGiven,
  documentTabs: documentTabsGiven,
  reads,
}: {
  ready: Ready | null;
  // This document and its owner; null where no document is offered.
  place: PdfDocumentPlace | null;
  // How another document is read and written as PDF; the browser's where none is given.
  documents?: CombineDocumentDeps;
  documentTabs?: PdfDocumentSource['documentTabs'];
  // The dialog's side of a read: `start` marks it reading and answers which dialog asked; `land` takes what was read.
  reads: {
    readonly start: () => number;
    readonly land: (asked: number, read: DocumentRead) => void;
  };
}): PdfDocumentSource {
  const [choosingDocument, setChoosingDocument] = useState(false);
  const documents = useMemo(() => documentsGiven ?? browserCombineDocuments(), [documentsGiven]);
  const ownerId = place?.ownerId ?? '';
  const documentTabs = useMemo(
    () => documentTabsGiven ?? ((id: string) => readCombineDocumentTabs(ownerId, id)),
    [documentTabsGiven, ownerId],
  );
  const { start, land } = reads;

  const addDocument = useCallback(
    async (
      document: { readonly id: string; readonly name: string },
      tab: TabSummary,
      several: boolean,
    ) => {
      if (!ready || !place) return;
      const name = combineDocumentRowName(document.name, tab.name, several);
      setChoosingDocument(false);
      const asked = start();
      const written = await writeCombineDocument(
        { ownerId: place.ownerId, documentId: document.id, tab },
        documents,
      ).catch(() => ({ ok: false, reason: 'unread' }) as const);
      land(asked, await insertDocumentOf(name, written, ready.engine));
    },
    [ready, place, documents, start, land],
  );

  return {
    choosingDocument,
    place: { ownerId, documentId: place?.documentId ?? '' },
    documentTabs,
    addDocument,
    listDocuments: setChoosingDocument,
    bake: documents.bake,
  };
}
