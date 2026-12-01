// List-level document + folder operations shared by every surface that
// renders a document library: the editor's Explorer (composed
// into the editor via useDocumentActions), the /explorer page, and
// /new. Each surface owns its own list STATE (the editor refreshes it
// after autosave, the pages fetch on mount); this hook owns the
// BEHAVIOUR: the optimistic update, the API call, the telemetry, and
// the confirm copy, so the three surfaces can't drift. (They had:
// the pages were missing the Moved / Duplicated telemetry, and /new
// dismissed Shared rows without the confirm.)

import { explorerReturn, logExplorerReturn } from '@/lib/explorer-return';
import { truncateName } from '@livedoc/document';
import { useState, type Dispatch, type SetStateAction } from 'react';
import {
  apiDeleteDocument,
  apiDismissSharedWith,
  apiSaveDocumentMeta,
  apiSetDocumentFolder,
  type DocumentListItem,
  type SharedWithItem,
} from '@/lib/api-client';
import { markDocumentDeleted, unmarkDocumentDeleted } from '@/lib/document-tombstones';
import {
  handOffDeleteUndo,
  offerDeletesUndo,
  offerDeleteUndo,
  type DeletedTrash,
} from '@/lib/document-delete-undo';
import { debugLog } from '@/lib/debug-log';
import { logMoveFailure } from '@/lib/move-failure';
import { DOCUMENT_FAILURE, FOLDER_FAILURE } from '@/lib/write-failure-copy';
import {
  documentDuplicatedMessage,
  documentMovedBackMessage,
  type MoveDestination,
} from '@/lib/document-toast-copy';
import { offerMoveUndo } from '@/lib/document-move-undo';
import type { MoveBatch } from '@/lib/document-move-batch';
import { OFFLINE_OWNER_ID } from '@/lib/offline/offline-store';
import { folderDeleteConfirmation } from '@/lib/folder-delete-confirmation';
import { folderDefaultKeys } from '@/lib/placement-defaults/default-destination';
import { placementDefaultsSnapshot } from '@/lib/placement-defaults/placement-defaults-store';
import { track } from '@/lib/telemetry';
import type { useConfirm } from '@/hooks/ui/useConfirm';
import type { useToast } from '@/hooks/ui/useToast';
import { assignAppLocation } from '@/lib/app-location';
import { createOptimisticField } from '@/lib/optimistic-layers';

// A personal folder as a delete needs it: its name and where it sits.
export type FolderNode = { id: string; name: string; parentId: string | null };

type DocumentListActionsDeps = {
  // The resolved owner id. Null / placeholder while identity is still
  // resolving; every op no-ops until a real id lands (matches what
  // each surface previously guarded by hand).
  ownerId: string | null;
  documentList: DocumentListItem[];
  setDocumentList: Dispatch<SetStateAction<DocumentListItem[]>>;
  confirm: ReturnType<typeof useConfirm>;
  // Confirmation / error toasts for the consequential list actions
  // (delete, move-to-folder, duplicate) whose result is otherwise
  // silent or off-screen. Single-sourced here so all three surfaces
  // (editor panel, /explorer, /new) get the same feedback. Success
  // toasts respect the user's "Show notifications" preference;
  // errors always surface (see useToast).
  toast: ReturnType<typeof useToast>;
  // useFolders' delete. deleteFolder below chains the document-side
  // cascade in front of it so rows visibly move up to the deleted folder's
  // parent instead of waiting for the next list refresh. Only DIRECT
  // children move, mirroring the server (docs/specs/013-workspace/folders.md
  // "Deleting a folder": subfolders keep their own contents).
  deleteFolderFromHook: (id: string) => Promise<boolean>;
  // The personal folders, so the confirmation names the parent. Absent = [].
  folders?: readonly FolderNode[];
  // The document currently open in the editor, if the surface has
  // one. deleteDocument redirects to /live/explorer when deleting it
  // (the editor would otherwise stare at a row that no longer
  // exists) and openDocument no-ops on it. The standalone pages have
  // no current document and omit it.
  currentDocument?: { id: string; name: string } | null;
  // What to do once a duplicate exists: the editor opens the copy,
  // the standalone pages stay put and refresh their list.
  afterDuplicate: (newId: string) => void | Promise<void>;
  // Shared-with-you list state, for dismissSharedDocument. Optional:
  // surfaces without a Shared section omit both.
  sharedDocuments?: SharedWithItem[];
  setSharedDocuments?: Dispatch<SetStateAction<SharedWithItem[]>>;
};

