'use client';

// Replacing pages on a PDF's surface (docs/specs/035-pdf-documents/organising-pages.md "Deleting, extracting and
// replacing": Replace): an Editor's, in Editing, where the deployment keeps files. Pages > Replace… and the organise
// view's Replace open Replace pages for the pages selected there, or the page in view; on a signed file Editing's
// question comes first. With Pages of a PDF, a file is chosen or dropped and read as Insert reads one, its password
// asked in its row, and From page names the first of its pages the pages take; or a LiveDoc document chosen and written
// as PDF as Insert writes one, a protected PDF document baked once its password is given; with A picture, one is read as Add
// picture reads one, drawn smaller where asked. Replace keeps the file or the picture as a blob of the document and
// gives each page its content, fitted to the page as it is shown: one undo step, said politely, the view staying.
import { useCallback, useMemo, useRef, useState } from 'react';
import type { PageContent, PageName } from '@livedoc/pdf-documents';
import type { OfficeActions } from '@/lib/office/office-catalogue';
import { debugLog } from '@/lib/debug-log';
import { startPdfEngineWorker } from './pdf-engine-client';
import { browserPictureDrawing } from './custom-stamp-drawing';
import type { PictureDrawing } from './custom-stamp-picture';
import { PdfEditAnyway } from './pdf-edit-anyway';
import type { CombineDocumentDeps } from './pdf-combine-documents';
import type { FieldPictureSend } from './pdf-field-picture';
import {
  insertFileOf,
  insertFileTooLarge,
  insertFileUnlocked,
  insertFileUnread,
  keepInsertFile,
  type InsertFile,
} from './pdf-insert-from-pdf';
import { PAGES_REPLACE } from './pdf-menus';
import { keepPagePicture, PAGE_PICTURE_COPY, sendPagePicture } from './pdf-page-picture';
import { PdfPageReplaceCopy, replaceFromPage, replacePdfPages } from './pdf-page-replace';
import type { PdfDocumentOpen } from './usePdfDocument';
import {
  usePdfDocumentSource,
  type DocumentRead,
  type PdfDocumentPlace,
  type PdfDocumentSource,
} from './usePdfDocumentSource';

type Ready = Extract<PdfDocumentOpen, { phase: 'ready' }>;

const NONE: readonly PageName[] = [];

/** What the pages take: pages of a PDF, or a picture. */
export type ReplaceWith = 'pdf' | 'picture';

/** The picture chosen: kept as a page's, or too large until it is drawn smaller. */
export type ReplacePicture =
  | {
      readonly name: string;
      readonly kept: Parameters<typeof sendPagePicture>[0];
      readonly larger?: undefined;
    }
  | { readonly name: string; readonly larger: Uint8Array<ArrayBuffer>; readonly kept?: undefined };

export type PdfPageReplace = {
  readonly actions: OfficeActions;
  /** The pages replaced, by index in the live order; null while Replace pages is closed. */
  readonly asking: readonly number[] | null;
  /** Editing's question on a signed file, before Replace pages opens; null otherwise. */
  readonly invalidating: string | null;
  readonly with: ReplaceWith;
  readonly file: InsertFile | null;
  /** Where a LiveDoc document is chosen from; null where none is offered. */
  readonly documentSource: PdfDocumentSource | null;
  readonly fromPage: string;
  readonly picture: ReplacePicture | null;
  /** Whether a file or a picture is being read. */
  readonly reading: boolean;
  /** Whether the file or picture is being kept and the pages replaced. */
  readonly busy: boolean;
  /** What stopped the last file, picture or replace, as an alert. */
  readonly problem: string | null;
  /** What the last replace said, for the polite announcement. */
  readonly said: string;
  readonly setWith: (choice: ReplaceWith) => void;
  readonly setFromPage: (typed: string) => void;
  readonly choosePdf: (files: readonly File[]) => Promise<void>;
  readonly unlock: (password: string) => Promise<void>;
  readonly choosePicture: (files: readonly File[]) => Promise<void>;
  readonly scaleDown: () => Promise<void>;
  readonly replace: () => Promise<void>;
  readonly editAnyway: () => void;
  readonly cancel: () => void;
};

