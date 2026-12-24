'use client';

import { useState, useCallback, useEffect, useMemo } from 'react';
import type { HelpArticleKey } from '@/lib/help-articles';
import { isOfflineIdSync } from '@/lib/offline/offline-store';
import { useExplorer } from './ExplorerContext';
import { fetchPaneCode } from './explorer-pane-code';
import { useFileDrop, usePaneFilePlace } from './file-drop/FileDropContext';
import { paneHeaderActions } from './pane-header-actions';
import { rowLocation } from './row-location';
import { useTagsPage } from './tags/useTagsPage';
import type { NewDocumentRequest } from './new-document/start-new-document';
import { useDocumentEntryFor } from './useDocumentEntryFor';
import { useExplorerImport } from './useExplorerImport';
import { useExplorerViewMode } from './useExplorerViewMode';
import { usePaneSelection } from './usePaneSelection';
import { useTimelineFeed } from './useTimelineFeed';
import type { PaneDocument } from './views';

// The browse sections that render a folders + documents grid the List/Card
// toggle (docs/specs/006-document/document-snapshots.md) can swap. Other sections (gallery, themes,
// profile, team, invites, shared) have their own fixed layout.
const BROWSE_KINDS = new Set([
  'recent',
  'all',
  'folder',
  'search',
  'favourites',
  'offline',
  'tags',
]);

// Each Explorer section deep-links its matching help-centre article from a
// Help button in the pane header (docs/specs/018-help/contextual-help-links.md); the button's hover card copy comes
// from HELP_LINK_COPY. Sections without a guide (team, invites) simply omit
// it.
const SECTION_HELP: Partial<Record<string, HelpArticleKey>> = {
  // The Home article covers Home and the Timeline (docs/specs/013-workspace/explorer-home.md).
  home: 'timeline',
  timeline: 'timeline',
  inbox: 'inbox',
  recent: 'recentDocuments',
  shared: 'sharedWithYou',
  gallery: 'imageGallery',
  themes: 'customThemes',
  trash: 'trash',
  offline: 'offlineMode',
  folder: 'folders',
  all: 'folders',
  search: 'explorerFilters',
  tags: 'tags',
};

