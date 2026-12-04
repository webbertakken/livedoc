// Acting on deletes made in the repository (docs/specs/027-repositories/native-files.md "Deletes"; the blueprint's
// Phase 4b): a document to the Trash and its record removed (a document already gone loses only its record), then
// each folder its documents all left, once every one of their deletes went through. A refusal under 500 is the
// api's words and keeps the record; a refused credential stops the pass.

import { ApiError } from '@livedoc/api-client';
import { failureOf } from '../../output/failure-of';
import { transientOfRead } from '../read-failure';
import type { SyncAction } from '../sync-plan';
import type { NativeActing } from './native-acts';

type Trash = Extract<SyncAction, { kind: 'native-trash' }>;
type FolderRemove = Extract<SyncAction, { kind: 'folder-remove' }>;

// A DELETE, whose answer has no body; a refusal throws the api's error.
async function remove(native: NativeActing, path: string): Promise<void> {
  const res = await native.ctx.api.fetch(path, { method: 'DELETE' });
  if (!res.ok) throw new ApiError(res.status, await res.text());
}

const statusOf = (err: unknown) => (err instanceof ApiError ? err.status : null);

export async function trashAct(native: NativeActing, action: Trash): Promise<SyncAction> {
  const { ctx, host } = native;
  const { documentId } = action;
  try {
    await remove(native, `/documents/${encodeURIComponent(documentId)}`);
  } catch (err) {
    const status = statusOf(err);
    // Already gone from LiveDoc: only the record is left to go.
    if (status === 404 || status === 410) ctx.log(`delete-gone ${documentId} ${status}`);
    else if (status === null || status === 401 || status >= 500)
      return transientOfRead(ctx, host, action, err);
    else {
      ctx.log(`delete-refused ${documentId} ${status}`);
      const detail = failureOf(err, host).message;
      return {
        kind: 'refuse',
        documentId,
        path: action.path,
        reason: 'not-deleted',
        detail,
        native: true,
      };
    }
  }
  await native.records.remove(null, documentId);
  native.forget(documentId);
  ctx.log(`deleted ${documentId}`);
  return action;
}

export async function folderRemoveAct(
  native: NativeActing,
  action: FolderRemove,
  trashed: ReadonlySet<string>,
): Promise<SyncAction> {
  const { ctx, host } = native;
  if (!action.documents.every((id) => trashed.has(id))) {
    ctx.log(`folder-kept ${action.folderId}`);
    return { ...action, skipped: true };
  }
  try {
    await remove(native, `/folders/${encodeURIComponent(action.folderId)}`);
  } catch (err) {
    const status = statusOf(err);
    if (status === 401) throw err;
    const failure = failureOf(err, host);
    ctx.log(`folder-refused ${action.folderId} ${status ?? 'network'}`);
    return status !== null && status < 500
      ? { ...action, refused: failure.message }
      : { ...action, failure: failure.message };
  }
  ctx.log(`folder-removed ${action.folderId}`);
  return action;
}