export function usePdfPageReplace({
  ready,
  editing,
  page,
  chosen = NONE,
  send,
  drawing,
  place = null,
  documents,
  documentTabs,
}: {
  ready: Ready | null;
  // An Editor in Editing.
  editing: boolean;
  // The page in view, by its index: what Replace pages acts on where no page is selected.
  page: number;
  // The pages selected in the organise view, in the live order: what it acts on where any are.
  chosen?: readonly PageName[];
  // Keeps the file or the picture as a blob of the document; null where the deployment keeps no files.
  send: FieldPictureSend | null;
  // How a picture is read and drawn smaller; the browser's where none is given.
  drawing?: PictureDrawing<unknown>;
  // This document and its owner, for Choose a LiveDoc document…; null where it is not offered.
  place?: PdfDocumentPlace | null;
  // How another document is read and written as PDF.
  documents?: CombineDocumentDeps;
  documentTabs?: PdfDocumentSource['documentTabs'];
}): PdfPageReplace {
  const [asking, setAsking] = useState<readonly number[] | null>(null);
  const [held, setHeld] = useState<{
    readonly pages: readonly number[];
    readonly sentence: string;
  } | null>(null);
  const [choice, setChoice] = useState<ReplaceWith>('pdf');
  const [file, setFile] = useState<InsertFile | null>(null);
  const [fromPage, setFromPage] = useState('1');
  const [picture, setPicture] = useState<ReplacePicture | null>(null);
  const [reading, setReading] = useState(false);
  const [busy, setBusy] = useState(false);
  const [problem, setProblem] = useState<string | null>(null);
  const [said, setSaid] = useState('');
  const drawn = useRef<PictureDrawing<unknown> | null>(drawing ?? null);
  // The dialog being answered: a file read or kept after it closed is let go.
  const open = useRef(0);
  const offered = editing && send !== null && ready !== null;

  const startRead = useCallback(() => {
    setReading(true);
    setProblem(null);
    return open.current;
  }, []);
  const landRead = useCallback((asked: number, read: DocumentRead) => {
    if (asked !== open.current) return;
    setReading(false);
    if ('refused' in read) return setProblem(read.refused);
    setFile(read);
    setFromPage('1');
  }, []);
  const source = usePdfDocumentSource({
    ready,
    place,
    documents,
    documentTabs,
    reads: useMemo(() => ({ start: startRead, land: landRead }), [startRead, landRead]),
  });
  const { listDocuments, bake } = source;

  const close = useCallback(() => {
    open.current += 1;
    listDocuments(false);
    setAsking(null);
    setHeld(null);
    setChoice('pdf');
    setFile(null);
    setFromPage('1');
    setPicture(null);
    setReading(false);
    setBusy(false);
    setProblem(null);
  }, [listDocuments]);

  const ask = useCallback(() => {
    if (!offered || !ready) return;
    const at = new Map(ready.pages.map(({ name }, index) => [name, index]));
    const selected = chosen.flatMap((name) => (at.has(name) ? [at.get(name)!] : []));
    const pages = selected.length > 0 ? selected : ready.pages[page] ? [page] : [];
    if (pages.length === 0) return;
    const sentence = PdfEditAnyway.asks(ready.binding.doc, ready.storedFile);
    if (sentence) setHeld({ pages, sentence });
    else setAsking(pages);
  }, [offered, ready, chosen, page]);

  const choosePdf = useCallback(
    async (files: readonly File[]) => {
      const chosenFile = files[0];
      if (!ready || !chosenFile) return;
      const large = insertFileTooLarge(chosenFile.name, chosenFile.size);
      if (large) return setProblem(large.refused);
      const asked = startRead();
      const read = await chosenFile.arrayBuffer().then(
        (buffer) =>
          insertFileOf({ name: chosenFile.name, bytes: new Uint8Array(buffer) }, ready.engine),
        () => insertFileUnread(chosenFile.name),
      );
      landRead(asked, read);
    },
    [ready, startRead, landRead],
  );

  const unlock = useCallback(
    async (password: string) => {
      if (!ready || !file) return;
      const asked = open.current;
      const now = await insertFileUnlocked(file, password, ready.engine, bake);
      if (asked === open.current) setFile(now);
    },
    [ready, file, bake],
  );

  const readPicture = useCallback(
    async (name: string, bytes: Uint8Array<ArrayBuffer>, smaller: boolean) => {
      const asked = open.current;
      setReading(true);
      setProblem(null);
      drawn.current ??= browserPictureDrawing(startPdfEngineWorker) as PictureDrawing<unknown>;
      const kept = await keepPagePicture(bytes, drawn.current, smaller);
      if (asked !== open.current) return;
      setReading(false);
      if (kept.ok) return setPicture({ name, kept: { bytes: kept.bytes, picture: kept.picture } });
      if (kept.reason === 'larger') return setPicture({ name, larger: bytes });
      debugLog(`[pdf] picture-refused reason=${kept.reason}`);
      setPicture(null);
      setProblem(PAGE_PICTURE_COPY[kept.reason]);
    },
    [],
  );

  const choosePicture = useCallback(
    async (files: readonly File[]) => {
      const chosenFile = files[0];
      if (!chosenFile) return;
      const bytes = await chosenFile.arrayBuffer().then(
        (buffer) => new Uint8Array(buffer),
        () => null,
      );
      if (!bytes) {
        debugLog('[pdf] picture-refused reason=unreadable');
        return setProblem(PAGE_PICTURE_COPY.unreadable);
      }
      await readPicture(chosenFile.name, bytes, false);
    },
    [readPicture],
  );

  const scaleDown = useCallback(async () => {
    if (picture?.larger) await readPicture(picture.name, picture.larger, true);
  }, [picture, readPicture]);

  const replace = useCallback(async () => {
    if (!ready || !asking || !send || busy) return;
    const asked = open.current;
    let contentOf:
      ((at: number, box: PageContent['box'], turn: PageContent['turn']) => PageContent) | null =
      null;
    if (choice === 'pdf') {
      if (!file || file.pages === null) return;
      const from = replaceFromPage(fromPage, { name: file.name, pages: file.pages }, asking.length);
      if (!from.ok) return;
      setBusy(true);
      const kept = await keepInsertFile(file, ready.engine, send);
      if (asked !== open.current) return;
      if (!kept.ok) {
        setBusy(false);
        return setProblem(kept.said);
      }
      contentOf = (at, box, turn) => ({ file: kept.key, index: from.from - 1 + at, box, turn });
    } else {
      if (!picture?.kept) return;
      setBusy(true);
      const sent = await sendPagePicture(picture.kept, send);
      if (asked !== open.current) return;
      if (!sent.ok) {
        setBusy(false);
        return setProblem(PAGE_PICTURE_COPY[sent.reason === 'larger' ? 'too_large' : sent.reason]);
      }
      contentOf = (_, box, turn) => ({ picture: sent.picture, box, turn });
    }
    // organising-pages.md "Deleting, extracting and replacing": fitted to each page as it is shown now.
    const boxes = await ready.engine.pageBoxes(asking);
    if (asked !== open.current) return;
    const replacing = asking.flatMap((index, at) => {
      const shown = ready.pages[index];
      const box = boxes[at]?.crop;
      return shown && box
        ? [{ page: shown.name, content: contentOf(at, box, shown.rotation) }]
        : [];
    });
    const count = replacePdfPages({ doc: ready.binding.doc, undo: ready.undo }, replacing);
    const first = asking[0]!;
    close();
    if (count > 0) setSaid(PdfPageReplaceCopy.replaced(count, first));
  }, [ready, asking, send, busy, choice, file, fromPage, picture, close]);

  const editAnyway = useCallback(() => {
    if (!held || !ready) return;
    PdfEditAnyway.keep(ready.storedFile);
    setHeld(null);
    setAsking(held.pages);
  }, [held, ready]);

  // organising-pages.md "Telemetry and observability": a From page Replace cannot take, logged as it is typed.
  const typeFromPage = useCallback(
    (typed: string) => {
      setFromPage(typed);
      const pages = file?.pages;
      if (!asking || pages === null || pages === undefined || !file) return;
      const from = replaceFromPage(typed, { name: file.name, pages }, asking.length);
      if (!from.ok) debugLog(`[pdf] replace-refused reason=${from.reason}`);
    },
    [file, asking],
  );

  const setWith = useCallback(
    (next: ReplaceWith) => {
      setChoice(next);
      setProblem(null);
      listDocuments(false);
    },
    [listDocuments],
  );

  const actions: OfficeActions = useMemo(
    () => (offered && ready?.pages[page] ? { [PAGES_REPLACE]: { run: ask } } : {}),
    [offered, ready, page, ask],
  );

  return {
    actions,
    asking: offered ? asking : null,
    invalidating: held?.sentence ?? null,
    with: choice,
    file,
    documentSource: place ? source : null,
    fromPage,
    picture,
    reading,
    busy,
    problem,
    said,
    setWith,
    setFromPage: typeFromPage,
    choosePdf,
    unlock,
    choosePicture,
    scaleDown,
    replace,
    editAnyway,
    cancel: close,
  };
}
