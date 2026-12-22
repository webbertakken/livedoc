'use client';

// Changing bookmarks in Editing (docs/specs/035-pdf-documents/document-tools.md "Changing bookmarks"): Add puts one
// last under the bookmark focused, or at the top level, titled by the text selected or the page in view, leading to
// the view's page, top and zoom; Rename keeps a title of 1 to PDF_NAME_MAX_CHARS characters; Set destination leads one
// to the view; Look sets bold, italic and a colour; Delete takes one and what is under it; a move puts one, with
// what is under it, at a place. Each one step of undo, live for everyone; only a session that may change the document
// in Editing (`offered`) is handed these.
import { useMemo } from 'react';
import type * as Y from 'yjs';
import {
  BookmarkMoves,
  Bookmarks,
  PdfChange,
  PdfChangeset,
  PdfLiveChanges,
  PDF_NAME_MAX_CHARS,
  type BookmarkId,
  type BookmarkLook,
  type BookmarkPlace,
  type BookmarkTo,
  type FileBookmark,
  type PageName,
} from '@livedoc/pdf-documents';
import { debugLog } from '@/lib/debug-log';
import { track } from '@/lib/telemetry';
import { pdfAddressOf } from './pdf-link-editing';
import { PDF_LOCAL_ORIGIN, type PdfUndo } from './pdf-undo';

/** Where the view is: the page in view, its title for a new bookmark, and where on it a bookmark would lead. */
export type PdfBookmarkSpot = {
  readonly page: PageName;
  /** "Page 3", by the page's label or number. */
  readonly pageTitle: string;
  readonly top: number | null;
  readonly zoom: number | null;
};

export type PdfBookmarkEditing = {
  /** Adds a bookmark last under `parent`, or at the top level; answers its id, null where none was added. */
  readonly add: (parent: BookmarkId | null) => Promise<BookmarkId | null>;
  /** Renames a bookmark; an empty title, or one of spaces, keeps the one it had. */
  readonly rename: (id: BookmarkId, typed: string) => void;
  /** Leads a bookmark to the view; answers the page it now leads to, by its title, null where it was not set. */
  readonly setDestination: (id: BookmarkId) => Promise<string | null>;
  /** Leads a bookmark to the address typed, read as a link's; answers the address set, or why it was refused. */
  readonly setAddress: (
    id: BookmarkId,
    typed: string,
  ) => { readonly address: string } | { readonly problem: string };
  /** Deletes a bookmark, and every bookmark under it. */
  readonly remove: (id: BookmarkId) => void;
  /** Sets a bookmark's look, writing only what differs from the look it has; answers whether it changed. */
  readonly setLook: (id: BookmarkId, look: BookmarkLook) => boolean;
  /** Moves a bookmark, and those under it, to `place`; answers whether it moved. */
  readonly move: (id: BookmarkId, place: BookmarkPlace) => boolean;
};

/** A new bookmark's title: the selection's first line, cut to fit; else the page's. */
export function pdfBookmarkTitle(selected: string, pageTitle: string): string {
  const line =
    selected
      .split(/\r?\n/)
      .find((text) => text.trim() !== '')
      ?.trim() ?? '';
  return line ? line.slice(0, PDF_NAME_MAX_CHARS) : pageTitle;
}