export function useDocumentListActions(deps: DocumentListActionsDeps) {
  const {
    ownerId,
    documentList,
    setDocumentList,
    confirm,
    toast,
    deleteFolderFromHook,
    folders = [],
    currentDocument = null,
    afterDuplicate,
    sharedDocuments = [],
    setSharedDocuments,
  } = deps;
  // Renames and moves still waiting on the api, as layers per document, so a refusal takes back only its own
  // change (docs/specs/013-workspace/folders.md "Refused changes").
  const [names] = useState(() => createOptimisticField<string>());
  const [placements] = useState(() => createOptimisticField<string | null>());

  // Open a document from a list row. The current document (editor only)
  // is already autosaved, so a hard navigation loses nothing; path
  // scheme per docs/specs/007-editor/new-document-route.md. Shared-list rows pass a share code so the
  // non-owner can actually load the target; without it the editor's
  // hydration goes through the owner-only `/api/documents/:id` path
  // and 404s.
  const openDocument = (id: string, shareCode?: string) => {
    if (typeof window === 'undefined') return;
    if (id === currentDocument?.id) return;
    const url = shareCode
      ? `${window.location.origin}/document/${id}?s=${encodeURIComponent(shareCode)}`
      : `${window.location.origin}/document/${id}`;
    assignAppLocation(url);
  };

  // Rename a document from its list row. Optimistic; empty input is a
  // cancel, and the telemetry only fires when the name actually
  // changed.
  const renameDocument = (id: string, name: string) => {
    if (!ownerId) return;
    // docs/specs/006-document/name-length.md: one cap for every rename route.
    const trimmed = truncateName(name);
    if (!trimmed) return;
    const prev = documentList.find((d) => d.id === id);
    const prevName = prev?.name?.trim() ?? '';
    const write = names.begin(id, prev?.name ?? '', trimmed);
    setDocumentList((p) => p.map((d) => (d.id === id ? { ...d, name: trimmed } : d)));
    void apiSaveDocumentMeta(ownerId, { id, name: trimmed })
      // Only once the server accepted it. Emitting beside the request counted
      // renames the very next line rolls back and toasts as failures.
      .then(() => {
        names.accept(id, write);
        if (trimmed !== prevName) track('Document', 'Renamed');
      })
      .catch(() => {
        // Take this rename back and surface the failure, matching the other consequential list actions
        // (delete / move / duplicate): a silent swallow left the row showing a name the server rejected. A newer
        // rename still showing stays (its own answer settles it).
        const shown = names.refuse(id, write);
        if (prev && shown !== undefined)
          setDocumentList((p) => p.map((d) => (d.id === id ? { ...d, name: shown } : d)));
        toast.error(DOCUMENT_FAILURE.rename(prevName));
      });
  };

  // Delete a document by id (docs/specs/013-workspace/trash.md "Deleting"): no question first, it only goes to the
  // Trash, and "Document deleted" carries an Undo that restores it. When the target is the currently-open one (editor
  // only), redirect to the Explorer, which offers the Undo on arrival. Deleting any other document removes the row
  // optimistically: a fire-and-forget DELETE followed by an immediate list refetch used to race, repainting the row the
  // API hadn't yet committed. The delete is awaited: a failure puts the row back and says so.
  //
  // `beforeRemove` runs before the row is pulled, so the caller can play a row exit animation (the panel slides it out
  // ~220ms). `onRestored` runs after an Undo, for a row this list does not hold (the panel's team rows).
  const deleteDocument = async (
    id: string,
    beforeRemove?: () => Promise<void> | void,
    opts?: { onRestored?: () => void; name?: string },
  ) => {
    if (typeof window === 'undefined' || !ownerId) return;
    const listed = documentList.find((d) => d.id === id);
    // The name the toast shows: a caller's (a team row this list does not hold), else the row's, else the open one's.
    const name =
      opts?.name ?? listed?.name ?? (id === currentDocument?.id ? currentDocument.name : undefined);
    // Which Trash it goes to: this browser's for an offline document, the team's for one the person's list does not
    // hold (a team document, open or in the panel's team rows), else the person's own.
    const trash: DeletedTrash = !listed
      ? 'Team'
      : listed.ownerId === OFFLINE_OWNER_ID
        ? 'Local'
        : 'Personal';
    // Tombstone first, ALWAYS: the open editor's autosave (debounce + the
    // beforeunload keepalive beacon) must not write this document back. For
    // the open document that's the bug fix; for others it's harmless (their
    // editor isn't mounted) but keeps the rule simple. See document-tombstones.
    markDocumentDeleted(id);
    if (id === currentDocument?.id) {
      // AWAIT the delete before navigating: a fire-and-forget DELETE has no
      // keepalive, so the immediate navigation below would cancel the
      // in-flight request and the document would survive (the "didn't delete
      // first time" report). Awaiting sends it to completion first; the
      // tombstone then stops the beforeunload flush from re-creating it.
      // Telemetry rides the resolved delete, not the click: this used to fire
      // before the request was even sent. Emitting here is still delivered
      // despite the navigation below, because the client flushes its buffer
      // through sendBeacon on pagehide (@livedoc/telemetry-client).
      try {
        await apiDeleteDocument(ownerId, id);
      } catch (err) {
        // Refused: the document stays open and may save again, and the person is told (trash.md "Deleting").
        console.warn('[editor] delete-failed, document kept', err);
        unmarkDocumentDeleted(id);
        toast.error(DOCUMENT_FAILURE.delete(name));
        return;
      }
      track('Document', 'Deleted');
      handOffDeleteUndo(id, trash, name);
      // Straight to the Explorer place it was opened from (explorer-structure.md "Back"), where the Undo is offered;
      // never `/explorer`, an index that redirects, one more page for something to flash on.
      const back = explorerReturn(
        listed
          ? { folderId: listed.folderId, teamId: null, local: listed.ownerId === OFFLINE_OWNER_ID }
          : null,
      );
      logExplorerReturn(back);
      assignAppLocation(`${window.location.origin}${back.path}`);
      return;
    }
    await beforeRemove?.();
    const at = documentList.findIndex((d) => d.id === id);
    const row = documentList[at];
    setDocumentList((prev) => prev.filter((d) => d.id !== id));
    try {
      await apiDeleteDocument(ownerId, id);
    } catch (err) {
      // The document is still there: put its row back where it was, lift the
      // tombstone so its editor may save again, and say so rather than
      // claiming a delete that never happened.
      console.warn('[explorer] delete-failed, row restored', err);
      unmarkDocumentDeleted(id);
      if (row) {
        setDocumentList((prev) =>
          prev.some((d) => d.id === id) ? prev : [...prev.slice(0, at), row, ...prev.slice(at)],
        );
      }
      toast.error(DOCUMENT_FAILURE.delete(name));
      return;
    }
    track('Document', 'Deleted');
    // The row is gone but on a long / scrolled list its disappearance can be easy to miss: say so, and offer it back.
    offerDeleteUndo(toast, {
      ownerId,
      id,
      name,
      trash,
      // Restored exactly as it was (trash.md "Restoring"), so the row it had goes back where it was.
      onRestored: () => {
        if (row) {
          setDocumentList((prev) =>
            prev.some((d) => d.id === id) ? prev : [...prev.slice(0, at), row, ...prev.slice(at)],
          );
        }
        opts?.onRestored?.();
      },
    });
  };

  // Delete a selection (docs/specs/013-workspace/explorer-selection.md "Acting on the selection"): no question, as for
  // one; every row leaves at once, one toast says how many went with one Undo for all, and a refused one comes back.
  const deleteDocuments = async (ids: readonly string[]) => {
    if (!ownerId || ids.length === 0) return;
    const before = documentList;
    const trashOf = (id: string): DeletedTrash => {
      const listed = before.find((d) => d.id === id);
      return !listed ? 'Team' : listed.ownerId === OFFLINE_OWNER_ID ? 'Local' : 'Personal';
    };
    // Rows go back where they were: the earlier list's order, among the rows still there.
    const putBack = (back: ReadonlySet<string>) =>
      setDocumentList((prev) => {
        const kept = new Set(prev.map((d) => d.id));
        return before.filter((d) => kept.has(d.id) || back.has(d.id));
      });
    ids.forEach(markDocumentDeleted);
    setDocumentList((prev) => prev.filter((d) => !ids.includes(d.id)));
    const results = await Promise.allSettled(ids.map((id) => apiDeleteDocument(ownerId, id)));
    const gone = ids.filter((_, n) => results[n]!.status === 'fulfilled');
    const refused = ids.filter((_, n) => results[n]!.status === 'rejected');
    debugLog(`[explorer-selection] action=trash count=${ids.length} refused=${refused.length}`);
    if (refused.length > 0) {
      refused.forEach(unmarkDocumentDeleted);
      putBack(new Set(refused));
      toast.error(
        `${refused.length} ${refused.length === 1 ? 'document' : 'documents'} couldn't be moved to Trash. Try again.`,
      );
    }
    if (gone.length === 0) return;
    gone.forEach(() => track('Document', 'Deleted'));
    offerDeletesUndo(toast, {
      ownerId,
      items: gone.map((id) => ({ id, trash: trashOf(id) })),
      onRestored: (back) => {
        back.forEach(unmarkDocumentDeleted);
        putBack(new Set(back));
      },
    });
  };

  // Delete a folder (docs/specs/013-workspace/folders.md "Deleting a folder"): confirm (naming
  // where the contents go, and warning when it is one of the reader's default folders), move its
  // direct documents up to its parent locally, then let useFolders handle the folder rows + the
  // API call. `name` personalises the confirm
  // title when the caller has it. Returns whether the delete went
  // through, so callers with selection state (the /explorer sidebar)
  // can bounce focus only on an actual delete.
  const deleteFolder = async (id: string, name?: string): Promise<boolean> => {
    const folder = folders.find((f) => f.id === id);
    const parentId = folder?.parentId ?? null;
    const ok = await confirm(
      folderDeleteConfirmation({
        name: name ?? folder?.name ?? '',
        parentName: folders.find((f) => f.id === parentId)?.name ?? null,
        scope: 'personal',
        defaultKeys: folderDefaultKeys(id, placementDefaultsSnapshot().defaults),
      }),
    );
    if (!ok) return false;
    const movedUp = new Set(documentList.filter((d) => d.folderId === id).map((d) => d.id));
    setDocumentList((prev) =>
      prev.map((d) => (d.folderId === id ? { ...d, folderId: parentId } : d)),
    );
    if (await deleteFolderFromHook(id)) return true;
    // Refused: useFolders put the folder back; its documents go back into it too.
    setDocumentList((prev) =>
      prev.map((d) => (movedUp.has(d.id) && d.folderId === parentId ? { ...d, folderId: id } : d)),
    );
    toast.error(FOLDER_FAILURE.delete(name ?? folder?.name));
    return false;
  };

  // Move a document to a folder (null: My Documents). Once the api took it, the toast names the document and where
  // it went, with an Undo that moves it back (docs/specs/004-interface-design/toasts.md "Naming what it acted on").
  // Undo is a move like any other, said without another Undo. A selection's move hands its `batch`, which says it
  // once for them all (docs/specs/013-workspace/explorer-selection.md "Acting on the selection").
  const moveDocumentToFolder = (id: string, folderId: string | null, batch?: MoveBatch) => {
    const moved = documentList.find((d) => d.id === id);
    move(id, folderId, { name: moved?.name, from: moved?.folderId ?? null, undo: false, batch });
  };

  const move = (
    id: string,
    folderId: string | null,
    at: { name: string | undefined; from: string | null; undo: boolean; batch?: MoveBatch },
  ) => {
    if (!ownerId) return;
    const write = placements.begin(id, at.from, folderId);
    setDocumentList((prev) => prev.map((d) => (d.id === id ? { ...d, folderId } : d)));
    void apiSetDocumentFolder(ownerId, id, folderId)
      .then(() => {
        placements.accept(id, write);
        // The row leaves the current view (it's now under the target folder / the root), so confirm where it went:
        // only once the server actually accepted the move.
        const dest: MoveDestination = folderId
          ? { folder: folders.find((f) => f.id === folderId)?.name ?? '' }
          : 'my-documents';
        if (at.batch) {
          if (at.undo) track('Document', 'Moved', 'Undo');
          else track('Document', 'Moved');
          at.batch.landed(id, dest, (back) =>
            move(id, at.from, { name: at.name, from: folderId, undo: true, batch: back }),
          );
          return;
        }
        if (at.undo) {
          toast.success(documentMovedBackMessage(at.name, dest));
          track('Document', 'Moved', 'Undo');
          return;
        }
        offerMoveUndo(toast, {
          id,
          name: at.name,
          dest,
          moveBack: () => move(id, at.from, { name: at.name, from: folderId, undo: true }),
        });
        track('Document', 'Moved');
      })
      .catch((err: unknown) => {
        logMoveFailure('document', ` document=${id}`, err);
        // Take this move back and tell the user, instead of swallowing the error after already claiming
        // success. A newer move still showing stays.
        const shown = placements.refuse(id, write);
        if (shown !== undefined)
          setDocumentList((prev) => prev.map((d) => (d.id === id ? { ...d, folderId: shown } : d)));
        if (at.batch) at.batch.refused(id);
        else toast.error(DOCUMENT_FAILURE.move(at.name));
      });
  };

  // Duplicate a document into a brand-new one (new tab ids, preserved
  // element ids, tab-link references remapped; see
  // lib/duplicate-document). The surface decides what happens next via
  // afterDuplicate: open the copy (editor) or refresh the list
  // (standalone pages).
  const duplicateDocument = async (id: string) => {
    if (!ownerId) return;
    const name = documentList.find((d) => d.id === id)?.name;
    // The copy's code (with the items it carries) loads only when someone makes one; a load that fails is a failed
    // copy, said as one.
    const newId = await import('@/lib/duplicate-document').then(
      ({ duplicateDocument: duplicate }) => duplicate(ownerId, id),
      (error: unknown) => {
        console.error('[document] duplicate code failed to load', error);
        return null;
      },
    );
    if (newId) {
      track('Document', 'Duplicated');
      // Surfaces that stay put (the pages) get a confirmation; the
      // editor's afterDuplicate navigates to the copy, so its own
      // open is the feedback and this toast is simply preempted.
      toast.success(documentDuplicatedMessage(name));
      await afterDuplicate(newId);
    } else {
      toast.error(DOCUMENT_FAILURE.duplicate(name));
    }
  };

  // Dismiss a single "shared with you" row. Confirmed because the row
  // is only re-creatable by re-opening the share link.
  const dismissSharedDocument = async (documentId: string) => {
    if (!ownerId || !setSharedDocuments) return;
    const target = sharedDocuments.find((d) => d.id === documentId);
    const ok = await confirm({
      title: `Remove "${target?.name || 'this document'}" from Shared With Me?`,
      message:
        "It'll vanish from your Shared with you list. You can still open it again from the share link the owner gave you, and that re-adds it here.",
      confirmLabel: 'Remove',
    });
    if (!ok) return;
    setSharedDocuments((prev) => prev.filter((d) => d.id !== documentId));
    void apiDismissSharedWith(ownerId, documentId).catch(() => {});
  };

  return {
    openDocument,
    renameDocument,
    deleteDocument,
    deleteDocuments,
    deleteFolder,
    moveDocumentToFolder,
    duplicateDocument,
    dismissSharedDocument,
  };
}
