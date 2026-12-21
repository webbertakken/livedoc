'use client';

// Combining files on a PDF's surface (docs/specs/035-pdf-documents/organising-pages.md "Combining files"; "Share
// roles"): an Editor's or a Participant's where they may copy out and the file lets its pages be organised, as Extract
// is. Pages > Combine files… opens the list with this PDF first; files chosen or dropped are weighed, read and asked
// for their passwords as they join; a LiveDoc document's tab is written as PDF as it joins (a PDF document baked by an
// engine of its own, after its password where it asks one); Combine makes the new document beside this one and opens it. What the list leaves
// out, and what stops a combine, is said in the dialog, which stays open to put it right.
import { useCallback, useMemo, useRef, useState } from 'react';
import type { TabSummary } from '@livedoc/api-schema';
import { isPdfBytes, type PdfEngine } from '@livedoc/pdf-documents';
import { assignAppLocation } from '@/lib/app-location';
import { debugLog } from '@/lib/debug-log';
import type { OfficeActions } from '@/lib/office/office-catalogue';
import type { ReadPicture } from './download-pdf';
import {
  browserCombineDocuments,
  combineDocumentRowName,
  readCombineDocumentTabs,
  writeCombineDocument,
  type CombineBakeWaiting,
  type CombineDocumentDeps,
} from './pdf-combine-documents';
import { pdfNameFromFile, UNTITLED_PDF } from './open-pdf-file';
import {
  combineFilesAdmitted,
  combineMoved,
  combinePdfFiles,
  combineRowOf,
  combineRowUnlocked,
  PdfCombineFilesCopy,
  type CombineRow,
} from './pdf-combine-files';
import type { PdfHome } from './pdf-home';
import { COMBINE_FILES } from './pdf-menus';
import {
  PdfPagesDocumentsCopy,
  pdfPagesDeps,
  pdfPagesStore,
  type PdfPagesDeps,
} from './pdf-pages-documents';
import type { PdfDocumentOpen } from './usePdfDocument';

const openDocument = (documentId: string) => assignAppLocation(`/document/${documentId}`);

type Ready = Pick<Extract<PdfDocumentOpen, { phase: 'ready' }>, 'pages' | 'bytes'> & {
  readonly engine: Pick<PdfEngine, 'bake' | 'keepPages' | 'fileFacts' | 'combinePdfs'>;
  readonly binding: Pick<Extract<PdfDocumentOpen, { phase: 'ready' }>['binding'], 'doc'>;
};

export type PdfCombineFiles = {
  readonly actions: OfficeActions;
  /** The list, while Combine files is open; null otherwise. */
  readonly rows: readonly CombineRow[] | null;
  /** Files are being read as they join. */
  readonly reading: boolean;
  /** The new document is being made. */
  readonly busy: boolean;
  /** What the list left out, or what stopped the last combine: said under the list. */
  readonly problems: readonly string[];
  /** What the last change to the list said, for the polite announcement. */
  readonly said: string;
  readonly ask: () => void;
  readonly add: (files: readonly File[]) => Promise<void>;
  /** The person, and this document, which Add a LiveDoc document… leaves out. */
  readonly place: { readonly ownerId: string; readonly documentId: string };
  /** A document's tabs that may be combined; null where it cannot be read. */
  readonly documentTabs: (documentId: string) => Promise<readonly TabSummary[] | null>;
  /** A LiveDoc document's tab joins, written as PDF; `several`: one of several tabs of it that may. */
  readonly addDocument: (
    document: { readonly id: string; readonly name: string },
    tab: TabSummary,
    several: boolean,
  ) => Promise<void>;
  readonly unlock: (id: string, password: string) => Promise<void>;
  readonly range: (id: string, typed: string) => void;
  readonly move: (id: string, by: -1 | 1) => void;
  readonly remove: (id: string) => void;
  readonly combine: () => Promise<void>;
  readonly cancel: () => void;
};

