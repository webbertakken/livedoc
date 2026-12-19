'use client';

// Insert from a PDF and from a LiveDoc document on a PDF's surface (docs/specs/035-pdf-documents/organising-pages.md
// "Inserting"): an Editor's, in Editing, where the deployment keeps files. Pages > Insert ▸ From a PDF… asks for a
// file, chosen or dropped, read as Combine files reads one; From a LiveDoc document… asks for one of the person's
// documents and writes its tab as PDF as Combine files does. A protected one asks its password in its row; its pages
// are chosen by a range and where they go, beside the page in view or the last page selected; then the PDF is kept as
// a blob of the document and its pages inserted as one undo step, through Editing's question on a signed file, said
// politely, the view on the first new page.
import { useCallback, useMemo, useRef, useState } from 'react';
import type { TabSummary } from '@livedoc/api-schema';
import type { PageName } from '@livedoc/pdf-documents';
import type { OfficeActions } from '@/lib/office/office-catalogue';
import {
  browserCombineDocuments,
  combineDocumentRowName,
  readCombineDocumentTabs,
  writeCombineDocument,
  type CombineDocumentDeps,
} from './pdf-combine-documents';
import type { FieldPictureSend } from './pdf-field-picture';
import {
  PdfInsertFromPdfCopy,
  insertDocumentOf,
  insertFileOf,
  insertFilePages,
  insertFileTooLarge,
  insertFileUnread,
  insertFileUnlocked,
  keepInsertFile,
  type InsertFile,
} from './pdf-insert-from-pdf';
import { PAGES_INSERT_DOCUMENT, PAGES_INSERT_PDF } from './pdf-menus';
import { insertPdfFilePages, type BlankPagePlace } from './pdf-page-insert';
import type { PdfDocumentOpen } from './usePdfDocument';
import type { PdfPageInserts } from './usePdfPageInserts';

type Ready = Extract<PdfDocumentOpen, { phase: 'ready' }>;

const NONE: readonly PageName[] = [];

/** Where the pages come from: a PDF file of the computer, or a LiveDoc document written as PDF. */
export type InsertSource = 'pdf' | 'document';

export type PdfInsertFromPdf = {
  readonly actions: OfficeActions;
  /** The page the pages go beside, by index, and where they come from; null while the dialog is closed. */
  readonly asking: { readonly page: number; readonly from: InsertSource } | null;
  /** Whether the person's documents are listed, to choose one from. */
  readonly choosingDocument: boolean;
  /** This document, left out of the list, and whose documents are listed. */
  readonly place: { readonly ownerId: string; readonly documentId: string };
  /** The tabs of a document that may be inserted; null where it cannot be read. */
  readonly documentTabs: (documentId: string) => Promise<readonly TabSummary[] | null>;
  /** Writes a document's tab as PDF and reads it as the file to insert. */
  readonly addDocument: (
    document: { readonly id: string; readonly name: string },
    tab: TabSummary,
    several: boolean,
  ) => Promise<void>;
  /** Lists the documents again, or leaves the list: back to the file chosen, or the dialog closed. */
  readonly chooseDocument: (choosing: boolean) => void;
  /** The file chosen; null before one is read. */
  readonly file: InsertFile | null;
  readonly range: string;
  /** Whether a file is being read. */
  readonly reading: boolean;
  /** Whether the file is being kept and its pages inserted. */
  readonly busy: boolean;
  /** What stopped the last file or insert, as an alert. */
  readonly problem: string | null;
  readonly choose: (files: readonly File[]) => Promise<void>;
  readonly unlock: (password: string) => Promise<void>;
  readonly setRange: (range: string) => void;
  readonly insert: (where: BlankPagePlace) => Promise<void>;
  readonly cancel: () => void;
};

