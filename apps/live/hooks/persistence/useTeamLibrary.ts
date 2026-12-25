'use client';

import { truncateName } from '@livedoc/document';
import { useCallback, useEffect, useMemo, useState } from 'react';
import type { DocumentSummary, Folder } from '@livedoc/api-schema';
import {
  apiDeleteDocument,
  apiGetTeamLibrary,
  apiSaveDocumentMeta,
  apiSetDocumentFolder,
} from '@/lib/api-client';
import { duplicateDocument as duplicateDocumentApi } from '@/lib/duplicate-document';
import { accepted } from '@/lib/accepted';
import { track } from '@/lib/telemetry';
import { useLatest } from '@/hooks/ui/useLatest';
import { useToast } from '@/hooks/ui/useToast';
import { logMoveFailure } from '@/lib/move-failure';
import { DOCUMENT_FAILURE } from '@/lib/write-failure-copy';
import { useTeamFolderWrites } from './useTeamFolderWrites';
import { documentMovedBackMessage, type MoveDestination } from '@/lib/document-toast-copy';
import { offerMoveUndo } from '@/lib/document-move-undo';
import { indexFolders, folderBreadcrumb, groupDocumentsByFolder } from '@/lib/folder-tree';

// One team's shared library (docs/specs/013-workspace/team-shared-documents.md): the folder tree + documents the
// "Shared documents" section on the team page renders, plus the
// mutations every joined member may perform. Mirrors useFolders +
// useExplorerState's derived shapes, scoped to a single team. All
// mutations refetch — the library is shared, so optimistic local
// state would drift the moment a teammate touches it anyway.