export function usePdfCombineFiles({
  ready,
  canCombine,
  documentName,
  readStored,
  readPicture,
  place,
  store: storeGiven,
  open = openDocument,
  documents: documentsGiven,
  documentTabs: documentTabsGiven,
}: {
  ready: Ready | null;
  // An Editor or a Participant, where they may copy out and the file lets its pages be organised.
  canCombine: boolean;
  documentName: string;
  readStored: (() => Promise<Uint8Array<ArrayBuffer>>) | null;
  readPicture?: ReadPicture;
  // This document: what the new one is filed beside, kept where it is.
  place: { readonly ownerId: string; readonly home: PdfHome; readonly documentId: string };
  store?: PdfPagesDeps['store'];
  open?: (documentId: string) => void;
  documents?: CombineDocumentDeps;
  documentTabs?: PdfCombineFiles['documentTabs'];
}): PdfCombineFiles {
  const { ownerId, home, documentId } = place;
  const store = useMemo(
    () => storeGiven ?? pdfPagesStore(ownerId, home, documentId),
    [storeGiven, ownerId, home, documentId],
  );
  const [rows, setRows] = useState<readonly CombineRow[] | null>(null);
  const [reading, setReading] = useState(false);
  const [busy, setBusy] = useState(false);
  const [problems, setProblems] = useState<readonly string[]>([]);
  const [said, setSaid] = useState('');
  // The list as it stands, for the reads that finish after it changed.
  const latest = useRef<readonly CombineRow[]>([]);
  // A PDF document's bake that waits for its password, by its row.
  const waitingBakes = useRef(new Map<string, CombineBakeWaiting>());
  const documents = useMemo(() => documentsGiven ?? browserCombineDocuments(), [documentsGiven]);
  const documentTabs = useMemo(
    () => documentTabsGiven ?? ((id: string) => readCombineDocumentTabs(ownerId, id)),
    [documentTabsGiven, ownerId],
  );
  const nextId = useRef(0);
  const offered = canCombine && readStored !== null && ready !== null;

  const update = useCallback((next: readonly CombineRow[]) => {
    latest.current = next;
    setRows(next);
  }, []);

  const ask = useCallback(() => {
    if (!offered) return;
    setProblems([]);
    update([
      {
        id: `row-${(nextId.current += 1)}`,
        name: documentName.trim() || UNTITLED_PDF,
        own: true,
        bytes: null,
        size: ready.bytes,
        pages: ready.pages.length,
        range: '',
        password: null,
        lock: null,
      },
    ]);
  }, [offered, ready, documentName, update]);

  const add = useCallback(
    async (files: readonly File[]) => {
      if (!ready || files.length === 0) return;
      const { admitted, refusals } = combineFilesAdmitted(latest.current, files);
      const said = [...refusals];
      setReading(true);
      const joined: CombineRow[] = [];
      for (const at of admitted) {
        const file = files[at]!;
        const bytes = new Uint8Array(await file.arrayBuffer());
        if (!isPdfBytes(bytes)) {
          debugLog('[pdf] combine-file-refused reason=not-a-pdf');
          said.push(PdfCombineFilesCopy.notAPdf(file.name));
          continue;
        }
        const facts = await ready.engine.fileFacts(bytes, null);
        const id = `row-${(nextId.current += 1)}`;
        const row = combineRowOf(id, { name: file.name, bytes }, facts, pdfNameFromFile(file.name));
        if ('refused' in row) said.push(row.refused);
        else joined.push(row);
      }
      setReading(false);
      setProblems(said);
      if (joined.length === 0) return;
      update([...latest.current, ...joined]);
      setSaid(PdfCombineFilesCopy.added(joined.length));
    },
    [ready, update],
  );

  /** A waiting PDF document baked with its password: its row read again from the bake, or null where none is made. */
  const bakeUnlocked = useCallback(
    async (
      row: CombineRow,
      waiting: CombineBakeWaiting,
      password: string,
    ): Promise<CombineRow | null> => {
      const baked = await documents.bake(waiting, password);
      if (!baked.ok || !ready) {
        if (!baked.ok)
          debugLog(
            `[pdf] combine-file-refused reason=${baked.reason === 'password' ? 'wrong-password' : 'unwritten'}`,
          );
        return null;
      }
      waitingBakes.current.delete(row.id);
      const facts = await ready.engine.fileFacts(baked.bytes, password);
      return {
        ...combineRowUnlocked(row, password, facts),
        bytes: baked.bytes,
        size: baked.bytes.byteLength,
      };
    },
    [documents, ready],
  );

  const unlock = useCallback(
    async (id: string, password: string) => {
      const row = latest.current.find((each) => each.id === id);
      if (!ready || !row?.bytes || !row.lock) return;
      const facts = await ready.engine.fileFacts(row.bytes, password);
      const waiting = waitingBakes.current.get(id);
      const unlocked =
        waiting && facts.kind === 'read'
          ? await bakeUnlocked(row, waiting, password)
          : combineRowUnlocked(row, password, facts);
      if (unlocked === null) {
        update(latest.current.filter((each) => each.id !== id));
        setProblems([PdfCombineFilesCopy.unwritten(row.name)]);
        return;
      }
      update(latest.current.map((each) => (each.id === id ? unlocked : each)));
    },
    [ready, update, bakeUnlocked],
  );

  const addDocument = useCallback(
    async (
      document: { readonly id: string; readonly name: string },
      tab: TabSummary,
      several: boolean,
    ) => {
      if (!ready) return;
      const name = combineDocumentRowName(document.name, tab.name, several);
      setReading(true);
      const written = await writeCombineDocument(
        { ownerId, documentId: document.id, tab },
        documents,
      ).catch((error: unknown) => {
        debugLog('[pdf] combine-document-unread what=tab', String(error));
        return { ok: false, reason: 'unread' } as const;
      });
      if (!written.ok) {
        setReading(false);
        setProblems([
          written.reason === 'unwritten'
            ? PdfCombineFilesCopy.unwritten(name)
            : PdfCombineFilesCopy.unreadable(name),
        ]);
        return;
      }
      const { admitted, refusals } = combineFilesAdmitted(latest.current, [
        { name, size: written.bytes.byteLength },
      ]);
      if (admitted.length === 0) {
        setReading(false);
        setProblems(refusals);
        return;
      }
      const facts = await ready.engine.fileFacts(written.bytes, null);
      setReading(false);
      const id = `row-${(nextId.current += 1)}`;
      const row = combineRowOf(id, { name, bytes: written.bytes }, facts, name);
      if ('refused' in row) {
        setProblems([row.refused]);
        return;
      }
      if (written.waiting) waitingBakes.current.set(id, written.waiting);
      setProblems([]);
      update([...latest.current, row]);
      setSaid(PdfCombineFilesCopy.added(1));
    },
    [ready, ownerId, documents, update],
  );

  const range = useCallback(
    (id: string, typed: string) =>
      update(latest.current.map((row) => (row.id === id ? { ...row, range: typed } : row))),
    [update],
  );

  const move = useCallback(
    (id: string, by: -1 | 1) => {
      const row = latest.current.find((each) => each.id === id);
      if (!row) return;
      update(combineMoved(latest.current, id, by));
      setSaid(PdfCombineFilesCopy.moved(row.name, by));
    },
    [update],
  );

  const remove = useCallback(
    (id: string) => {
      const row = latest.current.find((each) => each.id === id);
      if (!row) return;
      waitingBakes.current.delete(id);
      update(latest.current.filter((each) => each.id !== id));
      setSaid(PdfCombineFilesCopy.removed(row.name));
    },
    [update],
  );

  const combine = useCallback(async () => {
    if (!ready || !readStored || busy || reading) return;
    setBusy(true);
    setProblems([]);
    const deps = pdfPagesDeps({
      engine: ready.engine,
      doc: ready.binding.doc,
      ...{ documentName, readStored, readPicture, store },
    });
    const made = await combinePdfFiles(latest.current, {
      bake: deps.bake,
      combine: (sources, name) => ready.engine.combinePdfs(sources, name),
      store: deps.store,
    }).catch((error: unknown) => {
      debugLog('[pdf] combine-refused reason=failed', String(error));
      return null;
    });
    setBusy(false);
    if (!made?.ok) {
      setProblems([made?.problem ?? PdfPagesDocumentsCopy.failed]);
      return;
    }
    update([]);
    waitingBakes.current.clear();
    setRows(null);
    open(made.documentId);
  }, [ready, readStored, busy, reading, documentName, readPicture, store, update, open]);

  const actions: OfficeActions = useMemo(
    () => (offered ? { [COMBINE_FILES]: { run: ask } } : {}),
    [offered, ask],
  );

  const cancel = useCallback(() => {
    if (busy) return;
    latest.current = [];
    waitingBakes.current.clear();
    setRows(null);
  }, [busy]);

  return {
    actions,
    rows: offered ? rows : null,
    reading,
    busy,
    problems,
    said,
    ask,
    add,
    place: { ownerId, documentId },
    documentTabs,
    addDocument,
    unlock,
    range,
    move,
    remove,
    combine,
    cancel,
  };
}
