'use client';

// Insert from a PDF on a PDF's surface (docs/specs/035-pdf-documents/organising-pages.md "Inserting"): an Editor's, in
// Editing, where the deployment keeps files. Pages > Insert ▸ From a PDF… asks for a file, chosen or dropped, read as
// Combine files reads one, its password asked in its row; its pages by a range and where they go, beside the page in
// view or the last page selected; then keeps the file as a blob of the document and inserts its pages as one undo step,
// through Editing's question on a signed file, said politely, the view on the first new page.
import { useCallback, useMemo, useRef, useState } from 'react';
import type { PageName } from '@livedoc/pdf-documents';
import type { OfficeActions } from '@/lib/office/office-catalogue';
import type { FieldPictureSend } from './pdf-field-picture';
import {
  PdfInsertFromPdfCopy,
  insertFileOf,
  insertFilePages,
  insertFileTooLarge,
  insertFileUnread,
  insertFileUnlocked,
  keepInsertFile,
  type InsertFile,
} from './pdf-insert-from-pdf';
import { PAGES_INSERT_PDF } from './pdf-menus';
import { insertPdfFilePages, type BlankPagePlace } from './pdf-page-insert';
import type { PdfDocumentOpen } from './usePdfDocument';
import type { PdfPageInserts } from './usePdfPageInserts';

type Ready = Extract<PdfDocumentOpen, { phase: 'ready' }>;

const NONE: readonly PageName[] = [];

export type PdfInsertFromPdf = {
  readonly actions: OfficeActions;
  /** The page the pages go beside, by index; null while the dialog is closed. */
  readonly asking: { readonly page: number } | null;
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
}): PdfInsertFromPdf {
  const [asking, setAsking] = useState<{ readonly page: number } | null>(null);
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
      const now = await insertFileUnlocked(file, password, ready.engine);
      if (asked === open.current) setFile(now);
    },
    [ready, file],
  );

  const close = useCallback(() => {
    open.current += 1;
    setAsking(null);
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
    return { [PAGES_INSERT_PDF]: { run: () => setAsking({ page: last }) } };
  }, [offered, ready, page, chosen]);

  return {
    actions,
    asking: offered ? asking : null,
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