// What the active /explorer/<section> shows and may do, whichever design draws it
// (docs/specs/013-workspace/explorer-designs.md): the view's own data, its header's offers, the selection, and the
// props every list of documents takes. The section itself is derived from the URL in useExplorerState.
export function usePaneModel({
  documents: drawn,
  place: drawnPlace,
}: {
  /** The documents the design lists, in its own order; the view's own by default. */
  documents?: readonly PaneDocument[];
  /** Where a new document goes, when the design knows better than the view (a team's folder). */
  place?: NewDocumentRequest['place'];
} = {}) {
  const {
    prefs,
    documents: liveDocs,
    teamDocuments,
    folderById,
    favouriteIds,
    toggleFavourite,
    toggleRecentExclusion,
    selected,
    go,
    ownerId,
    refreshPersonal,
    paneContent,
    lensResult,
    childrenByParent,
    documentsByFolder,
    commitRenameFolder,
    renamingFolderId,
    setRenamingFolderId,
    renamingDocumentId,
    setRenamingDocumentId,
    renameDocument,
    deleteDocument,
    duplicateDocument,
    openMovePickerForDocument,
    folderActions,
    dismissShared,
  } = useExplorer();
  // A team you're not a member of 404s in TeamPane (it doesn't leak the
  // name). When that happens, drop the title/breadcrumb above it — there
  // is no team to name. Kept with the node it was found missing in, so a
  // real team's title is never suppressed by a stale 404 from the last one.
  const [notFoundIn, setNotFoundIn] = useState<typeof selected | null>(null);
  const teamNotFound = notFoundIn === selected;
  // Where each row lives (docs/specs/013-workspace/recent-folder-chip.md), on the views that list more than one place
  // (row-location.ts).
  const folderChipFor = useCallback(
    (d: PaneDocument): { label: string; onOpen: () => void } | null => {
      const where = rowLocation(d, {
        selected,
        lensActive: lensResult.active,
        folderById,
      });
      return where ? { label: where.label, onOpen: () => go(where.opens) } : null;
    },
    [selected, folderById, go, lensResult.active],
  );

  // The Tags page (docs/specs/013-workspace/tags.md): a tag's name as the title, New Tag, and the documents its tags
  // can sit on (the reader's own and their teams'), newest first.
  const tagsPage = useTagsPage(selected, go);
  const taggable = useMemo(
    () =>
      selected.kind === 'tags'
        ? [...liveDocs, ...teamDocuments].sort((a, b) => b.savedAt - a.savedAt)
        : [],
    [selected.kind, liveDocs, teamDocuments],
  );

  const hideTeamTitle = selected.kind === 'team' && teamNotFound;
  const sectionHelp = SECTION_HELP[selected.kind];
  const [viewMode, setViewMode] = useExplorerViewMode();
  // The toggle only appears on the browse sections (the ones the
  // List/Card swap below applies to).
  const isBrowse = BROWSE_KINDS.has(selected.kind);
  // The section's pane is asked for as the section is chosen, alongside the reads that let it draw
  // (explorer-pane-code.ts), rather than after them.
  const sectionKind = selected.kind;
  useEffect(() => fetchPaneCode(sectionKind), [sectionKind]);
  // The Timeline's data + control state lives here rather than inside
  // its pane, because its controls render in the header row below while
  // its feed renders in the body. Gated like the other section hooks so
  // visiting Recent doesn't fetch a feed nobody is looking at.
  const timeline = useTimelineFeed(ownerId, selected.kind === 'timeline');
  // Which document's history dialog is open, if any (docs/specs/013-workspace/timeline.md §3.4).
  const [historyFor, setHistoryFor] = useState<{ id: string; name: string } | null>(null);
  // Home's Jump Back In cards carry each document's Explorer menu (docs/specs/013-workspace/explorer-home.md).
  const showHistory = useCallback((id: string, name: string) => setHistoryFor({ id, name }), []);
  const homeDocumentMenus = useDocumentEntryFor({ onShowHistory: showHistory });
  // Which of New document, New folder and Import from this section offers (pane-header-actions.ts).
  const offers = paneHeaderActions(selected.kind);
  // Where a new document goes: the folder shown, else no choice (docs/specs/013-workspace/new-document-menu.md
  // "Where it goes"). Memoised so the menu's handlers keep their identity across renders.
  const folderId = selected.kind === 'folder' ? selected.id : null;
  const newDocumentPlace = useMemo(
    () => drawnPlace ?? (offers.newDocument ? (folderId ? { folderId } : {}) : undefined),
    [drawnPlace, offers.newDocument, folderId],
  );
  // Imports sit beside New document: imported boards land where new documents do.
  const imports = useExplorerImport({
    ownerId,
    folderId: selected.kind === 'folder' ? selected.id : null,
    onDocumentsCreated: () => {
      if (ownerId) void refreshPersonal(ownerId);
    },
  });

  // Files dropped on the pane land where a new document goes here (docs/specs/013-workspace/explorer-file-drop.md
  // "Where it lands"); a view that takes no document takes no files. My Documents' root names where they will be kept.
  const rootDropLabel = useFileDrop()?.rootLabel ?? 'My Documents';
  const dropLabel = newDocumentPlace
    ? folderId
      ? (folderById.get(folderId)?.name ?? 'this folder')
      : rootDropLabel
    : null;
  usePaneFilePlace(dropLabel, folderId ?? undefined);

  // The selection of the place in view (docs/specs/013-workspace/explorer-selection.md).
  const placeKey = folderId ? `folder:${folderId}` : selected.kind;
  const { selection, selectionFor, clearSelection, sharedInSelection } = usePaneSelection(
    placeKey,
    drawn ?? paneContent.documents,
    // Arrivals kept in This Browser are listed there: the Explorer follows them (explorer-file-drop.md).
    () => go({ kind: 'offline' }),
  );

  // List, Card and Details take the SAME props (docs/specs/006-document/document-snapshots.md,
  // docs/specs/013-workspace/explorer-details-view.md), so they are built once. The
  // Tags page draws each tag's documents with them too.
  const documentViewProps = {
    ownerId,
    isSelected: selection.isSelected,
    selectionFor,
    // The list's place for Back is kept per view (explorer-structure.md "Back").
    listKey: `${selected.kind}:${'id' in selected ? (selected.id ?? '') : ''}`,
    onOpenFolder: (id: string) => go({ kind: 'folder', id }),
    onCommitRenameFolder: commitRenameFolder,
    onCancelRenameFolder: () => setRenamingFolderId(null),
    renamingFolderId,
    renamingDocumentId,
    onCommitRenameDocument: renameDocument,
    onCancelRenameDocument: () => setRenamingDocumentId(null),
    folderActions,
    onStartRenameDocument: (id: string) => setRenamingDocumentId(id),
    onDuplicateDocument: (id: string) => void duplicateDocument(id),
    onDeleteDocument: (id: string) => void deleteDocument(id),
    onMoveDocument: openMovePickerForDocument,
    onDismissShared: (id: string) => void dismissShared(id),
    recentExcludedIds: prefs.recentExcludedIds ?? [],
    onToggleRecentExclusion: toggleRecentExclusion,
    onShowHistory: (id: string) => {
      const row =
        (drawn ?? paneContent.documents).find((d) => d.id === id) ??
        taggable.find((d) => d.id === id);
      // Offline documents never reach the worker, so they have
      // no server history to show (docs/specs/006-document/offline-mode.md).
      if (row && !isOfflineIdSync(id)) setHistoryFor({ id, name: row.name });
    },
    favouriteIds,
    onToggleFavourite: toggleFavourite,
    folderChipFor,
    childrenCount: (id: string) => childrenByParent.get(id)?.length ?? 0,
    documentsCount: (id: string) => documentsByFolder.get(id)?.length ?? 0,
  };

  return {
    timeline,
    tagsPage,
    taggable,
    imports,
    offers,
    newDocumentPlace,
    sectionHelp,
    teamNotFound: hideTeamTitle,
    setTeamFound: (found: boolean) => setNotFoundIn(found ? null : selected),
    viewMode: isBrowse ? viewMode : undefined,
    listMode: viewMode,
    setViewMode,
    selection,
    clearSelection,
    sharedInSelection,
    documentViewProps,
    homeDocumentMenus,
    historyFor,
    showHistory,
    closeHistory: () => setHistoryFor(null),
  };
}

export type PaneModel = ReturnType<typeof usePaneModel>;