export function useTeamLibrary(
  ownerId: string | null,
  teamId: string,
  // Called after each change this library makes, once it has refetched: the Explorer's own lists follow.
  opts: { onChange?: () => void } = {},
) {
  const onChange = useLatest(opts.onChange);
  const toast = useToast();
  // A write that fails says so (docs/specs/013-workspace/folders.md "A write that fails says so"): the toast, and a
  // log line naming what failed. The refetch after it puts the library back as the server holds it.
  const fail = useCallback(
    (what: string, message: string, err: unknown) => {
      console.warn(`[team-library] ${what} failed`, { message: (err as Error).message });
      toast.error(message);
    },
    [toast],
  );
  const [folders, setFolders] = useState<Folder[]>([]);
  const [liveDocs, setDocuments] = useState<DocumentSummary[]>([]);
  const [loading, setLoading] = useState(true);

  // Sets state only from the response callbacks, so the load effect below
  // only starts the request.
  const refresh = useCallback(async () => {
    if (!ownerId) return;
    await apiGetTeamLibrary(ownerId, teamId)
      .then(
        (lib) => {
          setFolders(lib.folders);
          setDocuments(lib.documents);
        },
        () => {
          // Transient failure: keep whatever is on screen, next refresh
          // reconciles (same posture as useFolders).
        },
      )
      .finally(() => setLoading(false));
  }, [ownerId, teamId]);

  // Another team (or owner) starts from an empty, loading library, cleared
  // during render so the previous team's tree never shows under this one.
  const libraryKey = `${ownerId}\0${teamId}`;
  const [loadedKey, setLoadedKey] = useState(libraryKey);
  if (libraryKey !== loadedKey) {
    setLoadedKey(libraryKey);
    setFolders([]);
    setDocuments([]);
    setLoading(true);
  }

  useEffect(() => {
    void refresh();
  }, [refresh]);

  const { folderById, childrenByParent, rootFolders } = useMemo(() => {
    return indexFolders(folders);
  }, [folders]);

  const documentsByFolder = useMemo(() => groupDocumentsByFolder(liveDocs), [liveDocs]);

  // Breadcrumb chain root → folderId, tolerant of dangling parents
  // mid-refresh (same shape as the personal explorer's).
  const breadcrumb = useCallback(
    (folderId: string | null): Folder[] => {
      return folderBreadcrumb(folderById, folderId);
    },
    [folderById],
  );

  const {
    create,
    rename: renameFolder,
    move: moveFolder,
    remove: deleteFolder,
  } = useTeamFolderWrites(ownerId, {
    nameOf: (id) => folders.find((f) => f.id === id)?.name,
    onWritten: async () => {
      await refresh();
      onChange.current?.();
    },
  });
  // `name` defaults to the rename-me stub the tree flow uses; the move
  // picker's New Folder tile passes a real name up front.
  const createFolder = useCallback(
    (parentId: string | null, name?: string) => create(teamId, parentId, name),
    [create, teamId],
  );

  // Re-folder a document WITHIN the team (folderId null = the team's
  // root). Once it landed, the toast names the document and where it went, with an Undo that moves it back
  // (docs/specs/004-interface-design/toasts.md "Naming what it acted on"); the Undo says "moved back" without another.
  const moveDocument = useCallback(
    async (documentId: string, folderId: string | null) => {
      if (!ownerId) return;
      const move = async (to: string | null, from: string | null, undo: boolean) => {
        const name = liveDocs.find((d) => d.id === documentId)?.name;
        const dest: MoveDestination = to
          ? { folder: folders.find((f) => f.id === to)?.name ?? '' }
          : { team: '' };
        try {
          await apiSetDocumentFolder(ownerId, documentId, to, teamId);
          if (undo) {
            toast.success(documentMovedBackMessage(name, dest));
            track('Team', 'Moved', 'Undo');
          } else {
            offerMoveUndo(toast, {
              id: documentId,
              name,
              dest,
              moveBack: () => void move(from, to, true),
            });
            track('Team', 'Moved', 'Document');
          }
        } catch (err) {
          logMoveFailure('team-document', ` document=${documentId}`, err);
          toast.error(DOCUMENT_FAILURE.move(name));
        }
        await refresh();
        onChange.current?.();
      };
      const from = liveDocs.find((d) => d.id === documentId)?.folderId ?? null;
      await move(folderId, from, false);
    },
    [ownerId, teamId, liveDocs, folders, refresh, onChange, toast],
  );

  // Delete a team document, to the team's Trash. Any joined member may delete it
  // (docs/specs/013-workspace/team-shared-documents.md), gated server-side by the team-member delete check.
  // Whether the delete landed, so the caller offers its Undo only then.
  const deleteDocument = useCallback(
    async (documentId: string): Promise<boolean> => {
      if (!ownerId) return false;
      const ok = await accepted(apiDeleteDocument(ownerId, documentId));
      if (ok) track('Document', 'Deleted');
      await refresh();
      onChange.current?.();
      return ok;
    },
    [ownerId, refresh, onChange],
  );

  // Rename a team document in place. Any joined member may edit it
  // (docs/specs/013-workspace/team-shared-documents.md), gated server-side by canEditDocument.
  const renameDocument = useCallback(
    async (documentId: string, name: string) => {
      if (!ownerId) return;
      // docs/specs/006-document/name-length.md.
      const trimmed = truncateName(name);
      if (!trimmed) return;
      try {
        await apiSaveDocumentMeta(ownerId, { id: documentId, name: trimmed });
        track('Document', 'Renamed');
      } catch (err) {
        fail(
          'rename-document',
          DOCUMENT_FAILURE.rename(liveDocs.find((d) => d.id === documentId)?.name),
          err,
        );
      }
      await refresh();
      onChange.current?.();
    },
    [ownerId, liveDocs, refresh, onChange, fail],
  );

  // Duplicate a team document, keeping the copy IN the team alongside
  // the original (same folder), filed by the create itself
  // (docs/specs/013-workspace/team-shared-documents.md).
  const duplicateDocument = useCallback(
    async (documentId: string) => {
      if (!ownerId) return;
      const source = liveDocs.find((d) => d.id === documentId);
      const sourceFolderId = source?.folderId ?? null;
      const newId = await duplicateDocumentApi(ownerId, documentId, {
        teamId,
        folderId: sourceFolderId,
      });
      if (!newId) {
        console.warn('[team-library] duplicate-document failed', { document: documentId });
        toast.error(DOCUMENT_FAILURE.duplicate(source?.name));
        return;
      }
      track('Document', 'Duplicated');
      await refresh();
      onChange.current?.();
    },
    [ownerId, teamId, liveDocs, refresh, onChange, toast],
  );

  return {
    folders,
    documents: liveDocs,
    loading,
    refresh,
    folderById,
    childrenByParent,
    rootFolders,
    documentsByFolder,
    breadcrumb,
    createFolder,
    renameFolder,
    moveFolder,
    deleteFolder,
    moveDocument,
    deleteDocument,
    renameDocument,
    duplicateDocument,
  };
}