export function usePdfBookmarkEditing({
  doc,
  undo,
  home,
  file,
  offered,
  spotInView,
  selectedText,
}: {
  doc: Y.Doc | null;
  undo: Pick<PdfUndo, 'step'> | null;
  // The page a change is made at where its bookmark leads to none: the first.
  home: PageName | null;
  // The outline as the engine reads it, each of the stored file's bookmarks with its id.
  file: readonly FileBookmark[];
  offered: boolean;
  spotInView: () => Promise<PdfBookmarkSpot | null>;
  // The text selected on the page now; empty where none is.
  selectedText: () => string;
}): PdfBookmarkEditing | null {
  return useMemo(() => {
    if (!offered || !doc) return null;
    const write = (page: PageName | null, changes: PdfChange[], op: string): boolean => {
      const apply = () => {
        const result = PdfChangeset.apply(doc, changes, PDF_LOCAL_ORIGIN);
        return result.ok ? null : result.refusal;
      };
      const refusal = undo && page ? undo.step({ page }, apply) : apply();
      debugLog(
        refusal
          ? `[pdf] bookmark-refused op=${op} reason=${refusal}`
          : `[pdf] bookmark-changed op=${op}`,
      );
      return refusal === null;
    };
    const held = (id: BookmarkId): boolean =>
      doc.getMap<unknown>('document').has(Bookmarks.keyOf(id));
    // A step's place is a page: the bookmark's own where it leads to one, else the first.
    const pageOf = (id: BookmarkId): PageName | null => {
      const shown = Bookmarks.shown(file, PdfLiveChanges.bookmarks(doc)).find(
        (bookmark) => bookmark.id === id,
      );
      return shown?.target?.kind === 'place' ? shown.target.page : home;
    };
    const toOf = (spot: PdfBookmarkSpot): BookmarkTo => ({
      page: spot.page,
      top: spot.top,
      zoom: spot.zoom,
    });
    return {
      add: async (parent) => {
        const spot = await spotInView();
        if (!spot) return null;
        const id = Bookmarks.fresh();
        const entry = {
          title: pdfBookmarkTitle(selectedText(), spot.pageTitle),
          parent,
          rank: Bookmarks.lastRank(file, PdfLiveChanges.bookmarks(doc), parent),
          to: toOf(spot),
        };
        if (!write(spot.page, [PdfChange.bookmark(id, false, entry)], 'added')) return null;
        track('Pdf', 'Added', 'Bookmark');
        return id;
      },
      rename: (id, typed) => {
        const title = typed.trim();
        if (!Bookmarks.isTitle(title)) return;
        const now = Bookmarks.shown(file, PdfLiveChanges.bookmarks(doc)).find(
          (bookmark) => bookmark.id === id,
        );
        if (!now || now.title === title) return;
        if (write(pageOf(id), [PdfChange.bookmark(id, held(id), { title })], 'renamed'))
          track('Pdf', 'Changed', 'Bookmark.Renamed');
      },
      setDestination: async (id) => {
        const spot = await spotInView();
        if (!spot) return null;
        if (!write(spot.page, [PdfChange.bookmark(id, held(id), { to: toOf(spot) })], 'retargeted'))
          return null;
        track('Pdf', 'Changed', 'Bookmark.Retargeted');
        return spot.pageTitle;
      },
      setAddress: (id, typed) => {
        const read = pdfAddressOf(typed);
        if (!('address' in read)) return { problem: read.problem };
        const to = { address: read.address };
        if (write(pageOf(id), [PdfChange.bookmark(id, held(id), { to })], 'retargeted'))
          track('Pdf', 'Changed', 'Bookmark.Retargeted');
        return to;
      },
      remove: (id) => {
        if (write(pageOf(id), [PdfChange.bookmark(id, held(id), { deleted: true })], 'deleted'))
          track('Pdf', 'Removed', 'Bookmark');
      },
      setLook: (id, look) => {
        const now = Bookmarks.shown(file, PdfLiveChanges.bookmarks(doc)).find(
          (bookmark) => bookmark.id === id,
        );
        if (!now) return false;
        const change = {
          ...(look.bold !== now.look.bold ? { bold: look.bold } : {}),
          ...(look.italic !== now.look.italic ? { italic: look.italic } : {}),
          ...(look.colour !== now.look.colour ? { colour: look.colour } : {}),
        };
        if (Object.keys(change).length === 0) return false;
        if (!write(pageOf(id), [PdfChange.bookmark(id, held(id), change)], 'look')) return false;
        track('Pdf', 'Changed', 'Bookmark.Look');
        return true;
      },
      move: (id, place) => {
        const entries = PdfLiveChanges.bookmarks(doc);
        const outline = Bookmarks.shown(file, entries);
        const at = outline.findIndex((bookmark) => bookmark.id === id);
        const moves = at < 0 ? [] : BookmarkMoves.moveTo(outline, at, place);
        if (moves.length === 0) return false;
        const changes = moves.map(({ id: moved, entry }) =>
          PdfChange.bookmark(moved, held(moved), entry),
        );
        if (!write(pageOf(id), changes, 'moved')) return false;
        track('Pdf', 'Changed', 'Bookmark.Moved');
        return true;
      },
    };
  }, [offered, doc, undo, home, file, spotInView, selectedText]);
}
