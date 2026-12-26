'use client';

// The Trash view's state and actions (docs/specs/013-workspace/trash.md):
// one listing over the cloud Trash and this browser's, and Restore / Delete
// permanently / Empty Trash with their telemetry and toasts. `onChanged` lets
// the host refresh the lists a restore puts a document back into.
import { useCallback, useEffect, useState } from 'react';
import { CONNECTION_CANNOT_DELETE } from '@livedoc/api-schema';
import {
  ApiError,
  apiEmptyTrash,
  apiListTrash,
  apiPurgeDocument,
  apiRestoreDocument,
  type TrashListing,
} from '@/lib/api-client';
import { track } from '@/lib/telemetry';
import { useAfterDriveChange } from '@/hooks/persistence/useAfterDriveChange';
import type { TrashGroup } from '@/lib/trash-groups';
import type { useToast } from '@/hooks/ui/useToast';
import { documentRestoredMessage } from '@/lib/document-toast-copy';
import { toastName } from '@/lib/toast-name';

export type TrashController = {
  listing: TrashListing | null;
  restore: (id: string, group: TrashGroup) => Promise<void>;
  purge: (id: string, group: TrashGroup) => Promise<void>;
  empty: (group: TrashGroup) => Promise<void>;
};

function without(listing: TrashListing, ids: Set<string>): TrashListing {
  return {
    cloud: listing.cloud?.filter((r) => !ids.has(r.id)) ?? null,
    local: listing.local.filter((r) => !ids.has(r.id)),
  };
}

// Why a delete for good did not happen: the editor in another tool's frame may never make one, so trying again is no
// advice there (docs/specs/013-workspace/workbench-embeds.md "Never more than the token").
const notDeletedMessage = (err: unknown, failed: string): string =>
  err instanceof ApiError && err.code === CONNECTION_CANNOT_DELETE
    ? 'Deleting for good stays in LiveDoc itself. Open your Trash there.'
    : `${failed} Try again.`;

export function useTrash(
  ownerId: string | null,
  toast: ReturnType<typeof useToast>,
  onChanged: () => void,
): TrashController {
  const [listing, setListing] = useState<TrashListing | null>(null);

  const apply = useCallback(
    (next: TrashListing) => {
      setListing(next);
      if (next.cloud === null)
        toast.warning('Couldn’t reach your Trash. Showing this browser only.');
    },
    [toast],
  );

  // Re-read after an action that failed, or that a teammate may have raced.
  const load = useCallback(() => {
    if (ownerId) void apiListTrash(ownerId).then(apply);
  }, [ownerId, apply]);

  useEffect(() => {
    if (!ownerId) return;
    let live = true;
    void apiListTrash(ownerId).then((next) => {
      if (live) apply(next);
    });
    return () => {
      live = false;
    };
  }, [ownerId, apply]);

  // A document binned, restored or purged in Google Drive
  // (docs/specs/022-drive-mirror/drive-mirror.md, "Other views follow").
  useAfterDriveChange(load, !!ownerId);

  const drop = (ids: string[]) => setListing((prev) => (prev ? without(prev, new Set(ids)) : prev));

  const restore = useCallback(
    async (id: string, group: TrashGroup) => {
      if (!ownerId) return;
      const name = group.rows.find((r) => r.id === id)?.name;
      try {
        await apiRestoreDocument(ownerId, id);
        drop([id]);
        track('Trash', 'Restored', group.telemetryType);
        toast.success(documentRestoredMessage(name));
        onChanged();
      } catch {
        toast.error(`Could not restore ${toastName(name) ?? 'that document'}. Try again.`);
        load();
      }
    },
    [ownerId, toast, onChanged, load],
  );

  const purge = useCallback(
    async (id: string, group: TrashGroup) => {
      if (!ownerId) return;
      const name = group.rows.find((r) => r.id === id)?.name;
      try {
        await apiPurgeDocument(ownerId, id);
        drop([id]);
        track('Trash', 'Deleted', group.telemetryType);
      } catch (err) {
        toast.error(
          notDeletedMessage(err, `Could not delete ${toastName(name) ?? 'that document'}.`),
        );
        load();
      }
    },
    [ownerId, toast, load],
  );

  const empty = useCallback(
    async (group: TrashGroup) => {
      if (!ownerId) return;
      try {
        await apiEmptyTrash(ownerId, group.scope);
        drop(group.rows.map((r) => r.id));
        track('Trash', 'Cleared', group.telemetryType);
      } catch (err) {
        toast.error(notDeletedMessage(err, 'Could not empty the Trash.'));
      }
      // Re-read either way: a teammate may have binned something meanwhile.
      load();
    },
    [ownerId, toast, load],
  );

  return { listing, restore, purge, empty };
}
