'use client';

// Insert > Bookmarks from headings (docs/specs/035-pdf-documents/document-tools.md "Making bookmarks from headings"),
// an Editor's in Editing: the file's headings read from the engine, every one ticked; Make bookmarks adds those ticked
// after every bookmark there is, nested by level, one undo step, live for everyone, and shows the Outline panel.
import { useCallback, useMemo, useRef, useState } from 'react';
import type * as Y from 'yjs';
import {
  BookmarkHeadings,
  Bookmarks,
  PdfChange,
  PdfChangeset,
  PdfLiveChanges,
  type HeadingsRead,
  type PageInfo,
  type PdfEngine,
} from '@livedoc/pdf-documents';
import { debugLog } from '@/lib/debug-log';
import type { OfficeActions } from '@/lib/office/office-catalogue';
import { track } from '@/lib/telemetry';
import { INSERT_BOOKMARKS_FROM_HEADINGS } from './pdf-menus';
import { PDF_LOCAL_ORIGIN, type PdfUndo } from './pdf-undo';

/** What it reads of the open file: its headings and outline, its pages, its live changes and this person's undo. */
type Ready = {
  readonly engine: Pick<PdfEngine, 'headings' | 'outline'>;
  readonly pages: readonly PageInfo[];
  readonly binding: { readonly doc: Y.Doc };
  readonly undo: Pick<PdfUndo, 'step'>;
};

/** What the dialog shows: closed, the headings being read, unread, or those found with the ones ticked. */
export type PdfHeadingsView =
  | { readonly phase: 'closed' }
  | { readonly phase: 'reading' }
  | { readonly phase: 'failed' }
  | {
      readonly phase: 'ready';
      readonly read: HeadingsRead;
      /** The headings ticked, by their index in `read.headings`. */
      readonly ticked: ReadonlySet<number>;
    };

export type PdfBookmarksFromHeadings = {
  readonly actions: OfficeActions;
  readonly view: PdfHeadingsView;
  readonly tick: (at: number, on: boolean) => void;
  /** Makes a bookmark of every heading ticked; answers how many were made. */
  readonly make: () => Promise<number>;
  readonly close: () => void;
};

export function usePdfBookmarksFromHeadings({
  ready,
  editing,
  revealOutline,
}: {
  ready: Ready | null;
  // An Editor in Editing.
  editing: boolean;
  revealOutline: () => void;
}): PdfBookmarksFromHeadings {
  const [view, setView] = useState<PdfHeadingsView>({ phase: 'closed' });
  // Which opening a read answers: one that lands after Close, or after a later opening, is dropped.
  const opening = useRef(0);

  const open = useCallback(() => {
    if (!ready) return;
    const asked = (opening.current += 1);
    setView({ phase: 'reading' });
    ready.engine.headings().then(
      (read) => {
        if (opening.current !== asked) return;
        setView({ phase: 'ready', read, ticked: new Set(read.headings.map((_, at) => at)) });
      },
      (error: unknown) => {
        debugLog('[pdf] headings-failed', String(error));
        if (opening.current === asked) setView({ phase: 'failed' });
      },
    );
  }, [ready]);

  const close = useCallback(() => {
    opening.current += 1;
    setView({ phase: 'closed' });
  }, []);

  const tick = useCallback((at: number, on: boolean) => {
    setView((now) => {
      if (now.phase !== 'ready') return now;
      const ticked = new Set(now.ticked);
      if (on) ticked.add(at);
      else ticked.delete(at);
      return { ...now, ticked };
    });
  }, []);

  const make = useCallback(async (): Promise<number> => {
    if (!ready || view.phase !== 'ready') return 0;
    const chosen = view.read.headings.filter((_, at) => view.ticked.has(at));
    const { doc } = ready.binding;
    const file = (await ready.engine.outline()).items;
    const first = Bookmarks.lastRank(file, PdfLiveChanges.bookmarks(doc), null);
    const made = BookmarkHeadings.bookmarks(
      chosen,
      ready.pages.map(({ name }) => name),
      first,
    );
    const home = ready.pages[0]?.name;
    if (made.length === 0 || !home) {
      close();
      return 0;
    }
    const changes = made.map(({ id, entry }) => PdfChange.bookmark(id, false, entry));
    const refusal = ready.undo.step({ page: home }, () => {
      const result = PdfChangeset.apply(doc, changes, PDF_LOCAL_ORIGIN);
      return result.ok ? null : result.refusal;
    });
    debugLog(
      refusal
        ? `[pdf] bookmark-refused op=headings reason=${refusal}`
        : `[pdf] bookmark-changed op=headings count=${made.length}`,
    );
    close();
    if (refusal) return 0;
    track('Pdf', 'Changed', 'BookmarksFromHeadings');
    revealOutline();
    return made.length;
  }, [ready, view, close, revealOutline]);

  const actions: OfficeActions = useMemo(
    () => (ready && editing ? { [INSERT_BOOKMARKS_FROM_HEADINGS]: { run: open } } : {}),
    [ready, editing, open],
  );

  return { actions, view, tick, make, close };
}