export function usePdfInsertFromPdf({
  ready,
  inserts,
  send,
  page,
  chosen = NONE,
  place = null,
  documents: documentsGiven,
  documentTabs: documentTabsGiven,
}: {
  ready: Ready | null;
  // The inserts of the pages: Editing's question on a signed file, and what an insert says.
  inserts: Pick<PdfPageInserts, 'canInsert' | 'guard' | 'land'>;
  // Keeps the file as a blob of the document; null where the deployment keeps no files.
  send: FieldPictureSend | null;
  // The page in view, by its index.
  page: number;
  // The pages selected in the organise view, in the live order.
  chosen?: readonly PageName[];
  // This document and its owner, for Insert from a LiveDoc document; null offers only From a PDF….
  place?: { readonly ownerId: string; readonly documentId: string } | null;
  // How another document is read and written as PDF.
  documents?: CombineDocumentDeps;
  documentTabs?: PdfInsertFromPdf['documentTabs'];
}): PdfInsertFromPdf {
  const [asking, setAsking] = useState<PdfInsertFromPdf['asking']>(null);
  const [choosingDocument, setChoosingDocument] = useState(false);
  const documents = useMemo(() => documentsGiven ?? browserCombineDocuments(), [documentsGiven]);
  const [file, setFile] = useState<InsertFile | null>(null);
  const [range, setRange] = useState('');
  const [reading, setReading] = useState(false);
  const [busy, setBusy] = useState(false);
  const [problem, setProblem] = useState<string | null>(null);
  // The dialog being answered: a file read or kept after it closed is let go.
  const open = useRef(0);
  const offered = inserts.canInsert && send !== null && ready !== null;

  const choose = useCallback(
    async (files: readonly File[]) => {
      const chosenFile = files[0];
      if (!ready || !chosenFile) return;
      const asked = open.current;
      const large = insertFileTooLarge(chosenFile.name, chosenFile.size);
      if (large) return setProblem(large.refused);
      setReading(true);
      setProblem(null);
      const read = await chosenFile.arrayBuffer().then(
        (buffer) =>
          insertFileOf({ name: chosenFile.name, bytes: new Uint8Array(buffer) }, ready.engine),
        () => insertFileUnread(chosenFile.name),
      );
      if (asked !== open.current) return;
      setReading(false);
      if ('refused' in read) return setProblem(read.refused);
      setFile(read);
      setRange('');
    },
    [ready],
  );

  const unlock = useCallback(
    async (password: string) => {
      if (!ready || !file) return;
      const asked = open.current;
      const now = await insertFileUnlocked(file, password, ready.engine, documents.bake);
      if (asked === open.current) setFile(now);
    },
    [ready, file, documents],
  );

  const ownerId = place?.ownerId ?? '';
  const documentTabs = useMemo(
    () => documentTabsGiven ?? ((id: string) => readCombineDocumentTabs(ownerId, id)),
    [documentTabsGiven, ownerId],
  );

  const addDocument = useCallback(
    async (
      document: { readonly id: string; readonly name: string },
      tab: TabSummary,
      several: boolean,
    ) => {
      if (!ready || !place) return;
      const asked = open.current;
      const name = combineDocumentRowName(document.name, tab.name, several);
      setChoosingDocument(false);
      setReading(true);
      setProblem(null);
      const written = await writeCombineDocument(
        { ownerId: place.ownerId, documentId: document.id, tab },
        documents,
      ).catch(() => ({ ok: false, reason: 'unread' }) as const);
      const read = await insertDocumentOf(name, written, ready.engine);
      if (asked !== open.current) return;
      setReading(false);
      if ('refused' in read) return setProblem(read.refused);
      setFile(read);
      setRange('');
    },
    [ready, place, documents],
  );

  const chooseDocument = useCallback(
    (choosing: boolean) => {
      // Back from the list with nothing chosen closes the dialog.
      if (!choosing && !file) {
        open.current += 1;
        setAsking(null);
      }
      setChoosingDocument(choosing);
    },
    [file],
  );

  const close = useCallback(() => {
    open.current += 1;
    setAsking(null);
    setChoosingDocument(false);
    setFile(null);
    setRange('');
    setReading(false);
    setBusy(false);
    setProblem(null);
  }, []);

  const insert = useCallback(
    async (where: BlankPagePlace) => {
      if (!ready || !asking || !file || !send || busy) return;
      const pages = insertFilePages(file, range);
      if (!pages?.ok) return;
      const asked = open.current;
      setBusy(true);
      const kept = await keepInsertFile(file, ready.engine, send);
      if (asked !== open.current) return;
      if (!kept.ok) {
        setBusy(false);
        setProblem(kept.said);
        return;
      }
      const at = asking.page;
      const source = asking.from === 'document' ? 'LiveDoc' : 'Pdf';
      close();
      inserts.guard(() => {
        const inserted = insertPdfFilePages(
          {
            doc: ready.binding.doc,
            undo: ready.undo,
            storedPages: ready.storedPages,
            pages: ready.pages,
          },
          at,
          where,
          kept.key,
          pages.pages,
          source,
        );
        inserts.land(inserted, () =>
          PdfInsertFromPdfCopy.inserted(inserted?.ok ? inserted.count : 0, where, at),
        );
      });
    },
    [ready, asking, file, send, busy, range, close, inserts],
  );

  const actions: OfficeActions = useMemo(() => {
    const here = ready?.pages[page];
    if (!offered || !here || !ready) return {};
    const names = ready.pages.map(({ name }) => name);
    const pages = chosen.length > 0 ? chosen : [here.name];
    const last = Math.max(...pages.map((name) => names.indexOf(name)));
    return {
      [PAGES_INSERT_PDF]: { run: () => setAsking({ page: last, from: 'pdf' }) },
      ...(place
        ? {
            [PAGES_INSERT_DOCUMENT]: {
              run: () => {
                setAsking({ page: last, from: 'document' });
                setChoosingDocument(true);
              },
            },
          }
        : {}),
    };
  }, [offered, ready, page, chosen, place]);

  return {
    actions,
    asking: offered ? asking : null,
    choosingDocument,
    place: { ownerId, documentId: place?.documentId ?? '' },
    documentTabs,
    addDocument,
    chooseDocument,
    file,
    range,
    reading,
    busy,
    problem,
    choose,
    unlock,
    setRange,
    insert,
    cancel: close,
  };
}
