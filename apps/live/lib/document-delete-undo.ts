// A document delete asks nothing first (docs/specs/013-workspace/trash.md "Deleting"): it only moves the document to
// the Trash, so the "“Roadmap” deleted" toast carries an Undo that restores it from there, the same everywhere.
import { DELETE_UNDO_HANDOFF_KEY } from '@/lib/account-keepings';
import { apiRestoreDocument } from '@/lib/api/trash';
import { track } from '@/lib/telemetry';
import { toastName } from '@/lib/toast-name';
import {
  documentCount,
  documentDeletedMessage,
  documentRestoreFailedMessage,
  documentRestoredMessage,
} from '@/lib/document-toast-copy';
import type { useToast } from '@/hooks/ui/useToast';
import type { LiveDoc } from '@livedoc/api-schema';

/** Which Trash a deleted document went to, as the Trash's own telemetry types it. */
export type DeletedTrash = 'Personal' | 'Team' | 'Local';

/**
 * Say a document was deleted, with an Undo that restores it. `onRestored` gets the document back (null for an
 * offline one, which the caller re-lists) so the list can put its row back.
 */
export function offerDeleteUndo(
  toast: ReturnType<typeof useToast>,
  at: {
    ownerId: string;
    id: string;
    name?: string | null;
    trash: DeletedTrash;
    onRestored?: (doc: LiveDoc | null) => void;
  },
): void {
  const key = `document-deleted:${at.id}`;
  toast.action({
    key,
    message: documentDeletedMessage(at.name),
    actions: [
      {
        label: 'Undo',
        ariaLabel: `Undo: restore ${toastName(at.name) ?? 'the document'}`,
        onSelect: () => {
          toast.dismissAction(key);
          void apiRestoreDocument(at.ownerId, at.id).then(
            (doc) => {
              track('Trash', 'Restored', at.trash);
              at.onRestored?.(doc);
              toast.success(documentRestoredMessage(at.name));
            },
            () => toast.error(documentRestoreFailedMessage(at.name)),
          );
        },
      },
    ],
  });
}

/**
 * Say a selection went to the Trash, with one Undo that restores every document in it (explorer-selection.md
 * "Acting on the selection"). `onRestored` gets the ids that came back, so the list can put their rows back.
 */
export function offerDeletesUndo(
  toast: ReturnType<typeof useToast>,
  at: {
    ownerId: string;
    items: readonly { id: string; trash: DeletedTrash }[];
    onRestored?: (ids: string[]) => void;
  },
): void {
  const key = `documents-deleted:${at.items.map((i) => i.id).join(',')}`;
  toast.action({
    key,
    message: `${documentCount(at.items.length)} moved to Trash`,
    actions: [
      {
        label: 'Undo',
        ariaLabel: `Undo: restore ${documentCount(at.items.length)}`,
        onSelect: () => {
          toast.dismissAction(key);
          void Promise.allSettled(at.items.map((i) => apiRestoreDocument(at.ownerId, i.id))).then(
            (results) => {
              const back = at.items.filter((_, n) => results[n]!.status === 'fulfilled');
              back.forEach((i) => track('Trash', 'Restored', i.trash));
              if (back.length > 0) {
                at.onRestored?.(back.map((i) => i.id));
                toast.success(`${documentCount(back.length)} restored`);
              }
              const stayed = at.items.length - back.length;
              if (stayed > 0)
                toast.error(
                  `${documentCount(stayed)} couldn't be restored. ${stayed === 1 ? 'It is' : 'They are'} in the Trash.`,
                );
            },
          );
        },
      },
    ],
  });
}

// The open document's delete leaves the editor for the Explorer, so its Undo is handed over: the Explorer offers it
// on arrival. Held for one page load in sessionStorage, and only for a moment, so a later visit offers nothing.
const HANDOFF_MAX_AGE_MS = 30_000;

type Handoff = { id: string; name?: string; trash: DeletedTrash; at: number };

export function handOffDeleteUndo(
  id: string,
  trash: DeletedTrash,
  name?: string | null,
  now = Date.now(),
): void {
  try {
    const handoff: Handoff = { id, trash, at: now, ...(name ? { name } : {}) };
    window.sessionStorage.setItem(DELETE_UNDO_HANDOFF_KEY, JSON.stringify(handoff));
  } catch {
    // Storage off: the document is still in the Trash.
  }
}

/** The handed-over delete, taken (read once and cleared); null when there is none or it is stale. */
export function takeDeleteUndo(
  now = Date.now(),
): { id: string; name: string | null; trash: DeletedTrash } | null {
  try {
    const raw = window.sessionStorage.getItem(DELETE_UNDO_HANDOFF_KEY);
    if (raw === null) return null;
    window.sessionStorage.removeItem(DELETE_UNDO_HANDOFF_KEY);
    const h = JSON.parse(raw) as Partial<Handoff>;
    if (typeof h.id !== 'string' || typeof h.at !== 'number') return null;
    if (h.trash !== 'Personal' && h.trash !== 'Team' && h.trash !== 'Local') return null;
    if (now - h.at > HANDOFF_MAX_AGE_MS || now < h.at) return null;
    return { id: h.id, name: typeof h.name === 'string' ? h.name : null, trash: h.trash };
  } catch {
    return null;
  }
}
