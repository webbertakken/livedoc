'use client';

// The outline the Bookmarks tab shows (docs/specs/035-pdf-documents/reading-surface.md "Outline"; document-tools.md
// "Changing bookmarks"): the file's, read from the engine and read again as the pages shown change, with every
// bookmark changed here over it, live as anyone changes one. The tree shown stays while the outline is read again.
import { useEffect, useMemo, useState } from 'react';
import type * as Y from 'yjs';
import {
  Bookmarks,
  PdfLiveChanges,
  type BookmarkEntry,
  type BookmarkId,
  type FileBookmark,
  type Outline,
  type PageInfo,
  type PdfEngine,
  type ShownBookmark,
} from '@livedoc/pdf-documents';
import { debugLog } from '@/lib/debug-log';

export type PdfOutlineRead =
  | { readonly phase: 'reading' }
  | { readonly phase: 'failed' }
  | {
      readonly phase: 'ready';
      /** The file's bookmarks as the engine read them, each of the stored file's with its id. */
      readonly file: readonly FileBookmark[];
      /** The outline shown: the file's with the changes over it. */
      readonly shown: readonly ShownBookmark[];
      readonly cut: boolean;
    };

const NONE: ReadonlyMap<BookmarkId, BookmarkEntry> = new Map();

export function usePdfOutline(
  engine: Pick<PdfEngine, 'outline'>,
  pages: readonly PageInfo[],
  doc: Y.Doc | null,
): PdfOutlineRead {
  const [read, setRead] = useState<
    | { phase: 'reading' }
    | { phase: 'failed' }
    | { phase: 'ready'; file: readonly FileBookmark[]; cut: boolean }
  >({ phase: 'reading' });

  // Read again as the pages shown change (an insert lands, by anyone, or is undone); the tree shown stays meanwhile.
  useEffect(() => {
    let gone = false;
    engine.outline().then(
      (outline: Outline) => {
        if (!gone) setRead({ phase: 'ready', file: outline.items, cut: outline.cut });
      },
      (error: unknown) => {
        debugLog('[pdf] outline-failed', String(error));
        if (!gone) setRead({ phase: 'failed' });
      },
    );
    return () => {
      gone = true;
    };
  }, [engine, pages]);

  // The bookmarks changed here, by anyone, read again as the live changes change; held with the doc they came from.
  const [live, setLive] = useState<{
    doc: Y.Doc;
    entries: ReadonlyMap<BookmarkId, BookmarkEntry>;
  } | null>(null);
  useEffect(() => {
    if (!doc) return undefined;
    const update = () => setLive({ doc, entries: PdfLiveChanges.bookmarks(doc) });
    update();
    doc.on('update', update);
    return () => doc.off('update', update);
  }, [doc]);
  const entries = live && live.doc === doc ? live.entries : NONE;

  return useMemo(
    () => (read.phase === 'ready' ? { ...read, shown: Bookmarks.shown(read.file, entries) } : read),
    [read, entries],
  );
}
