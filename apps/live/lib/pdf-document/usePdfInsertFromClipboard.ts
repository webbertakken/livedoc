'use client';

// Insert ▸ From the clipboard on a PDF's surface (docs/specs/035-pdf-documents/organising-pages.md "Inserting"): an
// Editor's, in Editing. Pages > Insert ▸ From the clipboard and the organise view's Insert ask where, as a blank page
// does, beside the page in view or the last page selected; Insert reads the clipboard then, a picture before text,
// and makes its pages: a picture's page of its size, or pages of text in the person's Default font. They are inserted
// as one undo step, through Editing's question on a signed file, said politely, the view on the first new page; a
// clipboard that gives nothing to insert is said in the dialog.
import { useCallback, useMemo, useRef, useState } from 'react';
import type { PageName } from '@livedoc/pdf-documents';
import { debugLog } from '@/lib/debug-log';
import type { OfficeActions } from '@/lib/office/office-catalogue';
import { readUserPreferences } from '@/lib/user-preferences';
import { browserPictureDrawing } from './custom-stamp-drawing';
import type { PictureDrawing } from './custom-stamp-picture';
import {
  CLIPBOARD_PAGES_REFUSED,
  PdfClipboardPagesCopy,
  makeClipboardPages,
  readClipboardForPages,
  type ClipboardPagesRefusal,
  type ClipboardReading,
} from './pdf-clipboard-pages';
import { pdfDefaultFont } from './pdf-default-font';
import { startPdfEngineWorker } from './pdf-engine-client';
import type { FieldPictureSend } from './pdf-field-picture';
import { PAGES_INSERT_CLIPBOARD } from './pdf-menus';
import { blankPageSize, insertClipboardPages, type BlankPagePlace } from './pdf-page-insert';
import type { PdfDocumentOpen } from './usePdfDocument';
import type { PdfPageInserts } from './usePdfPageInserts';

type Ready = Extract<PdfDocumentOpen, { phase: 'ready' }>;

const NONE: readonly PageName[] = [];

export type PdfInsertFromClipboard = {
  readonly actions: OfficeActions;
  /** The page the pages go beside, by index; null while the dialog is closed. */
  readonly asking: { readonly page: number } | null;
  /** Whether the clipboard is being read and its pages made. */
  readonly busy: boolean;
  /** What stopped the last insert, as an alert. */
  readonly problem: string | null;
  readonly insert: (where: BlankPagePlace) => Promise<void>;
  readonly cancel: () => void;
};

/** The browser's clipboard, or none where the page has none. */
const browserClipboard = (): ClipboardReading | null =>
  typeof navigator !== 'undefined' && navigator.clipboard
    ? {
        ...(typeof navigator.clipboard.read === 'function'
          ? { read: () => navigator.clipboard.read() }
          : {}),
        readText: () => navigator.clipboard.readText(),
      }
    : null;

export function usePdfInsertFromClipboard({
  ready,
  inserts,
  send,
  page,
  chosen = NONE,
  clipboard,
  drawing,
}: {
  ready: Ready | null;
  // The inserts of the pages: Editing's question on a signed file, and what an insert says.
  inserts: Pick<PdfPageInserts, 'canInsert' | 'guard' | 'land'>;
  // Keeps a picture as a blob of the document; null where the deployment keeps no files.
  send: FieldPictureSend | null;
  // The page in view, by its index.
  page: number;
  // The pages selected in the organise view, in the live order: the pages go beside the last of them.
  chosen?: readonly PageName[];
  // The clipboard read; the browser's where none is given.
  clipboard?: ClipboardReading;
  // How a picture is read and drawn smaller; the browser's where none is given.
  drawing?: PictureDrawing<unknown>;
}): PdfInsertFromClipboard {
  const [asking, setAsking] = useState<{ readonly page: number } | null>(null);
  const [busy, setBusy] = useState(false);
  const [problem, setProblem] = useState<string | null>(null);
  // The question open: an answer to one closed since is never inserted.
  const open = useRef(0);
  const drawn = useRef<PictureDrawing<unknown> | null>(drawing ?? null);

  const close = useCallback(() => {
    open.current += 1;
    setAsking(null);
    setBusy(false);
    setProblem(null);
  }, []);

  const refuse = useCallback((reason: ClipboardPagesRefusal) => {
    debugLog(`[pdf] clipboard-pages-refused reason=${reason}`);
    setProblem(CLIPBOARD_PAGES_REFUSED[reason]);
    setBusy(false);
  }, []);

  const insert = useCallback(
    async (where: BlankPagePlace) => {
      if (!ready || !asking || busy) return;
      const asked = open.current;
      const at = asking.page;
      const size = blankPageSize(ready.pages, at, where);
      if (!size) return;
      // organising-pages.md "Inserting": the clipboard is read as Insert is pressed, while the press lets it be.
      const reading = clipboard ?? browserClipboard();
      setBusy(true);
      setProblem(null);
      const started = performance.now();
      const held = reading
        ? await readClipboardForPages(reading)
        : ({ kind: 'refused', reason: 'denied' } as const);
      if (asked !== open.current) return;
      if (held.kind === 'refused') return refuse(held.reason);
      drawn.current ??= browserPictureDrawing(startPdfEngineWorker) as PictureDrawing<unknown>;
      const made = await makeClipboardPages(held, {
        lay: (edit) => ready.engine.layTextBox(edit),
        page: at,
        size,
        font: pdfDefaultFont(readUserPreferences()),
        drawing: drawn.current,
        send,
      });
      if (asked !== open.current) return;
      if (!made.ok) return refuse(made.reason);
      debugLog(
        `[pdf] clipboard-pages kind=${made.kind} pages=${made.pages.length} chars=${held.kind === 'text' ? held.text.length : 0} smaller=${made.smaller} ms=${Math.round(performance.now() - started)}`,
      );
      close();
      inserts.guard(() => {
        const inserted = insertClipboardPages(
          {
            doc: ready.binding.doc,
            undo: ready.undo,
            storedPages: ready.storedPages,
            pages: ready.pages,
          },
          at,
          where,
          made.pages,
        );
        inserts.land(inserted, () =>
          made.kind === 'picture'
            ? PdfClipboardPagesCopy.picture(where, at, made.smaller)
            : PdfClipboardPagesCopy.text(inserted?.ok ? inserted.count : 0, where, at),
        );
      });
    },
    [ready, asking, busy, clipboard, send, refuse, close, inserts],
  );

  const offered = inserts.canInsert && ready !== null;
  const actions: OfficeActions = useMemo(() => {
    const here = ready?.pages[page];
    if (!offered || !here || !ready) return {};
    const names = ready.pages.map(({ name }) => name);
    const pages = chosen.length > 0 ? chosen : [here.name];
    const last = Math.max(...pages.map((name) => names.indexOf(name)));
    return { [PAGES_INSERT_CLIPBOARD]: { run: () => setAsking({ page: last }) } };
  }, [offered, ready, page, chosen]);

  return {
    actions,
    asking: offered ? asking : null,
    busy,
    problem,
    insert,
    cancel: close,
  };
}
